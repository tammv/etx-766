// Dossier Lifecycle, Standard DossierEvent Queue & SLA Engine (Part 2)

const STORAGE_EVENT_QUEUE = "ETX_766_EVENT_QUEUE";
const STORAGE_OFFICER_INFO = "ETX_766_OFFICER_INFO";
const STORAGE_DEVICE_AUTH = "ETX_766_DEVICE_AUTH";
const DEFAULT_HCCCD_BASE_URL = "https://hccd.danang.gov.vn/svc/ms/canbo/api/ext766";
// Hàng đợi chưa gửi: giữ đủ ~2 tuần làm việc khi máy chưa kết nối (trước đây 500 -> mất dữ liệu sau 2 ngày).
const MAX_QUEUE_SIZE = 5000;
const QUEUE_WARN_SIZE = 300;
const STORAGE_QUEUE_DROPPED = "ETX_766_QUEUE_DROPPED";
// Máy chủ nhận tối đa 100 sự kiện / lần (MAX_EVENTS_BATCH) -> gửi theo lô.
const FLUSH_BATCH_SIZE = 100;

// Hai tab có thể cùng tra cứu và tiếp nhận. Tuần tự hóa các lần đọc-sửa-ghi
// trong một worker, tách hàng đợi gửi ra để thao tác có thể đẩy ngay sự kiện.
function serializeChanges() {
  let tail = Promise.resolve();
  return (change) => {
    const pending = tail.then(change);
    tail = pending.catch(() => {});
    return pending;
  };
}
const updateDossiers = serializeChanges();
const updateQueue = serializeChanges();

// Bản cũ chỉ có cờ chung, không xác định được nút nào đã được bấm.
function identitySource(data) {
  return data?.csdlChecked === true ? preferredIdentitySource(data.csdlSource) : "";
}

function mergeIdentity(record, data) {
  const previous = identitySource(record);
  const source = preferredIdentitySource(previous, identitySource(data));
  if (source === previous) return false;
  record.csdlSource = source;
  record.csdlChecked = true;
  return true;
}

/** true / false giữ nguyên; còn lại (undefined, "", chuỗi) -> null = "không đọc được trên trang". */
function toTriState(v) {
  return v === true || v === false ? v : null;
}

/**
 * Gộp cờ 3 trạng thái qua nhiều lần thao tác: đã thấy true thì giữ true (đã có tệp/đã xác định trực
 * tuyến); false chỉ ghi khi chưa từng có true; null không ghi đè giá trị đã biết.
 */
function mergeStickyTrue(prev, next) {
  const n = toTriState(next);
  if (n === true || prev === true) return true;
  if (n === false) return false;
  return toTriState(prev);
}

/** Hình thức nộp: lần đọc mới (true/false) thay giá trị cũ; null không ghi đè. */
function mergeLatestKnown(prev, next) {
  const n = toTriState(next);
  return n === null ? toTriState(prev) : n;
}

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
    csdlChecked: Boolean(identitySource(params)),
    csdlSource: identitySource(params),
    syncStatus: params.syncStatus || "ok",
    dueDate: params.dueDate || null,
    // Cờ đo chính xác (null = không đọc được, máy chủ giữ cách tính cũ cho hồ sơ đó)
    isOnline: toTriState(params.isOnline),
    hasInputScan: toTriState(params.hasInputScan),
    hasResultFile: toTriState(params.hasResultFile),
    dueDateSource: params.dueDateSource || "",
    idSource: params.idSource || "",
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
    // Cờ tại đúng thời điểm thao tác: xuất dữ liệu ngày cũ phản ánh đúng lúc đó,
    // không bị trạng thái hiện tại của hồ sơ ghi đè.
    procedureCode: eventObj.procedureCode || record.procedureCode || "",
    hasFee: eventObj.hasFee !== false,
    paymentStatus: eventObj.paymentStatus || "unpaid",
    digitizedCount: Number(eventObj.digitizedCount) || 0,
    hasSignedResult: Boolean(eventObj.hasSignedResult || record.hasSignedResult),
    savedToRepo: Boolean(eventObj.savedToRepo || record.savedToRepo),
    csdlChecked: Boolean(identitySource(eventObj)),
    csdlSource: identitySource(eventObj),
    syncStatus: eventObj.syncStatus || "ok",
    dueDate: eventObj.dueDate || null,
    isOnline: toTriState(eventObj.isOnline),
    hasInputScan: toTriState(eventObj.hasInputScan),
    hasResultFile: toTriState(eventObj.hasResultFile),
    dueDateSource: eventObj.dueDateSource || "",
    idSource: eventObj.idSource || "",
  });
}

function syncDossierMetadata(record, payload, statusCode, nowIso) {
  mergeIdentity(record, payload);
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
  // Đã qua bước thu phí (Mã 6) thì có phí. Không còn tự đặt "đã thanh toán" khi lên Mã 10:
  // trạng thái thanh toán chỉ lấy từ chữ đọc được trên trang hoặc thao tác thu phí thật.
  if (statusCode === 6 || (record.transitions && record.transitions[6])) {
    record.hasFee = true;
    if (payload.paymentStatus === "paid_offline") {
      // Thu tiền mặt tại quầy: đã thu nhưng không phải thanh toán trực tuyến
      record.paymentStatus = "paid_offline";
    } else if (record.paymentStatus !== "paid" && record.paymentStatus !== "paid_offline") {
      record.paymentStatus = payload.paymentStatus === "paid" ? "paid" : "qr_pending";
    }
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
  // Cờ đo chính xác: chỉ ghi khi đọc được trên trang (true/false); không đọc được thì giữ nguyên
  record.isOnline = mergeLatestKnown(record.isOnline, payload.isOnline);
  record.hasInputScan = mergeStickyTrue(record.hasInputScan, payload.hasInputScan);
  record.hasResultFile = mergeStickyTrue(
    record.hasResultFile,
    payload.hasResultFile === undefined && payload.hasSignedResult ? true : payload.hasResultFile
  );
  if (payload.dueDate && payload.dueDateSource) record.dueDateSource = payload.dueDateSource;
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

function enqueueDossierEvent(eventObj) {
  return updateQueue(() => appendQueuedEvent(eventObj));
}

async function appendQueuedEvent(eventObj) {
  if (!eventObj || !eventObj.dossierCode) return 0;
  const store = await chrome.storage.local.get(STORAGE_EVENT_QUEUE);
  const queue = Array.isArray(store[STORAGE_EVENT_QUEUE])
    ? store[STORAGE_EVENT_QUEUE]
    : [];
  queue.push({ ...eventObj, retryCount: 0, queuedAt: Date.now() });
  const update = {};
  let trimmed = queue;
  if (queue.length > MAX_QUEUE_SIZE) {
    // Chỉ cắt khi vượt trần rất lớn; ghi lại số đã bỏ để hiển thị cảnh báo, không âm thầm mất
    const dropped = queue.length - MAX_QUEUE_SIZE;
    trimmed = queue.slice(dropped);
    const prev = await chrome.storage.local.get(STORAGE_QUEUE_DROPPED);
    update[STORAGE_QUEUE_DROPPED] = (Number(prev[STORAGE_QUEUE_DROPPED]) || 0) + dropped;
  }
  update[STORAGE_EVENT_QUEUE] = trimmed;
  await chrome.storage.local.set(update);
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

function buildDossierRecordFromRemote(d, local = {}) {
  const transitions = {};
  (d.timeline || []).forEach((st) => {
    transitions[st.toStatus] = {
      source: st.source || "auto_click",
      timestamp: st.timestamp,
      note: st.actionLabel || "",
    };
  });
  const record = {
    dossierId: d.dossierCode,
    csdlChecked: Boolean(identitySource(d)),
    csdlSource: identitySource(d),
    procedureCode: d.procedureCode || "",
    softwareId: d.softwareId || "btp-hotich",
    workingDayLimit: Number(d.workingDayLimit) || (SAME_DAY_TTHC.has(String(d.procedureCode || "")) ? 1 : 5),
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
  mergeIdentity(record, local);
  if (local.csdlEvent) record.csdlEvent = local.csdlEvent;
  return record;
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
  const store = await chrome.storage.local.get(STORAGE_DEVICE_AUTH);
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
    const syncedStats = buildStatsFromRemoteOverview(remote);
    const toSet = {
      ETX_766_DAILY_STATS: syncedStats,
    };
    // Máy chủ mới trả kèm số liệu chính thức của đơn vị; máy chủ cũ không có -> giữ bản đã lưu
    const official = normalizeOfficialForCache(remote.official);
    if (official) {
      toSet[STORAGE_OFFICIAL] = official;
      applyOfficialToStats(syncedStats, official);
    }
    await updateDossiers(async () => {
      const latest = await chrome.storage.local.get([STORAGE_DOSSIER_STATES, STORAGE_EVENT_QUEUE]);
      const merged = latest[STORAGE_DOSSIER_STATES] || {};
      const pending = new Set((latest[STORAGE_EVENT_QUEUE] || [])
        .filter((e) => e.type !== "identity_lookup").map((e) => e.dossierCode));
      for (const d of remote.dossiers || []) {
        if (!d?.dossierCode) continue;
        const local = merged[d.dossierCode];
        if (local && pending.has(d.dossierCode)) mergeIdentity(local, d);
        else merged[d.dossierCode] = buildDossierRecordFromRemote(d, local);
      }
      await chrome.storage.local.set({ ...toSet, [STORAGE_DOSSIER_STATES]: merged });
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
  // Chưa nhập mã kết nối: không gửi (máy chủ sẽ trả 401 và máy bị đánh dấu nhầm
  // là "bị thu hồi"). Giữ nguyên hàng đợi để gửi sau khi kết nối / xuất file ngày.
  if (!key) {
    return {
      flushed: 0,
      remaining: queue.length,
      skipped: true,
      notActivated: true,
    };
  }
  const headers = { "Content-Type": "application/json" };
  if (key) headers.Authorization = `Device ${key}`;
  // Gửi từng lô <= FLUSH_BATCH_SIZE (máy chủ trả 400 nếu > 100). Lô nào gửi xong mới xóa khỏi hàng đợi,
  // lỗi giữa chừng thì giữ lại phần chưa gửi để lần sau gửi tiếp (máy chủ tự bỏ trùng theo eventId).
  const sentIds = new Set();
  let flushed = 0;
  let failure = null;
  for (let i = 0; i < queue.length; i += FLUSH_BATCH_SIZE) {
    const batch = queue.slice(i, i + FLUSH_BATCH_SIZE);
    try {
      const resp = await fetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify({ events: batch.map(cleanQueuedEventForSend) }),
      });
      if (resp.status === 401) {
        auth.revoked = true;
        await chrome.storage.local.set({ [STORAGE_DEVICE_AUTH]: auth });
        failure = { revoked: true, error: "Thiết bị đã bị Lãnh đạo thu hồi" };
        break;
      }
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      // Máy chủ cũ có thể trả HTTP 200 nhưng từ chối riêng sự kiện tra cứu.
      const body = await resp.json();
      const accepted = Array.isArray(body?.results) ? new Set(body.results
        .filter((r) => r.status === "accepted" || r.status === "duplicate")
        .map((r) => r.eventId)) : null;
      for (const item of batch) {
        if (!accepted || accepted.has(item.eventId)) {
          sentIds.add(item.eventId);
          flushed += 1;
        } else {
          failure = { error: "Máy chủ chưa nhận đủ sự kiện. Đã giữ lại để gửi lại." };
        }
      }
    } catch (err) {
      failure = { error: err.message };
      break;
    }
  }
  // Đọc lại hàng đợi (có thể đã thêm sự kiện mới trong lúc gửi) rồi chỉ bỏ phần đã gửi xong
  return updateQueue(() => removeSentEvents(sentIds, flushed, failure));
}

async function removeSentEvents(sentIds, flushed, failure) {
  const latest = await chrome.storage.local.get(STORAGE_EVENT_QUEUE);
  const current = Array.isArray(latest[STORAGE_EVENT_QUEUE]) ? latest[STORAGE_EVENT_QUEUE] : [];
  const remainingItems = current
    .filter((item) => !sentIds.has(item.eventId))
    .map((item) => (failure && failure.error && !failure.revoked
      ? { ...item, retryCount: (item.retryCount || 0) + 1, lastError: failure.error }
      : item));
  const update = { [STORAGE_EVENT_QUEUE]: remainingItems };
  if (remainingItems.length === 0) update[STORAGE_QUEUE_DROPPED] = 0;
  await chrome.storage.local.set(update);
  if (failure) {
    return { flushed, remaining: remainingItems.length, ...failure };
  }
  return { flushed, remaining: remainingItems.length, skipped: false };
}

const DONE_RETENTION_DAYS = 7;
const FOLLOW_ONLY_RETENTION_DAYS = 3;

/**
 * Dọn hồ sơ cũ khỏi máy (không ảnh hưởng dữ liệu máy chủ):
 *  - hồ sơ đã kết thúc (Mã 10/3/7/8) quá DONE_RETENTION_DAYS ngày;
 *  - hồ sơ chỉ theo dõi (bôi đen/mở xem) quá FOLLOW_ONLY_RETENTION_DAYS ngày.
 * Hồ sơ còn sự kiện chưa gửi trong hàng đợi luôn được giữ lại (để còn xuất dữ liệu ngày).
 */
function pruneOldDossierStates(states, queue, nowMs) {
  const keepIds = new Set((queue || []).map((q) => q && q.dossierCode).filter(Boolean));
  const out = {};
  let removed = 0;
  for (const [id, rec] of Object.entries(states || {})) {
    if (!rec) continue;
    const ts = Date.parse(rec.updatedAt || rec.statusEnteredAt || "") || nowMs;
    const ageDays = (nowMs - ts) / 86400000;
    const isDone = [3, 7, 8, 10].includes(Number(rec.currentStatus));
    const expired = (rec.followOnly && ageDays > FOLLOW_ONLY_RETENTION_DAYS) ||
      (isDone && ageDays > DONE_RETENTION_DAYS);
    if (expired && !keepIds.has(id)) {
      removed += 1;
      continue;
    }
    out[id] = rec;
  }
  return { states: out, removed };
}

/** Bỏ các trường chỉ dùng nội bộ hàng đợi trước khi gửi máy chủ. */
function cleanQueuedEventForSend(item) {
  const out = { ...item };
  delete out.retryCount;
  delete out.queuedAt;
  delete out.lastError;
  delete out.scoreSnapshot;
  return out;
}

// ===== Xuất dữ liệu ngày của cán bộ (định dạng body POST /api/ext766/events) =====
const EXPORT_DOSSIER_GARBAGE_RE =
  /[|@<>]|^(auto-|select|appbtp|default|button|null|undefined)/i;
const EXPORT_QUEUE_ONLY_FIELDS = [
  "retryCount", "queuedAt", "lastError", "scoreSnapshot",
  "actionLabel", "officerId", "assignee", "note",
];

/** Ngày (YYYY-MM-DD) theo giờ Việt Nam (UTC+7) của một mốc thời gian. */
function toVnDateKey(value) {
  const ms = typeof value === "number" ? value : Date.parse(value || "");
  if (!Number.isFinite(ms)) return "";
  return new Date(ms + 7 * 3600 * 1000).toISOString().slice(0, 10);
}

function isExportableDossierCode(code) {
  const clean = String(code || "").trim();
  return clean.length >= 6 && clean.length <= 80 &&
    !EXPORT_DOSSIER_GARBAGE_RE.test(clean);
}

/** Lấy cờ đã lưu ở mốc thao tác; mốc cũ (trước khi có cờ riêng) thì lấy theo hồ sơ hiện tại. */
function pickStepFlag(step, record, key, fallback) {
  if (step && step[key] !== undefined && step[key] !== null) return step[key];
  if (record && record[key] !== undefined && record[key] !== null) return record[key];
  return fallback;
}

function parseReceivedDateFromDossierCode(code) {
  const m = String(code || "").match(/-(\d{2})(\d{2})(\d{2})-/);
  if (!m) return null;
  const year = 2000 + parseInt(m[1], 10);
  const month = parseInt(m[2], 10);
  const day = parseInt(m[3], 10);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return `${year}-${m[2]}-${m[3]}`;
}

function buildEventFromTimeline(dossierId, record, step) {
  const hasFee = pickStepFlag(step, record, "hasFee", true);
  const paymentStatus = pickStepFlag(step, record, "paymentStatus", "unpaid");
  const isFeeFree = hasFee === false || paymentStatus === "not_applicable";
  return {
    type: "dossier_transition",
    eventId: String(step.eventId),
    dossierCode: dossierId,
    procedureCode: String(pickStepFlag(step, record, "procedureCode", "")).trim(),
    receivedDate: parseReceivedDateFromDossierCode(dossierId),
    fromStatus: Number(step.fromStatus) || 1,
    toStatus: Number(step.toStatus) || 2,
    source: step.source || "auto_click",
    hasFee: !isFeeFree,
    paymentStatus: isFeeFree ? "not_applicable" : paymentStatus,
    digitizedCount: Number(pickStepFlag(step, record, "digitizedCount", 0)) || 0,
    hasSignedResult: Boolean(pickStepFlag(step, record, "hasSignedResult", false)),
    savedToRepo: Boolean(pickStepFlag(step, record, "savedToRepo", false)),
    csdlChecked: Boolean(identitySource(step)),
    csdlSource: identitySource(step),
    syncStatus: pickStepFlag(step, record, "syncStatus", "ok"),
    dueDate: pickStepFlag(step, record, "dueDate", null),
    isOnline: toTriState(pickStepFlag(step, record, "isOnline", null)),
    hasInputScan: toTriState(pickStepFlag(step, record, "hasInputScan", null)),
    hasResultFile: toTriState(pickStepFlag(step, record, "hasResultFile", null)),
    dueDateSource: pickStepFlag(step, record, "dueDateSource", ""),
    idSource: (step && step.idSource) || "",
    timestamp: step.timestamp,
  };
}

function cleanQueuedEvent(evt) {
  const out = { ...evt };
  EXPORT_QUEUE_ONLY_FIELDS.forEach((k) => delete out[k]);
  if (!out.type) out.type = "dossier_transition";
  return out;
}

/**
 * Gom sự kiện của 1 ngày (giờ VN) từ timeline hồ sơ + hàng đợi chưa gửi.
 * - Trùng eventId: ưu tiên bản trong hàng đợi (đầy đủ trường như lúc tạo).
 * - Bỏ mốc "open_*" (chỉ ghi nhận cục bộ, extension không bao giờ gửi lên máy chủ).
 * - Kết quả `events` đúng schema máy chủ nhận ở POST /api/ext766/events.
 */
function buildDailyOfficerExport(dossierStates, queue, dateKey, meta) {
  const day = dateKey || toVnDateKey(Date.now());
  const byId = new Map();

  Object.entries(dossierStates || {}).forEach(([id, rec]) => {
    if (!rec || !isExportableDossierCode(id)) return;
    if (rec.csdlEvent && toVnDateKey(rec.csdlEvent.timestamp) === day) {
      byId.set(rec.csdlEvent.eventId, { evt: rec.csdlEvent, pending: false });
    }
    (Array.isArray(rec.timeline) ? rec.timeline : []).forEach((step) => {
      if (!step || !step.eventId) return;
      const eid = String(step.eventId);
      if (eid.startsWith("open_") || eid.length > 80) return;
      if (toVnDateKey(step.timestamp) !== day) return;
      byId.set(eid, {
        evt: buildEventFromTimeline(id, rec, step),
        pending: false,
        legacy: step.paymentStatus === undefined,
      });
    });
  });

  (Array.isArray(queue) ? queue : []).forEach((q) => {
    if (!q || !q.eventId || !isExportableDossierCode(q.dossierCode)) return;
    if (toVnDateKey(q.timestamp) !== day) return;
    byId.set(String(q.eventId), { evt: cleanQueuedEvent(q), pending: true });
  });

  // Mốc lấy từ lịch sử thao tác mà chưa có cờ riêng (dữ liệu trước khi nâng cấp)
  const legacySteps = Array.from(byId.values()).filter((i) => i.legacy).length;
  const items = Array.from(byId.values()).sort(
    (a, b) => Date.parse(a.evt.timestamp) - Date.parse(b.evt.timestamp)
  );
  const events = items.map((i) => i.evt);
  const dossierCodes = new Set(events.map((e) => e.dossierCode));
  let todayNewDossierCount = 0;
  let carryOverDossierCount = 0;
  const csdlCheckedCount = new Set(events.filter(identitySource).map((e) => e.dossierCode)).size;
  dossierCodes.forEach((code) => {
    const recDate = parseReceivedDateFromDossierCode(code);
    if (recDate && recDate < day) carryOverDossierCount += 1;
    else todayNewDossierCount += 1;
  });
  // statusCounts: số HỒ SƠ theo trạng thái cuối trong ngày (trước đây đếm số lượt -> "Mã 4: 44"
  // trong khi chỉ 6 hồ sơ dừng ở Mã 4). Số lượt theo mã đích giữ ở eventStatusCounts.
  const lastByDossier = new Map();
  const eventStatusCounts = {};
  events.forEach((e) => {
    if (e.type === "identity_lookup") return;
    eventStatusCounts[e.toStatus] = (eventStatusCounts[e.toStatus] || 0) + 1;
    lastByDossier.set(e.dossierCode, e.toStatus);
  });
  const statusCounts = {};
  lastByDossier.forEach((st) => {
    statusCounts[st] = (statusCounts[st] || 0) + 1;
  });
  // Tách khối lượng: thao tác thật / mốc tự bù (Mã 9 khi trả KQ) / cán bộ chốt tay
  const actionBreakdown = { realActions: 0, autoInferred: 0, manualOfficer: 0 };
  const selfReceived = new Set();
  events.forEach((e) => {
    if (e.type === "identity_lookup") return;
    if (e.source === "auto_inferred") actionBreakdown.autoInferred += 1;
    else if (e.source === "manual_officer") actionBreakdown.manualOfficer += 1;
    else actionBreakdown.realActions += 1;
    if (e.toStatus === 2 && e.source !== "manual_officer") selfReceived.add(e.dossierCode);
  });
  const m = meta || {};

  return {
    format: "ext766-officer-daily-events",
    version: 1,
    date: day,
    generatedAt: new Date().toISOString(),
    officer: {
      name: m.officerName || "",
      officerId: m.officerId || "",
      unitId: m.unitId || "",
      unitName: m.unitName || "",
      deviceLinked: Boolean(m.officerId && m.unitId),
    },
    summary: {
      totalEvents: events.length,
      pendingNotSynced: items.filter((i) => i.pending).length,
      flagsFromCurrentState: legacySteps,
      dossierCount: dossierCodes.size,
      todayNewDossierCount,
      carryOverDossierCount,
      csdlCheckedCount,
      selfReceivedDossierCount: selfReceived.size,
      ...actionBreakdown,
      statusCounts,
      eventStatusCounts,
      score766: m.score766 !== undefined ? m.score766 : null,
      scoreTier: m.scoreTier || "",
      scoreBreakdown: m.scoreBreakdown || null,
    },
    // Máy chủ chỉ đọc trường này (POST /api/ext766/events nhận tối đa 100 sự kiện/lần)
    events,
  };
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

/**
 * Cộng N ngày làm việc (bỏ T7, CN và ngày nghỉ lễ trong ETX766_HOLIDAYS) theo giờ Việt Nam.
 * Hạn rơi vào 17:00 VN của ngày làm việc thứ N; nộp sau 15:00 thì tính từ ngày làm việc kế tiếp.
 */
const ETX766_HOLIDAYS = new Set([
  // Dương lịch cố định; ngày nghỉ Tết âm lịch/bù cần cập nhật theo thông báo hằng năm
  "2026-01-01", "2026-04-30", "2026-05-01", "2026-09-01", "2026-09-02",
  "2027-01-01", "2027-04-30", "2027-05-01", "2027-09-02",
]);

function isVnWorkingDay(y, m, d) {
  const dt = new Date(Date.UTC(y, m, d));
  const wd = dt.getUTCDay();
  if (wd === 0 || wd === 6) return false;
  return !ETX766_HOLIDAYS.has(dt.toISOString().slice(0, 10));
}

function addVnWorkingDaysMs(startMs, days) {
  const vn = new Date(startMs + 7 * 3600 * 1000);
  let y = vn.getUTCFullYear();
  let m = vn.getUTCMonth();
  let d = vn.getUTCDate();
  // Nộp sau 15:00 hoặc vào ngày nghỉ: ngày bắt đầu tính là ngày làm việc kế tiếp
  const startsNextDay = vn.getUTCHours() >= 15 || !isVnWorkingDay(y, m, d);
  let added = startsNextDay ? 0 : 1;
  const need = Math.max(1, Number(days) || 1);
  while (added < need) {
    const next = new Date(Date.UTC(y, m, d + 1));
    y = next.getUTCFullYear();
    m = next.getUTCMonth();
    d = next.getUTCDate();
    if (isVnWorkingDay(y, m, d)) added += 1;
  }
  return Date.UTC(y, m, d, 10, 0, 0); // 17:00 giờ VN
}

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
  // Trước đây cộng ngày lịch (N x 24h) -> hồ sơ nhận thứ Sáu bị báo quá hạn sai qua T7/CN
  return addVnWorkingDaysMs(startMs, Number(record.workingDayLimit) || 3);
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
  let hoursToDue = Math.round(((dueMs - refMs) / 3600000) * 10) / 10;
  const recDate = parseReceivedDateFromDossierCode(record.dossierId);
  const todayKey = toVnDateKey(nowMs);
  if (!record.dueDate && recDate && recDate < todayKey &&
      Number(record.currentStatus) >= 9 && hoursToDue < 0) {
    hoursToDue = 0;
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

/** Hài lòng / Công khai không đo được trong ngày: dùng số chính thức thay giả định 18 / 6. */
function applyOfficialToStats(stats, official) {
  if (!stats || !official || !official.sixGroups) return stats;
  const g = official.sixGroups;
  if (Number(g.satisfaction) > 0) stats.satisfactionScore = Number(g.satisfaction);
  if (Number(g.transparency) > 0) stats.transparencyScore = Number(g.transparency);
  return stats;
}

// ===== Hiệu chỉnh theo số liệu chính thức (bochiso766 / Cổng DVCQG) =====
const STORAGE_OFFICIAL = "ETX_766_OFFICIAL_METRICS";
const OFFICIAL_GROUP_MAX = {
  transparency: 6, progress: 20, online: 10, payment: 10, digitization: 22, satisfaction: 18,
};
const OFFICIAL_GROUP_PATTERNS = {
  transparency: /công khai/i,
  progress: /tiến độ/i,
  online: /dịch vụ công/i,
  payment: /thanh toán/i,
  digitization: /số (hóa|hoá|hoa)/i,
  satisfaction: /hài lòng/i,
};

/** 6 nhóm: nhận object {progress..} hoặc mảng [{name, score}] -> object số (null nếu không có gì). */
function normalizeOfficialSixGroups(raw) {
  if (!raw) return null;
  const out = {};
  const keys = Object.keys(OFFICIAL_GROUP_MAX);
  if (Array.isArray(raw)) {
    raw.forEach((g) => {
      const name = String((g && g.name) || "");
      if (/tổng/i.test(name)) return;
      const key = keys.find((k) => OFFICIAL_GROUP_PATTERNS[k].test(name));
      if (key && out[key] === undefined) out[key] = Number(g.score) || 0;
    });
  } else if (typeof raw === "object") {
    keys.forEach((k) => {
      if (raw[k] !== undefined && raw[k] !== null) out[k] = Number(raw[k]) || 0;
    });
  }
  keys.forEach((k) => {
    if (out[k] !== undefined) out[k] = Math.min(OFFICIAL_GROUP_MAX[k], Math.max(0, out[k]));
  });
  return keys.some((k) => Number(out[k]) > 0) ? out : null;
}

/** Chuẩn hóa số liệu chính thức để lưu trên máy (null nếu không có điểm hợp lệ). */
function normalizeOfficialForCache(raw, nowMs) {
  if (!raw || typeof raw !== "object") return null;
  const score = Number(raw.currentScore);
  if (!Number.isFinite(score) || score <= 0 || score > 100) return null;
  const totals = raw.summaryTotals || {};
  const periodReceived = Number(raw.periodReceived) || Number(totals.received) || 0;
  return {
    dataDate: String(raw.dataDate || ""),
    currentScore: Math.round(score * 100) / 100,
    isExactScore: Boolean(raw.isExactScore),
    sixGroups: normalizeOfficialSixGroups(raw.sixGroups),
    periodReceived: periodReceived > 0 ? Math.round(periodReceived) : 0,
    cachedAt: new Date(nowMs || Date.now()).toISOString(),
  };
}

/**
 * Điểm chính thức + ảnh hưởng ước tính của hôm nay.
 * Điểm chính thức là cộng dồn cả kỳ; hồ sơ hôm nay chỉ chiếm tỷ trọng w = hôm nay / (kỳ + hôm nay),
 * nên điểm dự kiến từng nhóm = chính thức + (hôm nay − chính thức) × w. Không có số hồ sơ cả kỳ
 * hoặc thiếu 6 nhóm -> không tính ảnh hưởng (impact = null), chỉ hiển thị điểm chính thức.
 */
function computeOfficialCalibration(official, scoreResult, stats) {
  if (!official || !(Number(official.currentScore) > 0)) return null;
  const todayCount = Number(stats && stats.totalReceived) || 0;
  const period = Number(official.periodReceived) || 0;
  const groups = official.sixGroups;
  const base = {
    officialScore: official.currentScore,
    officialDate: official.dataDate || "",
    isExactScore: Boolean(official.isExactScore),
    todayDossiers: todayCount,
    periodDossiers: period,
    weight: null,
    projectedScore: null,
    impact: null,
    groupImpact: null,
  };
  const b = scoreResult && scoreResult.breakdown;
  if (!groups || !b || todayCount === 0 || period === 0) return base;
  const w = todayCount / (period + todayCount);
  const groupImpact = {};
  let projected = 0;
  Object.keys(OFFICIAL_GROUP_MAX).forEach((k) => {
    const off = Number(groups[k]);
    if (!Number.isFinite(off)) return;
    // Công khai / Hài lòng không đo được trong ngày -> giữ số chính thức
    const measurable = ["progress", "online", "payment", "digitization"].includes(k);
    const today = measurable ? Number(b[k]) || 0 : off;
    const proj = off + (today - off) * w;
    groupImpact[k] = Math.round((proj - off) * 1000) / 1000;
    projected += proj;
  });
  // Có nhóm thiếu trong số chính thức: không tổng hợp được dự kiến chính xác
  const complete = Object.keys(OFFICIAL_GROUP_MAX).every((k) => Number.isFinite(Number(groups[k])));
  const impactSum = Object.values(groupImpact).reduce((s, v) => s + v, 0);
  return {
    ...base,
    weight: Math.round(w * 100000) / 100000,
    projectedScore: complete
      ? Math.round(projected * 100) / 100
      : Math.round((official.currentScore + impactSum) * 100) / 100,
    impact: Math.round(impactSum * 1000) / 1000,
    groupImpact,
  };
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
