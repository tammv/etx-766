// Background service worker for dynamic 766 scoring, recording, export/import
try {
  importScripts("../utils/constants.js", "dossierEngine.js");
} catch (e) {
  // Constants might be loaded in browser environment
}

const STORAGE_WORKFLOWS = "ETX_766_WORKFLOWS";
const STORAGE_STATS = "ETX_766_DAILY_STATS";
const STORAGE_RECORDING_SESSION = "ETX_766_RECORDING_SESSION";
const STORAGE_DOSSIER_STATES = "ETX_766_DOSSIER_STATES";
const STORAGE_IDENTITY_CHECKS = "ETX_766_IDENTITY_CHECKS";

const LEGACY_SEED_CODES = ["BKHCN_ONLINE", "BKHCN_TRA_KQ", "BKHCN_BO_SUNG"];
const LEGACY_DEFAULT_RECORDED_AT = "2026-12-08T00:00:00.000Z";

const SOURCE_PRIORITY = {
  auto_click: 4,
  auto_list: 3,
  auto_inferred: 2,
  manual_officer: 1,
};
const TERMINAL_STATUS_CODES = new Set([3, 7, 8, 10]);

function stripLegacySeededWorkflows(workflowsMap) {
  const cleaned = { ...(workflowsMap || {}) };
  if (
    cleaned["2.000815"] &&
    cleaned["2.000815"].recordedAt === LEGACY_DEFAULT_RECORDED_AT
  ) {
    delete cleaned["2.000815"];
  }
  LEGACY_SEED_CODES.forEach((code) => {
    delete cleaned[code];
  });
  return cleaned;
}

function getInitialStats() {
  // Ngày theo giờ Việt Nam (trước 7h sáng toISOString() còn là ngày hôm trước)
  const todayStr = toVnDateKey(Date.now());
  return {
    date: todayStr,
    totalReceived: 0,
    digitizedReceived: 0,
    onlineDossiers: 0,
    feeRequiredCount: 0,
    onlinePayments: 0,
    onTimeCompleted: 0,
    totalCompleted: 0,
    satisfactionScore: 0.0,
    warningDossiers: [],
    recentDossiers: [],
  };
}

function calculateBreakdownValues(stats) {
  const rec = stats.totalReceived || 0;
  const comp = stats.totalCompleted || 0;
  const feeReq = typeof stats.feeRequiredCount === "number"
    ? stats.feeRequiredCount
    : rec;
  let payment = 0;
  if (rec > 0 && feeReq === 0) {
    payment = 10.0;
  } else if (feeReq > 0) {
    payment = Math.min(10.0, ((stats.onlinePayments || 0) / feeReq) * 10.0);
  }
  // Số hóa = 11đ SHHS (đầu vào / hồ sơ tiếp nhận) + 11đ KQĐT (kết quả điện tử / hồ sơ đã xử lý xong).
  // Chưa có hồ sơ xong (resultRequired = 0) hoặc dữ liệu cũ thiếu trường: KQĐT tính đủ như cách cũ.
  const inputPart = rec > 0
    ? Math.min(11.0, ((stats.digitizedReceived || 0) / rec) * 11.0) : 0;
  const resultReq = Number(stats.resultRequired) || 0;
  const resultPart = rec === 0
    ? 0
    : (resultReq > 0 && typeof stats.resultDigitized === "number"
      ? Math.min(11.0, (stats.resultDigitized / resultReq) * 11.0)
      : (rec > 0 ? Math.min(11.0, ((stats.digitizedReceived || 0) / rec) * 11.0) : 0));
  return {
    online: rec > 0
      ? Math.min(10.0, ((stats.onlineDossiers || 0) / rec) * 10.0) : 0,
    payment,
    digitization: inputPart + resultPart,
    progress: comp > 0
      ? Math.min(20.0, ((stats.onTimeCompleted || 0) / comp) * 20.0) : 0,
    // Hài lòng / Công khai: số chính thức nếu đã đồng bộ (applyOfficialToStats), không có thì 18 / 6 như cũ
    satisfaction: Math.min(18.0, stats.satisfactionScore || 18.0),
    transparency: rec > 0 || comp > 0 ? Math.min(6.0, stats.transparencyScore || 6.0) : 0,
  };
}

function determineScoreTier(total) {
  if (total >= 80) return "Xuất sắc (>=80)";
  if (total >= 70) return "Khá (70-<80)";
  if (total >= 50) return "Trung bình (50-<70)";
  return "Yếu (<50)";
}

function computeScoreBreakdown(stats) {
  const rec = stats.totalReceived || 0;
  const comp = stats.totalCompleted || 0;
  if (rec === 0 && comp === 0) {
    return {
      total: 0.0,
      maxScore: 86.0,
      tier: "Chưa có dữ liệu",
      breakdown: {
        online: 0, payment: 0, digitization: 0, progress: 0, satisfaction: 0,
      },
    };
  }
  const raw = calculateBreakdownValues(stats);
  const total = raw.online + raw.payment + raw.digitization +
    raw.progress + raw.satisfaction + (raw.transparency || 0);
  const rounded = Math.round(total * 100) / 100;
  return {
    total: rounded,
    maxScore: 86.0,
    tier: determineScoreTier(rounded),
    breakdown: {
      online: Math.round(raw.online * 100) / 100,
      payment: Math.round(raw.payment * 100) / 100,
      digitization: Math.round(raw.digitization * 100) / 100,
      progress: Math.round(raw.progress * 100) / 100,
      satisfaction: Math.round(raw.satisfaction * 100) / 100,
      transparency: Math.round((raw.transparency || 0) * 100) / 100,
    },
  };
}

const STORAGE_LAST_SYNC_AT = "ETX_766_LAST_SYNC_AT";
const STORAGE_LAST_SYNC_SLOT = "ETX_766_LAST_SYNC_SLOT";
const SYNC_SLOTS_MINUTES = [9 * 60, 12 * 60, 15 * 60, 16 * 60 + 30, 18 * 60];
const SYNC_INTERVAL_MS = 3 * 60 * 60 * 1000;

function ensureSyncAlarm() {
  if (typeof chrome !== "undefined" && chrome.alarms) {
    chrome.alarms.create("ETX_766_SYNC_QUEUE", { periodInMinutes: 15 });
  }
}

function resolveDueSyncSlot(now) {
  const mins = now.getHours() * 60 + now.getMinutes();
  if (mins < 7 * 60 || mins > 18 * 60 + 5) return null;
  let latestSlot = null;
  for (const slot of SYNC_SLOTS_MINUTES) {
    if (mins >= slot) latestSlot = slot;
  }
  const dateKey = now.toISOString().split("T")[0];
  return latestSlot !== null ? `${dateKey}@${latestSlot}` : `${dateKey}@open`;
}

async function runScheduledBatchSync() {
  const now = new Date();
  const slotKey = resolveDueSyncSlot(now);
  if (!slotKey) return;
  const store = await chrome.storage.local.get([
    "ETX_766_CONFIG",
    STORAGE_EVENT_QUEUE,
    STORAGE_LAST_SYNC_AT,
    STORAGE_LAST_SYNC_SLOT,
  ]);
  const queue = Array.isArray(store[STORAGE_EVENT_QUEUE])
    ? store[STORAGE_EVENT_QUEUE]
    : [];
  if (queue.length === 0) return;

  const lastAt = Date.parse(store[STORAGE_LAST_SYNC_AT] || "") || 0;
  const elapsedOk = !lastAt || now.getTime() - lastAt >= SYNC_INTERVAL_MS;
  const newSlot = store[STORAGE_LAST_SYNC_SLOT] !== slotKey &&
    !slotKey.endsWith("@open");
  if (!elapsedOk && !newSlot) return;

  const url = store.ETX_766_CONFIG && store.ETX_766_CONFIG.backendSyncUrl;
  if (!url || typeof flushEventQueue !== "function") return;
  const res = await flushEventQueue(url);
  if (res && !res.error && !res.skipped) {
    await chrome.storage.local.set({
      [STORAGE_LAST_SYNC_AT]: now.toISOString(),
      [STORAGE_LAST_SYNC_SLOT]: slotKey,
    });
    if (typeof pullOfficerOverviewFromBackend === "function") {
      await pullOfficerOverviewFromBackend(url);
    }
    if (typeof refreshOnlySelectedWorkflows === "function") {
      await refreshOnlySelectedWorkflows(url);
    }
  }
}

chrome.runtime.onInstalled.addListener(async () => {
  const data = await chrome.storage.local.get([
    STORAGE_WORKFLOWS,
    STORAGE_STATS,
  ]);
  const cleaned = stripLegacySeededWorkflows(data[STORAGE_WORKFLOWS]);
  await chrome.storage.local.set({ [STORAGE_WORKFLOWS]: cleaned });
  await chrome.storage.local.remove("ETX_766_SOFTWARE_BUTTONS");
  if (!data[STORAGE_STATS]) {
    await chrome.storage.local.set({ [STORAGE_STATS]: getInitialStats() });
  }
  ensureSyncAlarm();
});

if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.onStartup) {
  chrome.runtime.onStartup.addListener(() => {
    ensureSyncAlarm();
    runScheduledBatchSync();
  });
}

if (typeof chrome !== "undefined" && chrome.alarms && chrome.alarms.onAlarm) {
  chrome.alarms.onAlarm.addListener(async (alarm) => {
    if (alarm.name !== "ETX_766_SYNC_QUEUE") return;
    await runScheduledBatchSync();
  });
}

async function handleGetWorkflows(sendResponse) {
  const data = await chrome.storage.local.get(STORAGE_WORKFLOWS);
  sendResponse({ success: true, workflows: data[STORAGE_WORKFLOWS] || {} });
}

async function handleSaveWorkflow(workflow, sendResponse) {
  const data = await chrome.storage.local.get(STORAGE_WORKFLOWS);
  const current = data[STORAGE_WORKFLOWS] || {};
  current[workflow.procedureCode] = workflow;
  await chrome.storage.local.set({
    [STORAGE_WORKFLOWS]: current,
    [STORAGE_RECORDING_SESSION]: { isActive: false },
  });
  const jsonString = JSON.stringify(workflow, null, 2);
  sendResponse({ success: true, jsonString });
}

async function handleStartRecording(msg, sendResponse) {
  const code = (typeof msg === "object" ? msg.code : msg) || "TTHC_MOI";
  const name = (typeof msg === "object" ? msg.name : "") || "Thủ tục mới";
  const serviceUrl = (typeof msg === "object" && msg.serviceUrl) || "";
  const session = {
    isActive: true,
    isPaused: true,
    procedureCode: code,
    procedureName: name,
    softwareId: (typeof msg === "object" && msg.softwareId) || "danang-motcua",
    workingDayLimit: (typeof msg === "object" && msg.workingDayLimit) || 5,
    hasFee: typeof msg === "object" && msg.hasFee !== undefined ? msg.hasFee : true,
    resultIsDocument: typeof msg === "object" && msg.resultIsDocument !== undefined ? msg.resultIsDocument : true,
    mainFlow: (typeof msg === "object" && Array.isArray(msg.mainFlow)) ? msg.mainFlow : null,
    serviceUrl: serviceUrl,
    steps: [],
    startedAt: Date.now(),
  };
  await chrome.storage.local.set({ [STORAGE_RECORDING_SESSION]: session });
  sendResponse({ success: true, session });
}

async function handleRegisterWarningDossier(data, sendResponse) {
  if (!data || !data.id) {
    if (sendResponse) sendResponse({ success: false });
    return;
  }
  const store = await chrome.storage.local.get(STORAGE_STATS);
  const stats = store[STORAGE_STATS] || getInitialStats();
  if (!stats.warningDossiers) stats.warningDossiers = [];
  const exists = stats.warningDossiers.some((d) => d.id === data.id);
  if (!exists) {
    stats.warningDossiers.push({
      id: data.id,
      reason: data.reason || "Nộp sau 15h00 (D+1)",
      time: new Date().toLocaleTimeString("vi-VN"),
      cutoffAfter15: !!data.cutoffAfter15,
      deadlineReminder: "Cần đôn đốc trước 16h30 hôm nay",
    });
    await chrome.storage.local.set({ [STORAGE_STATS]: stats });
  }
  if (sendResponse) {
    sendResponse({ success: true, count: stats.warningDossiers.length });
  }
}

async function handleStopRecording(sendResponse) {
  const data = await chrome.storage.local.get(STORAGE_RECORDING_SESSION);
  const session = data[STORAGE_RECORDING_SESSION] || {};
  session.isActive = false;
  await chrome.storage.local.set({ [STORAGE_RECORDING_SESSION]: session });
  sendResponse({ success: true, session });
}

async function handleGetRecordingSession(sendResponse) {
  const data = await chrome.storage.local.get(STORAGE_RECORDING_SESSION);
  sendResponse({
    success: true,
    session: data[STORAGE_RECORDING_SESSION] || { isActive: false },
  });
}

async function handleExportWorkflows(sendResponse) {
  const data = await chrome.storage.local.get(STORAGE_WORKFLOWS);
  const workflows = data[STORAGE_WORKFLOWS] || {};
  const payload = typeof convertToStandard766Payload === "function"
    ? convertToStandard766Payload(workflows)
    : {
        version: "766-2026.11-1",
        exportedAt: new Date().toISOString(),
        workflows,
      };
  sendResponse({ success: true, jsonString: JSON.stringify(payload, null, 2) });
}

async function handleImportWorkflows(jsonString, sendResponse) {
  try {
    const parsed = JSON.parse(jsonString);
    const workflowsToImport = typeof parseStandard766Payload === "function"
      ? parseStandard766Payload(parsed)
      : (parsed.workflows || (parsed.procedureCode ? { [parsed.procedureCode]: parsed } : parsed));
    const data = await chrome.storage.local.get(STORAGE_WORKFLOWS);
    const merged = { ...(data[STORAGE_WORKFLOWS] || {}), ...workflowsToImport };
    await chrome.storage.local.set({ [STORAGE_WORKFLOWS]: merged });
    const count = Object.keys(workflowsToImport).length;
    sendResponse({ success: true, importedCount: count });
  } catch (err) {
    sendResponse({ success: false, error: err.message });
  }
}

async function handleResetData(sendResponse) {
  await chrome.storage.local.set({
    [STORAGE_WORKFLOWS]: {},
    [STORAGE_DOSSIER_STATES]: {},
    [STORAGE_IDENTITY_CHECKS]: {},
    [STORAGE_EVENT_QUEUE]: [],
    [STORAGE_STATS]: getInitialStats(),
    [STORAGE_RECORDING_SESSION]: { isActive: false },
  });
  await chrome.storage.local.remove("ETX_766_SOFTWARE_BUTTONS");
  sendResponse({ success: true });
}

async function handleDeleteWorkflow(code, sendResponse) {
  const data = await chrome.storage.local.get(STORAGE_WORKFLOWS);
  const current = data[STORAGE_WORKFLOWS] || {};
  if (current[code]) {
    delete current[code];
    await chrome.storage.local.set({ [STORAGE_WORKFLOWS]: current });
  }
  sendResponse({ success: true, remaining: Object.keys(current).length });
}

/** Hồ sơ đã thật sự qua bước thu phí (Mã 6). Mã 10 KHÔNG còn tự coi là đã thanh toán. */
function hasRecordPassedCode6(d) {
  if (!d) return false;
  const st = Number(d.currentStatus) || 0;
  if (st === 6) return true;
  if (d.transitions && d.transitions[6]) return true;
  return (d.timeline || []).some((s) => Number(s.toStatus) === 6);
}

/** Có thao tác thật (không tính mốc tự bù / mốc chỉ theo dõi) vào ngày dayKey (giờ VN). */
function hasRealActionOnDay(rec, dayKey) {
  return (rec.timeline || []).some((s) =>
    s && s.timestamp &&
    s.source !== "auto_inferred" &&
    !String(s.eventId || "").startsWith("open_") &&
    Number(s.toStatus) >= 2 &&
    toVnDateKey(s.timestamp) === dayKey
  );
}

function recalculateStatsFromDossiers(dossierStates, existingStats) {
  const base = { ...(existingStats || getInitialStats()) };
  const validList = Object.entries(dossierStates || {})
    .filter(([id, rec]) => isValidStoredDossierId(id) && rec)
    .map(([, rec]) => rec);
  if (validList.length === 0) return base;

  // Điểm "hôm nay": chỉ hồ sơ có thao tác thật trong ngày (giờ VN); bỏ hồ sơ chỉ theo dõi (bôi đen/mở xem)
  // và hồ sơ của ngày cũ (trước đây cộng dồn toàn bộ hồ sơ đã lưu trên máy).
  const todayKey = toVnDateKey(Date.now());
  const todayStates = {};
  for (const [id, rec] of Object.entries(dossierStates || {})) {
    if (!isValidStoredDossierId(id) || !rec || rec.followOnly) continue;
    if (Number(rec.currentStatus) < 2) continue;
    if (!hasRealActionOnDay(rec, todayKey)) continue;
    todayStates[id] = rec;
  }
  const { dossiers } = evaluateAllDossierSla(todayStates);
  let totalReceived = 0;
  let digitizedReceived = 0;
  let onlineDossiers = 0;
  let feeRequiredCount = 0;
  let onlinePayments = 0;
  let totalCompleted = 0;
  let onTimeCompleted = 0;

  let resultDigitized = 0;
  let resultRequired = 0;
  const flagCoverage = { online: 0, inputScan: 0, resultFile: 0 };

  for (const d of Object.values(dossiers || {})) {
    if (!d || !isValidStoredDossierId(d.dossierId)) continue;
    totalReceived += 1;
    // Trực tuyến: chỉ trừ khi đọc rõ "Hình thức nộp: Trực tiếp/Bưu chính"; không đọc được -> như cũ
    if (d.isOnline === true || d.isOnline === false) flagCoverage.online += 1;
    if (d.isOnline !== false) onlineDossiers += 1;
    // SHHS (số hóa đầu vào): chỉ trừ khi thấy rõ chưa có tệp scan; không xác định -> như cũ
    if (d.hasInputScan === true || d.hasInputScan === false) flagCoverage.inputScan += 1;
    if (isInputDigitized(d)) digitizedReceived += 1;
    // KQĐT (kết quả điện tử): chỉ xét hồ sơ đã xử lý xong (Mã 9/10)
    if ((Number(d.currentStatus) || 0) >= 9) {
      resultRequired += 1;
      if (d.hasResultFile === true || d.hasResultFile === false) flagCoverage.resultFile += 1;
      if (d.hasResultFile !== false) resultDigitized += 1;
    }
    const passed6 = hasRecordPassedCode6(d);
    const isFeeFree =
      !passed6 && (d.hasFee === false || d.paymentStatus === "not_applicable");
    if (!isFeeFree) {
      feeRequiredCount += 1;
      if (isOnlinePaymentStatus(d, passed6)) {
        onlinePayments += 1;
      }
    }
    const hasOverdue =
      (d.slaAlerts || []).some((a) => a.severity === "danger") ||
      (Number(d.currentStatus) >= 9 &&
        d.hoursToDue !== null &&
        d.hoursToDue !== undefined &&
        d.hoursToDue < 0);
    if ((Number(d.currentStatus) || 0) >= 9) {
      totalCompleted += 1;
      if (!hasOverdue) onTimeCompleted += 1;
    }
  }
  // Chưa có hồ sơ xong trong ngày: tạm tính tiến độ theo hồ sơ đang giữ chưa quá hạn (đánh dấu ước tính)
  let progressEstimated = false;
  if (totalCompleted === 0 && totalReceived > 0) {
    const overdueCnt = Object.values(dossiers || {}).filter((d) =>
      (d.slaAlerts || []).some((a) => a.severity === "danger")
    ).length;
    totalCompleted = totalReceived;
    onTimeCompleted = Math.max(0, totalReceived - overdueCnt);
    progressEstimated = true;
  }
  return {
    ...base,
    totalReceived,
    digitizedReceived,
    onlineDossiers,
    feeRequiredCount,
    onlinePayments,
    totalCompleted,
    onTimeCompleted,
    resultDigitized,
    resultRequired,
    progressEstimated,
    flagCoverage,
  };
}

/** SHHS: true/false đọc được trên trang thắng; không xác định -> cách cũ (đã tiếp nhận = đã số hóa). */
function isInputDigitized(d) {
  if (d.hasInputScan === true) return true;
  if (d.hasInputScan === false) return false;
  return (Number(d.digitizedCount) || 0) > 0 || (Number(d.currentStatus) || 0) >= 2;
}

/** TTTT: thanh toán trực tuyến; thu tiền mặt tại quầy (paid_offline) không tính. */
function isOnlinePaymentStatus(d, passed6) {
  if (d.paymentStatus === "paid_offline") return false;
  return Boolean(passed6) || d.paymentStatus === "paid" || d.paymentStatus === "qr_pending";
}

async function handleGetStats(sendResponse) {
  const data = await chrome.storage.local.get([
    STORAGE_STATS,
    STORAGE_DOSSIER_STATES,
    STORAGE_OFFICIAL,
  ]);
  const dossierStates = data[STORAGE_DOSSIER_STATES] || {};
  const official = data[STORAGE_OFFICIAL] || null;
  let rawStats = data[STORAGE_STATS] || getInitialStats();
  rawStats = recalculateStatsFromDossiers(dossierStates, rawStats);
  applyOfficialToStats(rawStats, official);
  if (Array.isArray(rawStats.recentDossiers)) {
    rawStats.recentDossiers = rawStats.recentDossiers.filter((d) =>
      isValidStoredDossierId(d && (d.id || d.dossierId))
    );
  }
  if (Array.isArray(rawStats.warningDossiers)) {
    rawStats.warningDossiers = rawStats.warningDossiers.filter((w) =>
      isValidStoredDossierId(w && (w.id || w.dossierId))
    );
  }
  await chrome.storage.local.set({ [STORAGE_STATS]: rawStats });
  const scoreResult = computeScoreBreakdown(rawStats);
  // Điểm hôm nay chỉ là ước tính trong ngày; kèm điểm chính thức (cả kỳ) + ảnh hưởng ước tính
  const calibration = computeOfficialCalibration(official, scoreResult, rawStats);
  sendResponse({ success: true, stats: rawStats, scoreResult, calibration });
}

/** Lưu số liệu chính thức ngay khi cán bộ bấm đồng bộ trên bochiso766 (không chờ máy chủ). */
async function cacheOfficialFromBochisoPayload(payload) {
  const om = payload && payload.officialMetrics;
  if (!om) return;
  const procs = (payload.snapshot && payload.snapshot.procedures) || [];
  const periodReceived = (om.summaryTotals && Number(om.summaryTotals.received)) ||
    procs.reduce((s, p) => s + (Number(p.received) || 0), 0);
  const official = normalizeOfficialForCache({ ...om, periodReceived });
  if (!official) return;
  const prev = (await chrome.storage.local.get(STORAGE_OFFICIAL))[STORAGE_OFFICIAL];
  // Không để điểm ước tính đè điểm chính xác đã có của cùng ngày dữ liệu
  if (prev && prev.isExactScore && !official.isExactScore && prev.dataDate === official.dataDate) {
    return;
  }
  if (!official.sixGroups && prev && prev.sixGroups) official.sixGroups = prev.sixGroups;
  await chrome.storage.local.set({ [STORAGE_OFFICIAL]: official });
}

function resolveStatusCodeFromEvent(eventData) {
  if (eventData && Number(eventData.statusCode) > 0) {
    return Number(eventData.statusCode);
  }
  if (!eventData) return 0;
  if (eventData.type === "RECEIVE_SUCCESS") return 2;
  if (eventData.type === "PAYMENT_SUCCESS") return 6;
  if (eventData.type === "COMPLETE_SUCCESS") return 10;
  return 0;
}

function canApplyTransition(record, statusCode, source, forceOverride) {
  if (forceOverride) {
    return { allowed: true, isUpgradeOnly: false };
  }
  if (record.locked && statusCode !== record.currentStatus) {
    return {
      allowed: false,
      reason: `Hồ sơ đã khóa ở trạng thái kết thúc (Mã ${record.currentStatus}).`,
    };
  }
  const cur = Number(record.currentStatus) || 1;
  if (statusCode < cur && source !== "manual_officer") {
    return {
      allowed: false,
      reason: `Không tự động lùi trạng thái (đang Mã ${cur} ➔ Mã ${statusCode}).`,
    };
  }
  const existing = record.transitions[statusCode];
  if (!existing) {
    return { allowed: true, isUpgradeOnly: false };
  }
  const newPrio = SOURCE_PRIORITY[source] || 0;
  const oldPrio = SOURCE_PRIORITY[existing.source] || 0;
  if (newPrio > oldPrio) {
    return { allowed: true, isUpgradeOnly: true };
  }
  return {
    allowed: false,
    isDuplicate: true,
    reason: `Mã ${statusCode} đã được ghi nhận (${existing.source}).`,
  };
}

function recordStatusOnDossier(dossierStates, payload) {
  const id = (payload.dossierId || "").trim();
  const statusCode = Number(payload.statusCode);
  const source = payload.source || "auto_click";
  const nowIso = new Date().toISOString();
  if (!id || !statusCode) {
    return { applied: false, reason: "Thiếu mã hồ sơ hoặc mã trạng thái." };
  }
  const record = dossierStates[id] || {
    dossierId: id,
    procedureCode: payload.procedureCode || "",
    softwareId: payload.softwareId || "btp-hotich",
    workingDayLimit: Number(payload.workingDayLimit) || 1,
    currentStatus: 1,
    currentAssignee: "",
    statusEnteredAt: nowIso,
    dueDate: payload.dueDate || null,
    feeAmount: 0,
    paymentStatus: "unpaid",
    digitizedCount: 0,
    supplementCount: 0,
    locked: false,
    completedCounted: false,
    transitions: {},
    timeline: [],
  };
  const check = canApplyTransition(
    record,
    statusCode,
    source,
    Boolean(payload.forceOverride)
  );
  if (!check.allowed) {
    return { applied: false, ...check, record, events: [] };
  }
  // Cùng mã trạng thái đã ghi nhận (vd gắn mã sau "Lưu & in phiếu hẹn" rồi bấm thêm nút Tiếp nhận):
  // chỉ cập nhật thông tin hồ sơ + nguồn ghi nhận, KHÔNG sinh thêm lượt "2→2".
  if (check.isUpgradeOnly && statusCode === Number(record.currentStatus)) {
    syncDossierMetadata(record, payload, statusCode, nowIso);
    record.transitions[statusCode] = {
      ...record.transitions[statusCode],
      source,
    };
    dossierStates[id] = record;
    return { applied: true, isUpgradeOnly: true, record, events: [] };
  }
  const prevStatus = record.currentStatus;
  const createdEvents = [];
  let inferredCode9 = false;
  // Hồ sơ chỉ "theo dõi" (bôi đen) nay có thao tác thật -> thành hồ sơ đã xử lý
  if (record.followOnly && statusCode >= 2) delete record.followOnly;
  // Cập nhật thông tin hồ sơ TRƯỚC, để mốc Mã 9 tự bù mang đúng trạng thái thanh toán / số hóa
  syncDossierMetadata(record, payload, statusCode, nowIso);
  if (statusCode === 6) {
    // Đã qua bước thu phí (xuất hóa đơn/biên lai hoặc tạo QR) mới coi là có thanh toán
    record.hasFee = true;
    if (record.paymentStatus !== "paid" && record.paymentStatus !== "paid_offline") {
      record.paymentStatus = payload.paymentStatus === "paid" ? "paid" : "qr_pending";
    }
  }
  // Không tự đặt "đã thanh toán" chỉ vì hồ sơ lên Mã 10: thanh toán phải đọc được thật hoặc qua Mã 6
  if (statusCode >= 2 && (record.digitizedCount || 0) === 0) {
    record.digitizedCount = 1;
  }
  if (statusCode === 10 && !record.transitions[9] && !payload.forceOverride) {
    const t9 = payload.inferredApprovalTime || nowIso;
    record.transitions[9] = {
      source: "auto_inferred",
      timestamp: t9,
      note: "Tự động bù mốc Mã 9 khi trả kết quả",
    };
    const evt9 = createDossierEvent({
      ...payload,
      dossierCode: id,
      procedureCode: record.procedureCode || payload.procedureCode || "",
      hasFee: record.hasFee,
      paymentStatus: record.paymentStatus || "unpaid",
      digitizedCount: record.digitizedCount || 0,
      csdlChecked: Boolean(record.csdlChecked),
      csdlSource: identitySource(record),
      hasSignedResult: Boolean(record.hasSignedResult),
      savedToRepo: Boolean(record.savedToRepo),
      dueDate: record.dueDate || null,
      isOnline: record.isOnline,
      hasInputScan: record.hasInputScan,
      hasResultFile: record.hasResultFile,
      dueDateSource: record.dueDateSource || "",
      fromStatus: prevStatus,
      toStatus: 9,
      actionLabel: "Đã xử lý xong (Tự bù mốc Mã 9)",
      source: "auto_inferred",
      timestamp: t9,
    });
    appendTimelineEntry(record, evt9, record.transitions[9].note);
    createdEvents.push(evt9);
    inferredCode9 = true;
  }
  record.transitions[statusCode] = {
    source,
    timestamp: payload.timestamp || nowIso,
    note: payload.note || "",
  };
  record.currentStatus = statusCode;
  if (TERMINAL_STATUS_CODES.has(statusCode)) {
    record.locked = true;
  } else if (payload.forceOverride) {
    record.locked = false;
  }
  const mainEvt = createDossierEvent({
    ...payload,
    dossierCode: id,
    procedureCode: record.procedureCode || payload.procedureCode || "",
    hasFee: record.hasFee,
    paymentStatus: record.paymentStatus || payload.paymentStatus || "unpaid",
    digitizedCount: record.digitizedCount || 0,
    dueDate: record.dueDate || null,
    csdlChecked: Boolean(record.csdlChecked),
    csdlSource: identitySource(record),
    isOnline: record.isOnline,
    hasInputScan: record.hasInputScan,
    hasResultFile: record.hasResultFile,
    dueDateSource: record.dueDateSource || "",
    fromStatus: inferredCode9 ? 9 : prevStatus,
    toStatus: statusCode,
    actionLabel: payload.actionLabel || `Chuyển Mã ${statusCode}`,
    source,
    timestamp: payload.timestamp || nowIso,
  });
  appendTimelineEntry(record, mainEvt, payload.note || "");
  createdEvents.push(mainEvt);
  dossierStates[id] = record;
  return {
    applied: true,
    isUpgradeOnly: check.isUpgradeOnly,
    inferredCode9,
    record,
    events: createdEvents,
  };
}

function applyStatsForEvent(stats, eventData, statusCode, dossierRecord) {
  const isFeeFree =
    eventData.hasFee === false ||
    eventData.paymentStatus === "not_applicable" ||
    Boolean(eventData.kpiFlags && eventData.kpiFlags.feeExempt);

  if (eventData.type === "RECEIVE_SUCCESS" || statusCode === 2) {
    stats.totalReceived += 1;
    if (!isFeeFree) {
      stats.feeRequiredCount = (stats.feeRequiredCount || 0) + 1;
    }
    if (eventData.hasInputScan !== false) stats.digitizedReceived += 1;
    if (eventData.isOnline !== false) stats.onlineDossiers += 1;
    if (
      !isFeeFree &&
      (eventData.paymentStatus === "paid" ||
        eventData.paymentStatus === "qr_pending")
    ) {
      // paid_offline (tiền mặt tại quầy) không vào nhánh này -> không tính TTTT
      if (!dossierRecord || !dossierRecord.paymentCounted) {
        stats.onlinePayments += 1;
        if (dossierRecord) dossierRecord.paymentCounted = true;
      }
    }
  } else if (eventData.type === "PAYMENT_SUCCESS" || statusCode === 6) {
    if (eventData.paymentStatus === "paid_offline") return;
    if (!dossierRecord || !dossierRecord.paymentCounted) {
      stats.onlinePayments += 1;
      if (dossierRecord) dossierRecord.paymentCounted = true;
    }
  } else if (statusCode === 9 || statusCode === 10 ||
      eventData.type === "COMPLETE_SUCCESS") {
    if (!dossierRecord || !dossierRecord.completedCounted) {
      stats.totalCompleted += 1;
      if (eventData.isOnTime !== false) stats.onTimeCompleted += 1;
      if (dossierRecord) dossierRecord.completedCounted = true;
    }
  }
}

function appendRecentDossier(stats, payload, statusCode) {
  if (!stats.recentDossiers) stats.recentDossiers = [];
  if (!payload.dossierId) return;
  stats.recentDossiers.unshift({
    id: payload.dossierId,
    type: payload.type || `STATUS_${statusCode}`,
    statusCode: statusCode || null,
    source: payload.source || "auto_click",
    note: payload.note || "",
    time: new Date().toLocaleTimeString("vi-VN"),
  });
  if (stats.recentDossiers.length > 15) {
    stats.recentDossiers = stats.recentDossiers.slice(0, 15);
  }
}

async function enqueueCreatedEvents(events, options) {
  if (!Array.isArray(events) || events.length === 0) return;
  for (const evt of events) {
    await enqueueDossierEvent(evt);
  }
  if (!options || !options.immediate) return;
  const store = await chrome.storage.local.get("ETX_766_CONFIG");
  const syncUrl = store.ETX_766_CONFIG && store.ETX_766_CONFIG.backendSyncUrl;
  if (syncUrl) {
    const res = await flushEventQueue(syncUrl);
    if (res && !res.error && !res.skipped) {
      await chrome.storage.local.set({
        [STORAGE_LAST_SYNC_AT]: new Date().toISOString(),
      });
    }
  }
}

// Chống gán nhầm hồ sơ: trong khoảng này sau một thao tác tự ghi nhận của hồ sơ A, thao tác của
// hồ sơ B CHƯA TỪNG được thao tác mà mã lấy từ nguồn không chắc chắn thì không ghi.
const CROSS_DOSSIER_GUARD_MS = 10 * 1000;
const STORAGE_LAST_AUTO_ACTION = "ETX_766_LAST_AUTO_ACTION";

/**
 * Có nên bỏ thao tác này vì nghi gán nhầm hồ sơ không.
 * - Thao tác trên dòng có mã / trang chi tiết đúng mã / hồ sơ được tích chọn: luôn tin.
 * - Hồ sơ đã có thao tác thật trước đó: tin (đang xử lý tiếp).
 * - Còn lại (hồ sơ mới, mã đoán từ dòng vừa rê chuột / chữ trong hộp thoại): bỏ nếu vừa có thao tác
 *   của hồ sơ khác trong CROSS_DOSSIER_GUARD_MS.
 */
function isSuspectCrossDossier(eventData, dossierId, record, lastAuto, nowMs) {
  if (!eventData || eventData.source === "manual_officer") return false;
  const src = eventData.idSource || "";
  if (["row", "page", "checked", "modal_field"].includes(src)) return false;
  if (record && !record.followOnly && Number(record.currentStatus) >= 2) return false;
  if (!lastAuto || !lastAuto.dossierId || lastAuto.dossierId === dossierId) return false;
  return nowMs - (Number(lastAuto.at) || 0) <= CROSS_DOSSIER_GUARD_MS;
}

function pendingIdentity(data, code) {
  const source = getPendingIdentitySource(data[STORAGE_IDENTITY_CHECKS]?.[code]);
  return source ? { csdlChecked: true, csdlSource: source } : {};
}

async function handleConfirmIdentity(payload, sendResponse) {
  const id = String(payload?.dossierId || "").trim();
  const source = identitySource({ csdlChecked: true, csdlSource: payload?.csdlSource });
  if (!source || !/^(?:\d{3}\.\d{2}\.\d{2}\.)?[A-Z]\d{2}(?:\.[0-9A-Z]{2,4})?-\d{6}-\d{6,8}$/i.test(id)) {
    sendResponse({ success: false });
    return;
  }
  const data = await chrome.storage.local.get([STORAGE_DOSSIER_STATES, STORAGE_IDENTITY_CHECKS]);
  const record = data[STORAGE_DOSSIER_STATES]?.[id];
  if (!record) {
    // Không tự tạo hồ sơ hay lượt tiếp nhận khi cán bộ chỉ mới tra cứu.
    const checks = data[STORAGE_IDENTITY_CHECKS] || {};
    for (const key of Object.keys(checks)) {
      if (!getPendingIdentitySource(checks[key])) delete checks[key];
    }
    const previous = checks[id]?.source;
    if (preferredIdentitySource(previous, source) !== previous) {
      checks[id] = { at: Date.now(), source };
    }
    await chrome.storage.local.set({ [STORAGE_IDENTITY_CHECKS]: checks });
  } else if (mergeIdentity(record, { csdlChecked: true, csdlSource: source })) {
    if (!record.followOnly && record.currentStatus >= 2) {
      // Kết quả đến sau thao tác tiếp nhận, không ghi thêm một bước chuyển trạng thái.
      record.csdlEvent = {
        type: "identity_lookup", eventId: generateEventId(), dossierCode: id,
        timestamp: new Date().toISOString(), csdlChecked: true, csdlSource: source,
      };
      await enqueueDossierEvent(record.csdlEvent);
    }
    await chrome.storage.local.set({ [STORAGE_DOSSIER_STATES]: data[STORAGE_DOSSIER_STATES] });
  }
  sendResponse({ success: true });
}

async function handleLogEvent(eventData, sendResponse) {
  const data = await chrome.storage.local.get([
    STORAGE_STATS,
    STORAGE_DOSSIER_STATES,
    STORAGE_OFFICER_INFO,
    STORAGE_LAST_AUTO_ACTION,
    STORAGE_IDENTITY_CHECKS,
  ]);
  const stats = data[STORAGE_STATS] || getInitialStats();
  const dossierStates = data[STORAGE_DOSSIER_STATES] || {};
  const officerInfo = data[STORAGE_OFFICER_INFO] || {};
  const statusCode = resolveStatusCodeFromEvent(eventData);
  const source = eventData.source || "auto_click";
  let effectiveDossierId = (eventData.dossierId || "").trim();
  if (!isValidStoredDossierId(effectiveDossierId)) {
    effectiveDossierId = "";
  }
  // Không còn tự gán cho "hồ sơ vừa cập nhật trong 90 giây": không có mã hồ sơ thật thì bỏ qua.
  const skip = (reason) => sendResponse({
    success: true,
    applied: false,
    reason,
    stats,
    scoreResult: computeScoreBreakdown(recalculateStatsFromDossiers(dossierStates, stats)),
  });
  if (!effectiveDossierId && statusCode > 0) {
    skip("Bỏ qua vì không tìm thấy mã hồ sơ thật");
    return;
  }
  const nowMs = Date.now();
  if (statusCode > 0 && isSuspectCrossDossier(
    eventData, effectiveDossierId, dossierStates[effectiveDossierId],
    data[STORAGE_LAST_AUTO_ACTION], nowMs
  )) {
    skip(`Bỏ qua: nghi gán nhầm sang hồ sơ ${effectiveDossierId} (vừa thao tác hồ sơ khác)`);
    return;
  }
  let stateRes = { applied: true, isUpgradeOnly: false, record: null, events: [] };

  if (effectiveDossierId && statusCode > 0) {
    stateRes = recordStatusOnDossier(dossierStates, {
      ...eventData,
      ...pendingIdentity(data, effectiveDossierId),
      dossierId: effectiveDossierId,
      officerId: officerInfo.name || eventData.officerName || "can-bo-mot-cua",
      unitId: officerInfo.ward || "UBND phường Ngũ Hành Sơn",
      statusCode,
      source,
    });
  }
  if (stateRes.applied && !stateRes.isUpgradeOnly) {
    applyStatsForEvent(stats, eventData, statusCode, stateRes.record);
    appendRecentDossier(
      stats,
      { ...eventData, dossierId: effectiveDossierId, source },
      statusCode
    );
  }
  const syncedStats = recalculateStatsFromDossiers(dossierStates, stats);
  const scoreResult = computeScoreBreakdown(syncedStats);
  const enrichedEvents = (stateRes.events || []).map((evt) => ({
    ...evt,
    scoreSnapshot: scoreResult,
  }));
  const toSave = {
    [STORAGE_STATS]: syncedStats,
    [STORAGE_DOSSIER_STATES]: dossierStates,
  };
  if (stateRes.applied && effectiveDossierId && source !== "manual_officer") {
    toSave[STORAGE_LAST_AUTO_ACTION] = { dossierId: effectiveDossierId, at: nowMs };
  }
  await chrome.storage.local.set(toSave);
  await enqueueCreatedEvents(enrichedEvents);
  sendResponse({
    success: true,
    applied: stateRes.applied,
    inferredCode9: !!stateRes.inferredCode9,
    reason: stateRes.reason || "",
    stats: syncedStats,
    scoreResult,
  });
}

async function handleManualUpdateStatus(payload, sendResponse) {
  const id = (payload && payload.dossierId || "").trim();
  const statusCode = Number(payload && payload.statusCode);
  const note = (payload && payload.note || "").trim();
  if (!id || !Number.isInteger(statusCode) || statusCode < 1 || statusCode > 10) {
    sendResponse({
      success: false,
      message: "Vui lòng nhập Mã hồ sơ và chọn Mã trạng thái hợp lệ (1–10).",
    });
    return;
  }
  const data = await chrome.storage.local.get([
    STORAGE_STATS,
    STORAGE_DOSSIER_STATES,
    STORAGE_OFFICER_INFO,
    STORAGE_IDENTITY_CHECKS,
  ]);
  const stats = data[STORAGE_STATS] || getInitialStats();
  const dossierStates = data[STORAGE_DOSSIER_STATES] || {};
  const officerInfo = data[STORAGE_OFFICER_INFO] || {};
  const res = recordStatusOnDossier(dossierStates, {
    dossierId: id,
    ...pendingIdentity(data, id),
    statusCode,
    officerId: officerInfo.name || "can-bo-mot-cua",
    unitId: officerInfo.ward || "UBND phường Ngũ Hành Sơn",
    actionLabel: `Cán bộ cập nhật Mã ${statusCode}`,
    source: "manual_officer",
    note: note || "Cán bộ điều chỉnh mã trạng thái",
    forceOverride: true,
  });
  if (!res.applied) {
    sendResponse({ success: false, message: res.reason });
    return;
  }
  const eventType =
    statusCode === 2
      ? "RECEIVE_SUCCESS"
      : statusCode === 6
        ? "PAYMENT_SUCCESS"
        : statusCode >= 9
          ? "COMPLETE_SUCCESS"
          : `STATUS_${statusCode}`;
  if (!res.isUpgradeOnly && (statusCode === 2 || statusCode === 6 || statusCode >= 9)) {
    applyStatsForEvent(
      stats,
      { type: eventType, isOnTime: true, isDigitized: statusCode >= 2 },
      statusCode,
      res.record
    );
    appendRecentDossier(
      stats,
      { dossierId: id, type: eventType, source: "manual_officer", note },
      statusCode
    );
  }
  const syncedStats = recalculateStatsFromDossiers(dossierStates, stats);
  await chrome.storage.local.set({
    [STORAGE_STATS]: syncedStats,
    [STORAGE_DOSSIER_STATES]: dossierStates,
  });
  await enqueueCreatedEvents(res.events, { immediate: true });
  const scoreResult = computeScoreBreakdown(syncedStats);
  const extra = res.inferredCode9 ? " (đã tự bù mốc Mã 9)" : "";
  sendResponse({
    success: true,
    message: `Đã cập nhật ${id} ➔ Mã ${statusCode}${extra}.`,
    stats: syncedStats,
    scoreResult,
    dossierStates,
  });
}

async function handleBulkUpdateStatus(payload, sendResponse) {
  const rawIds = Array.isArray(payload && payload.dossierIds)
    ? payload.dossierIds
    : [];
  const ids = Array.from(
    new Set(rawIds.map((x) => String(x || "").trim()).filter(Boolean))
  );
  const statusCode = Number(payload && payload.statusCode);
  const note = (payload && payload.note || "").trim() ||
    "Cán bộ cập nhật trạng thái hàng loạt";
  if (ids.length === 0 || !Number.isInteger(statusCode) ||
      statusCode < 1 || statusCode > 10) {
    sendResponse({
      success: false,
      message: "Chưa chọn hồ sơ hoặc mã trạng thái không hợp lệ.",
    });
    return;
  }
  const data = await chrome.storage.local.get([
    STORAGE_STATS,
    STORAGE_DOSSIER_STATES,
    STORAGE_OFFICER_INFO,
    STORAGE_IDENTITY_CHECKS,
  ]);
  const stats = data[STORAGE_STATS] || getInitialStats();
  const dossierStates = data[STORAGE_DOSSIER_STATES] || {};
  const officerInfo = data[STORAGE_OFFICER_INFO] || {};
  const allEvents = [];
  let updatedCount = 0;

  for (const id of ids) {
    const res = recordStatusOnDossier(dossierStates, {
      dossierId: id,
      ...pendingIdentity(data, id),
      statusCode,
      officerId: officerInfo.name || "can-bo-mot-cua",
      unitId: officerInfo.ward || "UBND phường Ngũ Hành Sơn",
      actionLabel: `Cán bộ cập nhật hàng loạt Mã ${statusCode}`,
      source: "manual_officer",
      note,
      forceOverride: true,
    });
    if (res.applied) {
      updatedCount += 1;
      if (Array.isArray(res.events)) allEvents.push(...res.events);
    }
  }
  const syncedStats = recalculateStatsFromDossiers(dossierStates, stats);
  await chrome.storage.local.set({
    [STORAGE_STATS]: syncedStats,
    [STORAGE_DOSSIER_STATES]: dossierStates,
  });
  if (allEvents.length > 0) {
    await enqueueCreatedEvents(allEvents, { immediate: true });
  }
  const scoreResult = computeScoreBreakdown(syncedStats);
  sendResponse({
    success: true,
    updatedCount,
    message: `Đã cập nhật ${updatedCount} hồ sơ ➔ Mã ${statusCode}.`,
    stats: syncedStats,
    scoreResult,
  });
}

const GARBAGE_DOSSIER_ID_RE =
  /[|@<>]|^(auto-|select|appbtp|default|button|null|undefined)/i;

function isValidStoredDossierId(id) {
  const clean = String(id || "").trim();
  if (!clean || clean.length < 6) return false;
  return !GARBAGE_DOSSIER_ID_RE.test(clean);
}

async function handleGetDossierStates(sendResponse) {
  const data = await chrome.storage.local.get([
    STORAGE_DOSSIER_STATES,
    STORAGE_IDENTITY_CHECKS,
    STORAGE_EVENT_QUEUE,
    STORAGE_LAST_SYNC_AT,
    STORAGE_QUEUE_DROPPED,
    STORAGE_DEVICE_AUTH,
  ]);
  const raw = data[STORAGE_DOSSIER_STATES] || {};
  const queue = Array.isArray(data[STORAGE_EVENT_QUEUE])
    ? data[STORAGE_EVENT_QUEUE]
    : [];
  const valid = {};
  let removedAny = false;
  for (const [id, rec] of Object.entries(raw)) {
    if (isValidStoredDossierId(id)) {
      valid[id] = rec;
    } else {
      removedAny = true;
    }
  }
  const pruned = pruneOldDossierStates(valid, queue, Date.now());
  const cleaned = pruned.states;
  const checks = data[STORAGE_IDENTITY_CHECKS] || {};
  const expired = Object.keys(checks).filter((id) =>
    !getPendingIdentitySource(checks[id]) || identitySource(cleaned[id]));
  if (expired.length) {
    expired.forEach((id) => delete checks[id]);
    await chrome.storage.local.set({ [STORAGE_IDENTITY_CHECKS]: checks });
  }
  if (removedAny || pruned.removed > 0) {
    await chrome.storage.local.set({ [STORAGE_DOSSIER_STATES]: cleaned });
  }
  const { dossiers, slaAlerts } = evaluateAllDossierSla(cleaned);
  const auth = data[STORAGE_DEVICE_AUTH] || {};
  sendResponse({
    success: true,
    dossierStates: dossiers,
    // Cảnh báo "Cần xử lý gấp" chỉ cho hồ sơ đã thao tác thật (không tính hồ sơ chỉ theo dõi)
    slaAlerts: slaAlerts.filter((a) => {
      const rec = cleaned[a.dossierCode];
      return rec && !rec.followOnly && Number(rec.currentStatus) >= 2;
    }),
    queueCount: queue.length,
    queueWarn: queue.length >= QUEUE_WARN_SIZE,
    queueDropped: Number(data[STORAGE_QUEUE_DROPPED]) || 0,
    deviceLinked: Boolean(auth.deviceKey && !auth.revoked),
    lastSyncAt: data[STORAGE_LAST_SYNC_AT] || "",
  });
}

async function handleExportDailyOfficerData(dateKey, sendResponse) {
  try {
    const data = await chrome.storage.local.get([
      STORAGE_DOSSIER_STATES,
      STORAGE_EVENT_QUEUE,
      STORAGE_OFFICER_INFO,
      STORAGE_DEVICE_AUTH,
      STORAGE_STATS,
    ]);
    const officerInfo = data[STORAGE_OFFICER_INFO] || {};
    const auth = data[STORAGE_DEVICE_AUTH] || {};
    const authOfficer = auth.officer || {};
    const stats = data[STORAGE_STATS] || getInitialStats();
    // Điểm trên máy là điểm "hôm nay": chỉ ghi kèm khi xuất đúng ngày hôm nay,
    // xuất ngày cũ thì để trống (máy chủ tự tính lại từ events).
    const todayVn = toVnDateKey(Date.now());
    const isToday = !dateKey || dateKey === todayVn;
    const score = isToday
      ? computeScoreBreakdown(stats)
      : { total: null, tier: "", breakdown: null };
    // Không đưa deviceKey vào file xuất (khóa bí mật của thiết bị)
    const payload = buildDailyOfficerExport(
      data[STORAGE_DOSSIER_STATES] || {},
      data[STORAGE_EVENT_QUEUE] || [],
      dateKey,
      {
        officerName: authOfficer.name || officerInfo.name || "",
        officerId: authOfficer.id || "",
        unitId: auth.unitId || "",
        unitName: auth.unitName || officerInfo.ward || "",
        score766: score.total,
        scoreTier: score.tier,
        scoreBreakdown: score.breakdown,
      }
    );
    sendResponse({ success: true, payload });
  } catch (err) {
    sendResponse({ success: false, error: err.message });
  }
}

async function handleActivateDevice(payload, sendResponse) {
  try {
    const res = await activateDeviceOnBackend(
      payload && payload.baseUrl,
      payload && payload.code
    );
    sendResponse(res);
  } catch (err) {
    sendResponse({ success: false, error: err.message });
  }
}

async function handleGetDeviceAuth(sendResponse) {
  const store = await chrome.storage.local.get(STORAGE_DEVICE_AUTH);
  sendResponse({ success: true, auth: store[STORAGE_DEVICE_AUTH] || null });
}
async function handleFlushEventQueue(syncUrl, sendResponse) {
  const store = await chrome.storage.local.get("ETX_766_CONFIG");
  const cfg = store.ETX_766_CONFIG || {};
  const targetUrl = syncUrl || cfg.backendSyncUrl || "";
  if (syncUrl) {
    cfg.backendSyncUrl = syncUrl;
    await chrome.storage.local.set({ ETX_766_CONFIG: cfg });
  }
  const result = await flushEventQueue(targetUrl);
  const pullRes = typeof pullOfficerOverviewFromBackend === "function"
    ? await pullOfficerOverviewFromBackend(targetUrl)
    : { pulled: false };
  const ok = !result.error && !pullRes.error;
  if (ok && !result.skipped) {
    await chrome.storage.local.set({
      [STORAGE_LAST_SYNC_AT]: new Date().toISOString(),
    });
  }
  sendResponse({
    success: ok,
    ...result,
    pulled: !!pullRes.pulled,
    pulledCount: pullRes.dossierCount || 0,
  });
}

async function handleSyncFromBackend(syncUrl, sendResponse) {
  const flushRes = await flushEventQueue(syncUrl);
  const pullRes = typeof pullOfficerOverviewFromBackend === "function"
    ? await pullOfficerOverviewFromBackend(syncUrl)
    : { pulled: false };
  if (typeof refreshOnlySelectedWorkflows === "function") {
    await refreshOnlySelectedWorkflows(syncUrl);
  }
  sendResponse({
    success: !flushRes.error && !pullRes.error,
    ...flushRes,
    pulled: !!pullRes.pulled,
    pulledCount: pullRes.dossierCount || 0,
    pullError: pullRes.error || "",
  });
}

async function handleFlagSyncSuspect(payload, sendResponse) {
  const id = String((payload && payload.dossierId) || "").trim();
  const reason = String(
    (payload && payload.reason) ||
      "Cán bộ đã xử lý xong nhưng nghi treo đồng bộ DVCQG"
  ).trim();
  if (!id) {
    sendResponse({ success: false, error: "missing_dossier_id" });
    return;
  }
  const store = await chrome.storage.local.get([
    STORAGE_DOSSIER_STATES,
    STORAGE_OFFICER_INFO,
  ]);
  const states = store[STORAGE_DOSSIER_STATES] || {};
  const officerInfo = store[STORAGE_OFFICER_INFO] || {};
  const rec = states[id];
  if (rec) {
    rec.syncStatus = "suspected_unsynced";
    rec.syncSuspectReason = reason;
    rec.updatedAt = new Date().toISOString();
    states[id] = rec;
    await chrome.storage.local.set({ [STORAGE_DOSSIER_STATES]: states });
  }
  const evt = createDossierEvent({
    dossierCode: id,
    procedureCode: (rec && rec.procedureCode) || "",
    softwareId: (rec && rec.softwareId) || "btp-hotich",
    officerId: officerInfo.name || "can-bo-mot-cua",
    fromStatus: (rec && rec.currentStatus) || 9,
    toStatus: (rec && rec.currentStatus) || 10,
    actionLabel: "Đánh dấu nghi treo đồng bộ DVCQG",
    source: "manual_officer",
    hasFee: rec ? rec.hasFee !== false : true,
    paymentStatus: (rec && rec.paymentStatus) || "unpaid",
    digitizedCount: (rec && rec.digitizedCount) || 0,
    hasSignedResult: Boolean(rec && rec.hasSignedResult),
    savedToRepo: Boolean(rec && rec.savedToRepo),
    syncStatus: "suspected_unsynced",
    syncSuspectReason: reason,
  });
  await enqueueCreatedEvents([evt], { immediate: true });
  sendResponse({ success: true, dossierId: id });
}

async function handleClaimOpenedDossier(payload, sendResponse) {
  const id = String((payload && payload.dossierId) || "").trim();
  if (!isValidStoredDossierId(id)) {
    sendResponse({ success: false });
    return;
  }
  const store = await chrome.storage.local.get([
    STORAGE_DOSSIER_STATES,
    STORAGE_OFFICER_INFO,
    STORAGE_IDENTITY_CHECKS,
  ]);
  const states = store[STORAGE_DOSSIER_STATES] || {};
  const officerInfo = store[STORAGE_OFFICER_INFO] || {};
  const nowIso = new Date().toISOString();
  const existing = states[id];

  if (!existing) {
    // Mở xem / bôi đen mã hồ sơ CHƯA phải là tiếp nhận: chỉ thêm vào danh sách theo dõi ở Mã 1,
    // không tính điểm, không gửi sự kiện. Hồ sơ lên Mã 2 khi cán bộ bấm Tiếp nhận thật
    // (trước đây tạo luôn Mã 2 -> lần Tiếp nhận thật bị ghi thành "2→2" và hồ sơ chỉ mở xem cũng tính).
    states[id] = {
      dossierId: id,
      ...pendingIdentity(store, id),
      followOnly: true,
      procedureCode: payload.procedureCode || "",
      softwareId: payload.softwareId || "btp-hotich",
      workingDayLimit: Number(payload.workingDayLimit) || 1,
      currentStatus: 1,
      currentAssignee: payload.assignee || officerInfo.name || "",
      statusEnteredAt: nowIso,
      dueDate: payload.dueDate || null,
      hasFee: payload.hasFee !== false,
      feeAmount: Number(payload.feeAmount) || 0,
      paymentStatus:
        payload.hasFee === false
          ? "not_applicable"
          : (payload.paymentStatus || "unpaid"),
      digitizedCount: Number(payload.digitizedCount) || 0,
      hasSignedResult: Boolean(payload.hasSignedResult),
      savedToRepo: Boolean(payload.savedToRepo),
      supplementCount: 0,
      locked: false,
      completedCounted: false,
      transitions: {},
      timeline: [
        {
          eventId: `open_${Date.now()}`,
          fromStatus: 1,
          toStatus: 1,
          actionLabel: "Cán bộ thêm hồ sơ vào danh sách theo dõi",
          officerId: officerInfo.name || "can-bo-mot-cua",
          assignee: payload.assignee || "",
          source: "auto_list",
          note: "Chỉ theo dõi, chưa tính là tiếp nhận",
          timestamp: nowIso,
        },
      ],
      updatedAt: nowIso,
    };
  } else {
    syncDossierMetadata(existing, payload, existing.currentStatus, nowIso);
    if (payload.pageApproved && !existing.followOnly &&
        existing.currentStatus >= 2 && existing.currentStatus < 9) {
      const res = recordStatusOnDossier(states, {
        ...payload,
        dossierId: id,
        statusCode: 9,
        officerId: officerInfo.name || "can-bo-mot-cua",
        actionLabel: "Phát hiện Lãnh đạo đã duyệt khi mở chi tiết",
        source: "auto_list",
      });
      if (res.applied && res.events.length > 0) {
        await enqueueCreatedEvents(res.events, { immediate: true });
      }
    }
  }
  await chrome.storage.local.set({ [STORAGE_DOSSIER_STATES]: states });
  sendResponse({ success: true, dossierId: id });
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const write = (fn) => {
    updateDossiers(fn).catch((err) => sendResponse({ success: false, error: err.message }));
    return true;
  };
  if (message.action === "CONFIRM_IDENTITY") {
    return write(() => handleConfirmIdentity(message.data, sendResponse));
  }
  if (message.action === "GET_WORKFLOWS") {
    handleGetWorkflows(sendResponse);
    return true;
  }
  if (message.action === "SAVE_WORKFLOW") {
    handleSaveWorkflow(message.workflow, sendResponse);
    return true;
  }
  if (message.action === "DELETE_WORKFLOW") {
    handleDeleteWorkflow(message.code, sendResponse);
    return true;
  }
  if (message.action === "START_RECORDING") {
    handleStartRecording(message, sendResponse);
    return true;
  }
  if (message.action === "REGISTER_WARNING_DOSSIER") {
    handleRegisterWarningDossier(message.data, sendResponse);
    return true;
  }
  if (message.action === "STOP_RECORDING") {
    handleStopRecording(sendResponse);
    return true;
  }
  if (message.action === "SET_RECORDING_PAUSED") {
    chrome.storage.local.get(STORAGE_RECORDING_SESSION, async (data) => {
      const session = data[STORAGE_RECORDING_SESSION];
      if (session && session.isActive) {
        session.isPaused = !!message.isPaused;
        session.pauseUpdatedAt = message.pauseUpdatedAt || Date.now();
        session.updatedByFrame = message.updatedByFrame || "";
        await chrome.storage.local.set({ [STORAGE_RECORDING_SESSION]: session });
      }
      sendResponse({ success: true });
    });
    return true;
  }
  if (message.action === "GET_RECORDING_SESSION") {
    handleGetRecordingSession(sendResponse);
    return true;
  }
  if (message.action === "EXPORT_WORKFLOWS") {
    handleExportWorkflows(sendResponse);
    return true;
  }
  if (message.action === "IMPORT_WORKFLOWS") {
    handleImportWorkflows(message.jsonString, sendResponse);
    return true;
  }
  if (message.action === "RESET_DATA") {
    return write(() => handleResetData(sendResponse));
  }
  if (message.action === "GET_STATS") {
    handleGetStats(sendResponse);
    return true;
  }
  if (message.action === "LOG_EVENT") {
    return write(() => handleLogEvent(message.data, sendResponse));
  }
  if (message.action === "MANUAL_UPDATE_DOSSIER_STATUS") {
    return write(() => handleManualUpdateStatus(message.data, sendResponse));
  }
  if (message.action === "BULK_UPDATE_DOSSIER_STATUS") {
    return write(() => handleBulkUpdateStatus(message.data, sendResponse));
  }
  if (message.action === "GET_DOSSIER_STATES") {
    return write(() => handleGetDossierStates(sendResponse));
  }
  if (message.action === "EXPORT_DAILY_OFFICER_DATA") {
    handleExportDailyOfficerData(message.date, sendResponse);
    return true;
  }
  if (message.action === "FLUSH_EVENT_QUEUE") {
    handleFlushEventQueue(message.syncUrl, sendResponse);
    return true;
  }
  if (message.action === "SYNC_FROM_BACKEND") {
    handleSyncFromBackend(message.syncUrl, sendResponse);
    return true;
  }
  if (message.action === "FETCH_SERVER_WORKFLOW_CATALOG") {
    fetchAvailableWorkflowCatalog(message.baseUrl).then(sendResponse);
    return true;
  }
  if (message.action === "DOWNLOAD_SELECTED_WORKFLOWS") {
    downloadSelectedWorkflowsFromBackend(message.codes, message.baseUrl).then(
      async (res) => {
        if (res && res.success) {
          const data = await chrome.storage.local.get(STORAGE_WORKFLOWS);
          await syncButtonsFromWorkflows(data[STORAGE_WORKFLOWS] || {});
        }
        sendResponse(res);
      }
    );
    return true;
  }
  if (message.action === "FLAG_SYNC_SUSPECT") {
    return write(() => handleFlagSyncSuspect(message.data, sendResponse));
  }
  if (message.action === "CLAIM_OPENED_DOSSIER") {
    return write(() => handleClaimOpenedDossier(message.data, sendResponse));
  }
  if (message.action === "ACTIVATE_DEVICE") {
    handleActivateDevice(message.data, sendResponse);
    return true;
  }
  if (message.action === "GET_DEVICE_AUTH") {
    handleGetDeviceAuth(sendResponse);
    return true;
  }
  if (message.action === "GET_SIGNED_DASHBOARD_URL") {
    requestSignedViewDashboardUrl(message.syncUrl).then(sendResponse);
    return true;
  }
  if (message.action === "PUSH_BOCHISO_SNAPSHOT") {
    cacheOfficialFromBochisoPayload(message.data)
      .catch(() => {})
      .then(() => pushBochisoSnapshotToBackend(message.data))
      .then(sendResponse)
      .catch((err) => sendResponse({ success: false, error: err.message }));
    return true;
  }
});
