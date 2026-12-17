// Dossier Lifecycle, Standard DossierEvent Queue & SLA Engine (Part 2)

const STORAGE_EVENT_QUEUE = "ETX_766_EVENT_QUEUE";
const STORAGE_OFFICER_INFO = "ETX_766_OFFICER_INFO";
const STORAGE_DEVICE_AUTH = "ETX_766_DEVICE_AUTH";
const DEFAULT_HCCCD_BASE_URL = "https://hccd.danang.gov.vn/svc/ms/canbo/api/ext766";
const MAX_QUEUE_SIZE = 500;

function generateEventId() {
  const rand = Math.random().toString(36).slice(2, 8);
  return `evt_${Date.now()}_${rand}`;
}

function createDossierEvent(params) {
  const nowIso = new Date().toISOString();
  const isFeeFree =
    params.hasFee === false ||
    params.paymentStatus === "not_applicable" ||
    Boolean(params.kpiFlags && params.kpiFlags.feeExempt);
  return {
    type: "dossier_transition",
    eventId: generateEventId(),
    dossierCode: (params.dossierCode || "").trim(),
    procedureCode: String(params.procedureCode || "").trim(),
    fromStatus: Number(params.fromStatus) || 1,
    toStatus: Number(params.toStatus) || 2,
    source: params.source || "auto_click",
    hasFee: !isFeeFree,
    paymentStatus: isFeeFree
      ? "not_applicable"
      : (params.paymentStatus || "unpaid"),
    digitizedCount: Number(params.digitizedCount) || 0,
    hasSignedResult: Boolean(
      params.hasSignedResult || (params.kpiFlags && params.kpiFlags.hasSignedResult)
    ),
    savedToRepo: Boolean(
      params.savedToRepo || (params.kpiFlags && params.kpiFlags.savedToRepo)
    ),
    syncStatus: params.syncStatus || "ok",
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
  if (payload.hasFee === false || payload.paymentStatus === "not_applicable") {
    record.hasFee = false;
    record.paymentStatus = "not_applicable";
  } else if (Number(payload.feeAmount) > 0) {
    record.hasFee = true;
    record.feeAmount = Number(payload.feeAmount);
  }
  if (
    record.hasFee !== false &&
    payload.paymentStatus &&
    payload.paymentStatus !== "unpaid"
  ) {
    record.paymentStatus = payload.paymentStatus;
  }
  if (
    statusCode === 6 ||
    (record.transitions && record.transitions[6]) ||
    (statusCode === 10 &&
      record.hasFee !== false &&
      record.paymentStatus !== "not_applicable")
  ) {
    record.hasFee = true;
    record.paymentStatus = "paid";
  }
  if (Number(payload.digitizedCount) > 0) {
    record.digitizedCount = Math.max(
      record.digitizedCount || 0,
      Number(payload.digitizedCount)
    );
  }
  if (payload.hasSignedResult || (payload.kpiFlags && payload.kpiFlags.hasSignedResult)) {
    record.hasSignedResult = true;
  }
  if (payload.savedToRepo || (payload.kpiFlags && payload.kpiFlags.savedToRepo)) {
    record.savedToRepo = true;
  }
  if (payload.syncStatus) {
    record.syncStatus = payload.syncStatus;
    record.syncSuspectReason = payload.syncSuspectReason || "";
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

function normalizeExt766BaseUrl(rawUrl) {
  let clean = (rawUrl || DEFAULT_HCCCD_BASE_URL).trim().replace(/\/+$/, "");
  clean = clean.replace(/\/(ext\/)?events$/i, "");
  if (!/\/api\/ext766$/i.test(clean) && !/\/ext$/i.test(clean)) {
    clean = `${clean}/api/ext766`;
  }
  return clean;
}

async function activateDeviceOnBackend(baseUrl, activationCode) {
  const cleanBase = normalizeExt766BaseUrl(baseUrl);
  const resp = await fetch(`${cleanBase}/activation/confirm`, {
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
    webDashboardUrl: body.webDashboardUrl || "",
    deviceKey: body.deviceKey,
    officer: body.officer,
    unitId: body.unitId,
    unitName: body.unitName,
    activatedAt: body.activatedAt,
    revoked: false,
  };
  const eventsUrl = `${cleanBase}/events`;
  await chrome.storage.local.set({
    [STORAGE_DEVICE_AUTH]: auth,
    [STORAGE_OFFICER_INFO]: {
      name: (body.officer && body.officer.name) || "",
      ward: body.unitName || "",
    },
    ETX_766_CONFIG: { backendSyncUrl: eventsUrl },
  });
  await flushEventQueue(eventsUrl, body.deviceKey);
  await pullOfficerOverviewFromBackend(cleanBase, body.deviceKey);
  return { success: true, auth };
}

async function resolveWorkflowBaseAndUnit(overrideBaseUrl) {
  const store = await chrome.storage.local.get([
    STORAGE_DEVICE_AUTH,
    "ETX_766_CONFIG",
  ]);
  const auth = store[STORAGE_DEVICE_AUTH] || {};
  const cfg = store.ETX_766_CONFIG || {};
  const base = normalizeExt766BaseUrl(
    overrideBaseUrl || auth.apiBaseUrl || cfg.backendSyncUrl
  );
  return { base, unitId: auth.unitId || "nhs" };
}

async function fetchAvailableWorkflowCatalog(overrideBaseUrl) {
  try {
    const { base, unitId } = await resolveWorkflowBaseAndUnit(overrideBaseUrl);
    const resp = await fetch(
      `${base}/workflows?unit=${encodeURIComponent(unitId)}`
    );
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const body = await resp.json().catch(() => ({}));
    return {
      success: true,
      workflows: (body && body.workflows) || {},
    };
  } catch (err) {
    return { success: false, workflows: {}, error: err.message };
  }
}

async function downloadSelectedWorkflowsFromBackend(codes, overrideBaseUrl) {
  const cleanCodes = Array.from(
    new Set((Array.isArray(codes) ? codes : []).map((c) => String(c).trim()).filter(Boolean))
  );
  if (cleanCodes.length === 0) {
    return { success: false, count: 0, error: "Chưa chọn dịch vụ nào" };
  }
  try {
    const { base, unitId } = await resolveWorkflowBaseAndUnit(overrideBaseUrl);
    const qs = `unit=${encodeURIComponent(unitId)}&codes=${encodeURIComponent(cleanCodes.join(","))}`;
    const resp = await fetch(`${base}/workflows?${qs}`);
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const body = await resp.json().catch(() => ({}));
    const remote = (body && body.workflows) || {};
    const store = await chrome.storage.local.get([
      "ETX_766_WORKFLOWS",
      "ETX_766_SELECTED_PROCEDURES",
    ]);
    const local = store.ETX_766_WORKFLOWS || {};
    const merged = { ...local, ...remote };
    const prevSel = Array.isArray(store.ETX_766_SELECTED_PROCEDURES)
      ? store.ETX_766_SELECTED_PROCEDURES
      : [];
    const nextSel = Array.from(new Set([...prevSel, ...Object.keys(remote)]));
    await chrome.storage.local.set({
      ETX_766_WORKFLOWS: merged,
      ETX_766_SELECTED_PROCEDURES: nextSel,
    });
    return {
      success: true,
      count: Object.keys(remote).length,
      downloadedCodes: Object.keys(remote),
    };
  } catch (err) {
    return { success: false, count: 0, error: err.message };
  }
}

async function refreshOnlySelectedWorkflows(overrideBaseUrl) {
  const store = await chrome.storage.local.get("ETX_766_SELECTED_PROCEDURES");
  const selected = Array.isArray(store.ETX_766_SELECTED_PROCEDURES)
    ? store.ETX_766_SELECTED_PROCEDURES
    : [];
  if (selected.length === 0) return { skipped: true, count: 0 };
  return downloadSelectedWorkflowsFromBackend(selected, overrideBaseUrl);
}

function buildDossierRecordFromRemote(d) {
  const transitions = {};
  (d.timeline || []).forEach((st) => {
    transitions[st.toStatus] = {
      source: st.source || "auto_click",
      timestamp: st.timestamp,
      note: st.actionLabel || "",
    };
  });
  return {
    dossierId: d.dossierCode,
    procedureCode: d.procedureCode || "",
    softwareId: d.softwareId || "btp-hotich",
    workingDayLimit: d.procedureCode === "2.000815" ? 1 : 5,
    currentStatus: Number(d.currentStatus) || 1,
    currentAssignee: d.currentAssignee || d.officerName || "",
    statusEnteredAt: d.updatedAt || new Date().toISOString(),
    dueDate: d.dueDate || null,
    hasFee: d.hasFee !== false && d.paymentStatus !== "not_applicable",
    feeAmount: Number(d.feeAmount) || 0,
    paymentStatus: d.paymentStatus || "unpaid",
    digitizedCount: Number(d.digitizedCount) || 0,
    supplementCount: Number(d.supplementCount) || 0,
    locked: [3, 7, 8, 10].includes(Number(d.currentStatus)),
    completedCounted: Number(d.currentStatus) >= 9,
    transitions,
    timeline: d.timeline || [],
    updatedAt: d.updatedAt || new Date().toISOString(),
  };
}

function buildStatsFromRemoteOverview(remote) {
  const dossiers = Array.isArray(remote.dossiers) ? remote.dossiers : [];
  const summary = remote.summary || {};
  const total = dossiers.length;
  const digitized = dossiers.filter((d) => Number(d.digitizedCount) > 0).length;
  const feeRequiredDossiers = dossiers.filter(
    (d) => d.hasFee !== false && d.paymentStatus !== "not_applicable"
  );
  const feeRequiredCount = feeRequiredDossiers.length;
  const onlinePay = feeRequiredDossiers.filter(
    (d) => d.paymentStatus === "paid" || d.paymentStatus === "qr_pending"
  ).length;
  const overdue = Number(summary.overdue) || 0;
  const recentDossiers = dossiers.slice(0, 15).map((d) => ({
    id: d.dossierCode,
    type: `STATUS_${d.currentStatus}`,
    statusCode: d.currentStatus,
    source: "server_sync",
    note: d.currentAssignee ? `Đang giữ: ${d.currentAssignee}` : "",
    time: d.updatedAt
      ? new Date(d.updatedAt).toLocaleTimeString("vi-VN")
      : "--",
  }));
  const warningDossiers = (remote.slaAlerts || []).map((a) => ({
    id: a.dossierCode,
    reason: a.message,
    time: new Date().toLocaleTimeString("vi-VN"),
    cutoffAfter15: false,
    deadlineReminder: a.severity === "danger"
      ? "Cần xử lý gấp ngay!"
      : "Cần đôn đốc trước hạn",
  }));
  return {
    date: new Date().toISOString().split("T")[0],
    totalReceived: total,
    digitizedReceived: digitized,
    onlineDossiers: total,
    feeRequiredCount,
    onlinePayments: onlinePay,
    onTimeCompleted: Math.max(0, total - overdue),
    totalCompleted: total,
    satisfactionScore: 18.0,
    warningDossiers,
    recentDossiers,
  };
}

async function pullOfficerOverviewFromBackend(overrideBaseUrl, overrideKey) {
  const store = await chrome.storage.local.get([
    STORAGE_DEVICE_AUTH,
    "ETX_766_DOSSIER_STATES",
  ]);
  const auth = store[STORAGE_DEVICE_AUTH] || {};
  if (auth.revoked && !overrideKey) {
    return { pulled: false, revoked: true, error: "Thiết bị đã bị thu hồi" };
  }
  const key = overrideKey || auth.deviceKey || "";
  const base = normalizeExt766BaseUrl(overrideBaseUrl || auth.apiBaseUrl);
  if (!key || !base) {
    return { pulled: false, skipped: true };
  }
  try {
    const resp = await fetch(`${base}/me/overview`, {
      method: "GET",
      headers: { Authorization: `Device ${key}` },
    });
    if (resp.status === 401) {
      auth.revoked = true;
      await chrome.storage.local.set({ [STORAGE_DEVICE_AUTH]: auth });
      return { pulled: false, revoked: true, error: "Thiết bị đã bị thu hồi" };
    }
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const remote = await resp.json();
    const mergedStates = { ...(store.ETX_766_DOSSIER_STATES || {}) };
    (remote.dossiers || []).forEach((d) => {
      if (d && d.dossierCode) {
        mergedStates[d.dossierCode] = buildDossierRecordFromRemote(d);
      }
    });
    const syncedStats = buildStatsFromRemoteOverview(remote);
    await chrome.storage.local.set({
      ETX_766_DOSSIER_STATES: mergedStates,
      ETX_766_DAILY_STATS: syncedStats,
    });
    return {
      pulled: true,
      dossierCount: (remote.dossiers || []).length,
      score766: remote.summary ? remote.summary.score766 : 0,
    };
  } catch (err) {
    return { pulled: false, error: err.message };
  }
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
    (auth.apiBaseUrl ? `${auth.apiBaseUrl}/events` : "");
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

function resolveReceptionMs(record, nowMs) {
  const t2 = record.transitions && record.transitions[2] && record.transitions[2].timestamp;
  if (t2 && !Number.isNaN(Date.parse(t2))) return Date.parse(t2);
  const tl = Array.isArray(record.timeline) ? record.timeline : [];
  const step2 = tl.find((s) => Number(s.toStatus) === 2) ||
    tl.find((s) => Number(s.toStatus) >= 2) ||
    tl[0];
  if (step2 && step2.timestamp && !Number.isNaN(Date.parse(step2.timestamp))) {
    return Date.parse(step2.timestamp);
  }
  return record.statusEnteredAt ? Date.parse(record.statusEnteredAt) : nowMs;
}

function resolveEndHoldMs(record, nowMs) {
  if (Number(record.currentStatus) >= 9) {
    const tDone =
      (record.transitions && record.transitions[10] && record.transitions[10].timestamp) ||
      (record.transitions && record.transitions[9] && record.transitions[9].timestamp) ||
      record.updatedAt;
    if (tDone && !Number.isNaN(Date.parse(tDone))) return Date.parse(tDone);
  }
  return nowMs;
}

const SAME_DAY_TTHC = new Set([
  "1.001193",
  "2.000815",
  "2.000884",
  "2.000992",
  "1.000656",
  "1.000894",
  "1.000635",
]);

function resolveDefaultDueMs(record, startMs) {
  if (record.dueDate) {
    const parsed = Date.parse(record.dueDate);
    if (!Number.isNaN(parsed)) return parsed;
  }
  const isSameDay =
    SAME_DAY_TTHC.has(String(record.procedureCode || "")) ||
    (Number(record.workingDayLimit) || 1) <= 1;
  if (isSameDay) {
    const vn = new Date(startMs + 7 * 3600 * 1000);
    const y = vn.getUTCFullYear();
    const m = vn.getUTCMonth();
    const d = vn.getUTCDate();
    return vn.getUTCHours() < 15
      ? Date.UTC(y, m, d, 10, 0, 0)
      : Date.UTC(y, m, d + 1, 5, 0, 0);
  }
  return startMs + (Number(record.workingDayLimit) || 3) * 24 * 3600 * 1000;
}

function computeDossierMetrics(record, nowMs) {
  const startMs = resolveReceptionMs(record, nowMs);
  const endMs = resolveEndHoldMs(record, nowMs);
  const heldHours = Math.max(
    0,
    Math.round(((endMs - startMs) / 3600000) * 10) / 10
  );
  const dueMs = resolveDefaultDueMs(record, startMs);
  const refMs = Number(record.currentStatus) >= 9 ? endMs : nowMs;
  const hoursToDue = Math.round(((dueMs - refMs) / 3600000) * 10) / 10;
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
  if (record.currentStatus >= 2 && record.currentStatus < 9 && hoursToDue !== null) {
    const limitDays = Number(record.workingDayLimit) || 1;
    const isSameDay = SAME_DAY_TTHC.has(String(record.procedureCode || "")) || limitDays <= 1;
    const threshold = isSameDay ? 2 : 24;
    if (hoursToDue <= 0) {
      alerts.push({
        rule: "R4a",
        severity: "danger",
        dossierCode: record.dossierId,
        message: `Quá hạn ${Math.abs(hoursToDue)}h (đang ở Mã ${record.currentStatus})`,
      });
    } else if (hoursToDue <= threshold) {
      alerts.push({
        rule: "R4a",
        severity: "warn",
        dossierCode: record.dossierId,
        message: `Sắp đến hạn (còn ${hoursToDue}h)`,
      });
    }
  }
  if ((record.supplementCount || 0) >= 2) {
    alerts.push({
      rule: "R4b",
      severity: "danger",
      dossierCode: record.dossierId,
      message: `Bổ sung lần ${record.supplementCount} (vượt giới hạn 1 lần)`,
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

async function requestSignedViewDashboardUrl(syncUrl) {
  const store = await chrome.storage.local.get([
    STORAGE_DEVICE_AUTH,
    "ETX_766_CONFIG",
  ]);
  const auth = store[STORAGE_DEVICE_AUTH];
  if (!auth || !auth.deviceKey || auth.revoked) {
    return { success: false, error: "not_activated" };
  }
  const rawUrl =
    syncUrl ||
    (store.ETX_766_CONFIG && store.ETX_766_CONFIG.backendSyncUrl) ||
    `${DEFAULT_HCCCD_BASE_URL}/events`;
  const base = rawUrl.replace(/\/(ext\/)?events\/?$/i, "").replace(/\/+$/, "");
  try {
    const resp = await fetch(`${base}/me/view-token`, {
      method: "POST",
      headers: {
        Authorization: `Device ${auth.deviceKey}`,
        "Content-Type": "application/json",
      },
    });
    if (!resp.ok) return { success: false, error: `http_${resp.status}` };
    const body = await resp.json();
    return { success: true, dashboardUrl: body.dashboardUrl || "" };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

async function pushBochisoSnapshotToBackend(payload) {
  const store = await chrome.storage.local.get([
    STORAGE_DEVICE_AUTH,
    "ETX_766_CONFIG",
  ]);
  const auth = store[STORAGE_DEVICE_AUTH];
  if (!auth || !auth.deviceKey || auth.revoked) {
    return { success: false, error: "Chưa kết nối key cán bộ trên Extension" };
  }
  const rawUrl =
    (store.ETX_766_CONFIG && store.ETX_766_CONFIG.backendSyncUrl) ||
    `${DEFAULT_HCCCD_BASE_URL}/events`;
  const base = rawUrl.replace(/\/(ext\/)?events\/?$/i, "").replace(/\/+$/, "");
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 10000) : null;
  try {
    const resp = await fetch(`${base}/me/tthc-snapshot`, {
      method: "POST",
      headers: {
        Authorization: `Device ${auth.deviceKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload || {}),
      signal: controller ? controller.signal : undefined,
    });
    if (timer) clearTimeout(timer);
    const body = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      return { success: false, error: body.error || `HTTP ${resp.status} (${base})` };
    }
    return { success: true, ...body };
  } catch (err) {
    if (timer) clearTimeout(timer);
    const msg =
      err && err.name === "AbortError"
        ? `Quá thời gian chờ 10s (${base})`
        : `${err.message} (${base})`;
    return { success: false, error: msg };
  }
}
