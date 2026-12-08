// Dossier Lifecycle, Standard DossierEvent Queue & SLA Engine (Part 2)

const STORAGE_EVENT_QUEUE = "ETX_766_EVENT_QUEUE";
const STORAGE_OFFICER_INFO = "ETX_766_OFFICER_INFO";
const STORAGE_DEVICE_AUTH = "ETX_766_DEVICE_AUTH";
const DEFAULT_HCCCD_BASE_URL = "http://localhost:8766";
const MAX_QUEUE_SIZE = 500;

function generateEventId() {
  const rand = Math.random().toString(36).slice(2, 8);
  return `evt_${Date.now()}_${rand}`;
}

function createDossierEvent(params) {
  const nowIso = new Date().toISOString();
  return {
    type: "dossier_transition",
    eventId: generateEventId(),
    dossierCode: (params.dossierCode || "").trim(),
    procedureCode: params.procedureCode || "",
    softwareId: params.softwareId || "btp-hotich",
    unitId: params.unitId || "nhs",
    officerId: params.officerId || "can-bo-mot-cua",
    username: params.officerName || params.officerId || "",
    role: params.role || "officer",
    fromStatus: Number(params.fromStatus) || 1,
    toStatus: Number(params.toStatus) || 2,
    actionLabel: params.actionLabel || "",
    source: params.source || "auto_click",
    assignee: params.assignee || "",
    feeAmount: Number(params.feeAmount) || 0,
    paymentStatus: params.paymentStatus || "unpaid",
    digitizedCount: Number(params.digitizedCount) || 0,
    kpiFlags: params.kpiFlags || {},
    dueDate: params.dueDate || null,
    timestamp: params.timestamp || nowIso,
  };
}

function appendTimelineEntry(record, eventObj, note) {
  if (!Array.isArray(record.timeline)) record.timeline = [];
  record.timeline.push({
    eventId: eventObj.eventId,
    fromStatus: eventObj.fromStatus,
    toStatus: eventObj.toStatus,
    actionLabel: eventObj.actionLabel || `Chuyển Mã ${eventObj.toStatus}`,
    officerId: eventObj.officerId,
    assignee: eventObj.assignee || "",
    source: eventObj.source,
    note: note || "",
    timestamp: eventObj.timestamp,
  });
}

function syncDossierMetadata(record, payload, statusCode, nowIso) {
  if (payload.procedureCode) record.procedureCode = payload.procedureCode;
  if (payload.softwareId) record.softwareId = payload.softwareId;
  if (payload.workingDayLimit) {
    record.workingDayLimit = Number(payload.workingDayLimit);
  }
  if (payload.dueDate) record.dueDate = payload.dueDate;
  if (payload.assignee) record.currentAssignee = payload.assignee;
  if (Number(payload.feeAmount) > 0) {
    record.feeAmount = Number(payload.feeAmount);
  }
  if (payload.paymentStatus && payload.paymentStatus !== "unpaid") {
    record.paymentStatus = payload.paymentStatus;
  }
  if (Number(payload.digitizedCount) > 0) {
    record.digitizedCount = Math.max(
      record.digitizedCount || 0,
      Number(payload.digitizedCount)
    );
  }
  if (statusCode === 5) {
    record.supplementCount = (record.supplementCount || 0) + 1;
  }
  record.statusEnteredAt = payload.timestamp || nowIso;
  record.updatedAt = nowIso;
}

async function enqueueDossierEvent(eventObj) {
  if (!eventObj || !eventObj.dossierCode) return 0;
  const store = await chrome.storage.local.get(STORAGE_EVENT_QUEUE);
  const queue = Array.isArray(store[STORAGE_EVENT_QUEUE])
    ? store[STORAGE_EVENT_QUEUE]
    : [];
  queue.push({ ...eventObj, retryCount: 0, queuedAt: Date.now() });
  const trimmed = queue.length > MAX_QUEUE_SIZE
    ? queue.slice(queue.length - MAX_QUEUE_SIZE)
    : queue;
  await chrome.storage.local.set({ [STORAGE_EVENT_QUEUE]: trimmed });
  return trimmed.length;
}

async function activateDeviceOnBackend(baseUrl, activationCode) {
  const cleanBase = (baseUrl || DEFAULT_HCCCD_BASE_URL).replace(/\/+$/, "");
  const resp = await fetch(`${cleanBase}/ext/activation/confirm`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code: (activationCode || "").trim() }),
  });
  const body = await resp.json().catch(() => ({}));
  if (!resp.ok || !body.deviceKey) {
    return {
      success: false,
      error: body.error || `HTTP ${resp.status}`,
    };
  }
  const auth = {
    apiBaseUrl: cleanBase,
    deviceKey: body.deviceKey,
    officer: body.officer,
    unitId: body.unitId,
    unitName: body.unitName,
    activatedAt: body.activatedAt,
    revoked: false,
  };
  await chrome.storage.local.set({
    [STORAGE_DEVICE_AUTH]: auth,
    [STORAGE_OFFICER_INFO]: {
      name: (body.officer && body.officer.name) || "",
      ward: body.unitName || "",
    },
    ETX_766_CONFIG: { backendSyncUrl: `${cleanBase}/ext/events` },
  });
  await flushEventQueue(`${cleanBase}/ext/events`, body.deviceKey);
  return { success: true, auth };
}

async function flushEventQueue(backendSyncUrl, deviceKey) {
  const store = await chrome.storage.local.get([
    STORAGE_EVENT_QUEUE,
    STORAGE_DEVICE_AUTH,
  ]);
  const queue = Array.isArray(store[STORAGE_EVENT_QUEUE])
    ? store[STORAGE_EVENT_QUEUE]
    : [];
  const auth = store[STORAGE_DEVICE_AUTH] || {};
  if (auth.revoked && !deviceKey) {
    return {
      flushed: 0,
      remaining: queue.length,
      revoked: true,
      error: "Thiết bị đã bị thu hồi",
    };
  }
  const key = deviceKey || auth.deviceKey || "";
  const url = backendSyncUrl ||
    (auth.apiBaseUrl ? `${auth.apiBaseUrl}/ext/events` : "");
  if (queue.length === 0 || !url) {
    return { flushed: 0, remaining: queue.length, skipped: !url };
  }
  const headers = { "Content-Type": "application/json" };
  if (key) headers.Authorization = `Device ${key}`;
  try {
    const resp = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify({ events: queue }),
    });
    if (resp.status === 401) {
      auth.revoked = true;
      await chrome.storage.local.set({ [STORAGE_DEVICE_AUTH]: auth });
      return {
        flushed: 0,
        remaining: queue.length,
        revoked: true,
        error: "Thiết bị đã bị Lãnh đạo thu hồi",
      };
    }
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    await chrome.storage.local.set({ [STORAGE_EVENT_QUEUE]: [] });
    return { flushed: queue.length, remaining: 0, skipped: false };
  } catch (err) {
    const updated = queue.map((item) => ({
      ...item,
      retryCount: (item.retryCount || 0) + 1,
      lastError: err.message,
    }));
    await chrome.storage.local.set({ [STORAGE_EVENT_QUEUE]: updated });
    return {
      flushed: 0,
      remaining: updated.length,
      error: err.message,
    };
  }
}

function computeDossierMetrics(record, nowMs) {
  const enteredMs = record.statusEnteredAt
    ? Date.parse(record.statusEnteredAt)
    : nowMs;
  const heldHours = Math.max(
    0,
    Math.round(((nowMs - enteredMs) / 3600000) * 10) / 10
  );
  let hoursToDue = null;
  if (record.dueDate) {
    const dueMs = Date.parse(record.dueDate);
    if (!Number.isNaN(dueMs)) {
      hoursToDue = Math.round(((dueMs - nowMs) / 3600000) * 10) / 10;
    }
  }
  return { heldHours, hoursToDue };
}

function evaluateSingleDossierSla(record, nowMs) {
  const alerts = [];
  const { heldHours, hoursToDue } = computeDossierMetrics(record, nowMs);
  if (record.currentStatus === 1 && heldHours > 24) {
    alerts.push({
      rule: "R6",
      severity: "danger",
      dossierCode: record.dossierId,
      message: `Mã 1 tồn ${heldHours}h (>24h chưa tiếp nhận)`,
    });
  }
  if (record.currentStatus === 4 && hoursToDue !== null) {
    const limitDays = Number(record.workingDayLimit) || 1;
    const threshold = limitDays <= 1 ? 2 : 24;
    if (hoursToDue <= 0) {
      alerts.push({
        rule: "R4a",
        severity: "danger",
        dossierCode: record.dossierId,
        message: `Mã 4 đã quá hạn ${Math.abs(hoursToDue)}h`,
      });
    } else if (hoursToDue <= threshold) {
      alerts.push({
        rule: "R4a",
        severity: "warn",
        dossierCode: record.dossierId,
        message: `Mã 4 sắp đến hạn (còn ${hoursToDue}h, ngưỡng ≤${threshold}h)`,
      });
    }
  }
  if ((record.supplementCount || 0) >= 2) {
    alerts.push({
      rule: "R4b",
      severity: "danger",
      dossierCode: record.dossierId,
      message: `Bổ sung lần ${record.supplementCount} (vi phạm R4b)`,
    });
  }
  return { heldHours, hoursToDue, alerts };
}

function evaluateAllDossierSla(dossierStates) {
  const nowMs = Date.now();
  const alerts = [];
  const enriched = {};
  for (const [id, rec] of Object.entries(dossierStates || {})) {
    const res = evaluateSingleDossierSla(rec, nowMs);
    enriched[id] = {
      ...rec,
      heldHours: res.heldHours,
      hoursToDue: res.hoursToDue,
      slaAlerts: res.alerts,
    };
    res.alerts.forEach((a) => alerts.push(a));
  }
  return { dossiers: enriched, slaAlerts: alerts };
}
