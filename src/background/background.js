// Background service worker for dynamic 766 scoring, recording, export/import
try {
  importScripts("../utils/constants.js", "dossierEngine.js");
} catch (e) {
  // Constants might be loaded in browser environment
}

const STORAGE_WORKFLOWS = "ETX_766_WORKFLOWS";
const STORAGE_STATS = "ETX_766_DAILY_STATS";
const STORAGE_RECORDING_SESSION = "ETX_766_RECORDING_SESSION";
const STORAGE_SOFTWARE_BUTTONS = "ETX_766_SOFTWARE_BUTTONS";
const STORAGE_DOSSIER_STATES = "ETX_766_DOSSIER_STATES";

const SOURCE_PRIORITY = {
  auto_click: 4,
  auto_list: 3,
  auto_inferred: 2,
  manual_officer: 1,
};
const TERMINAL_STATUS_CODES = new Set([3, 7, 8, 10]);

function mergeButtonPool(existing, incoming) {
  const byKey = new Map();
  (existing || []).forEach((s) => {
    if (!s) return;
    const key = `${s.statusCode || 2}::${(s.targetText || s.actionName || "").toLowerCase().trim()}`;
    byKey.set(key, { ...s });
  });
  (incoming || []).forEach((s) => {
    if (!s) return;
    const key = `${s.statusCode || 2}::${(s.targetText || s.actionName || "").toLowerCase().trim()}`;
    byKey.set(key, { ...s });
  });
  return Array.from(byKey.values()).map((s, idx) => ({ ...s, order: idx + 1 }));
}

async function syncButtonsFromWorkflows(workflowsMap) {
  const store = await chrome.storage.local.get(STORAGE_SOFTWARE_BUTTONS);
  const pools = store[STORAGE_SOFTWARE_BUTTONS] || {};
  Object.values(workflowsMap || {}).forEach((wf) => {
    if (!wf || !Array.isArray(wf.steps) || wf.steps.length === 0) return;
    const swId = (wf.softwareId || "danang-motcua").trim();
    pools[swId] = mergeButtonPool(pools[swId], wf.steps);
  });
  await chrome.storage.local.set({ [STORAGE_SOFTWARE_BUTTONS]: pools });
  return pools;
}

function getInitialStats() {
  const todayStr = new Date().toISOString().split("T")[0];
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
  return {
    online: rec > 0
      ? Math.min(10.0, ((stats.onlineDossiers || 0) / rec) * 10.0) : 0,
    payment,
    digitization: rec > 0
      ? Math.min(22.0, ((stats.digitizedReceived || 0) / rec) * 22.0) : 0,
    progress: comp > 0
      ? Math.min(20.0, ((stats.onTimeCompleted || 0) / comp) * 20.0) : 0,
    satisfaction: Math.min(18.0, stats.satisfactionScore || 18.0),
    transparency: rec > 0 || comp > 0 ? 6.0 : 0,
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

chrome.runtime.onInstalled.addListener(async () => {
  const data = await chrome.storage.local.get([
    STORAGE_WORKFLOWS,
    STORAGE_STATS,
  ]);
  const existing = data[STORAGE_WORKFLOWS] || {};
  const defaults = typeof DEFAULT_WORKFLOWS !== "undefined"
    ? DEFAULT_WORKFLOWS
    : {};
  const merged = { ...defaults, ...existing };
  await chrome.storage.local.set({ [STORAGE_WORKFLOWS]: merged });
  await syncButtonsFromWorkflows(merged);
  if (!data[STORAGE_STATS]) {
    await chrome.storage.local.set({ [STORAGE_STATS]: getInitialStats() });
  }
  if (chrome.alarms) {
    chrome.alarms.create("ETX_766_SYNC_QUEUE", { periodInMinutes: 2 });
  }
});

if (typeof chrome !== "undefined" && chrome.alarms && chrome.alarms.onAlarm) {
  chrome.alarms.onAlarm.addListener(async (alarm) => {
    if (alarm.name !== "ETX_766_SYNC_QUEUE") return;
    const store = await chrome.storage.local.get("ETX_766_CONFIG");
    const url = store.ETX_766_CONFIG && store.ETX_766_CONFIG.backendSyncUrl;
    if (url && typeof flushEventQueue === "function") {
      await flushEventQueue(url);
    }
    if (typeof pullOfficerOverviewFromBackend === "function") {
      await pullOfficerOverviewFromBackend();
    }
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
  await syncButtonsFromWorkflows({ [workflow.procedureCode]: workflow });
  const jsonString = JSON.stringify(workflow, null, 2);
  sendResponse({ success: true, jsonString });
}

async function handleGetSoftwareButtons(sendResponse) {
  const data = await chrome.storage.local.get([
    STORAGE_SOFTWARE_BUTTONS,
    STORAGE_WORKFLOWS,
  ]);
  let pools = data[STORAGE_SOFTWARE_BUTTONS] || {};
  const workflows = data[STORAGE_WORKFLOWS] || {};
  if (Object.keys(pools).length === 0 && Object.keys(workflows).length > 0) {
    pools = await syncButtonsFromWorkflows(workflows);
  }
  sendResponse({ success: true, pools });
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
    await syncButtonsFromWorkflows(workflowsToImport);
    const count = Object.keys(workflowsToImport).length;
    sendResponse({ success: true, importedCount: count });
  } catch (err) {
    sendResponse({ success: false, error: err.message });
  }
}

async function handleResetData(sendResponse) {
  await chrome.storage.local.set({
    [STORAGE_WORKFLOWS]: {},
    [STORAGE_SOFTWARE_BUTTONS]: {},
    [STORAGE_DOSSIER_STATES]: {},
    [STORAGE_EVENT_QUEUE]: [],
    [STORAGE_STATS]: getInitialStats(),
    [STORAGE_RECORDING_SESSION]: { isActive: false },
  });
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

function getPdfStandardWorkflows() {
  return {
    BKHCN_ONLINE: {
      procedureCode: "BKHCN_ONLINE",
      procedureName: "Tiếp nhận hồ sơ trực tuyến (Theo QĐ Bộ KH&CN)",
      department: "Bộ phận Một cửa",
      targetDays: 13,
      serviceUrl: "https://motcua.mst.gov.vn",
      urlPattern: "https://motcua.mst.gov.vn",
      requiredDocuments: [
        "Đơn đăng ký sử dụng mã số mã vạch (Mẫu 12 NĐ 13/2022/NĐ-CP)",
        "Bản sao GCN ĐKKD / Quyết định thành lập",
        "Biên lai/chứng từ nộp lệ phí",
      ],
      steps: [
        {
          order: 1,
          actionName: "Menu [Hồ sơ chờ tiếp nhận] -> [Mới đăng ký]",
          statusCode: 1,
          targetText: "Hồ sơ chờ tiếp nhận",
          targetTag: "a",
          selector: "a:contains('Hồ sơ chờ tiếp nhận')",
        },
        {
          order: 2,
          actionName: "Nút ba chấm -> [Tiếp nhận hồ sơ]",
          statusCode: 2,
          targetText: "Tiếp nhận hồ sơ",
          targetTag: "button",
          selector: "button:contains('Tiếp nhận hồ sơ')",
          requiresScan: true,
        },
        {
          order: 3,
          actionName: "Nhấn nút [Kiểm tra danh tính số]",
          statusCode: 2,
          targetText: "Kiểm tra danh tính số",
          targetTag: "button",
          selector: "button:contains('Kiểm tra danh tính số')",
        },
        {
          order: 4,
          actionName: "Tab [Thành phần hồ sơ] -> [Chọn tệp tin] (Số hóa)",
          statusCode: 2,
          targetText: "Thành phần hồ sơ",
          targetTag: "div",
          selector: "[role='tab']:contains('Thành phần hồ sơ')",
          requiresScan: true,
        },
        {
          order: 5,
          actionName: "Tab [Lệ phí] -> Kiểm tra & Thu phí trực tuyến",
          statusCode: 6,
          targetText: "Lệ phí",
          targetTag: "div",
          selector: "[role='tab']:contains('Lệ phí')",
        },
        {
          order: 6,
          actionName: "Nhấn [Lưu] & [Đồng ý]",
          statusCode: 2,
          targetText: "Lưu",
          targetTag: "button",
          selector: "button:contains('Lưu')",
        },
        {
          order: 7,
          actionName: "Nhấn nút [Tiếp nhận]",
          statusCode: 2,
          targetText: "Tiếp nhận",
          targetTag: "button",
          selector: "button:contains('Tiếp nhận')",
          requiresScan: true,
        },
        {
          order: 8,
          actionName: "Nhấn [In phiếu] -> Ký số phiếu tiếp nhận/hẹn trả",
          statusCode: 2,
          targetText: "In phiếu",
          targetTag: "button",
          selector: "button:contains('In phiếu')",
        },
      ],
    },
    BKHCN_TRA_KQ: {
      procedureCode: "BKHCN_TRA_KQ",
      procedureName: "Xử lý, Số hóa kho dữ liệu & Trả kết quả",
      department: "Bộ phận Một cửa",
      targetDays: 1,
      requiredDocuments: [
        "File kết quả giải quyết TTHC điện tử có chữ ký số Lãnh đạo",
      ],
      steps: [
        {
          order: 1,
          actionName: "Menu [Hồ sơ chờ trả kết quả] (Mã 9)",
          statusCode: 9,
          targetText: "Hồ sơ chờ trả kết quả",
          targetTag: "a",
          selector: "a:contains('Hồ sơ chờ trả kết quả')",
        },
        {
          order: 2,
          actionName: "Kiểm tra file kết quả ký số Lãnh đạo",
          statusCode: 9,
          targetText: "Kết quả xử lý",
          targetTag: "div",
          selector: "div:contains('Kết quả xử lý')",
          requiresSignedResult: true,
        },
        {
          order: 3,
          actionName: "Nhấn [Lưu vào kho] dữ liệu điện tử công dân",
          statusCode: 10,
          targetText: "Lưu vào kho",
          targetTag: "button",
          selector: "button:contains('Lưu vào kho')",
        },
        {
          order: 4,
          actionName: "Nhấn [Kết thúc] -> [Đồng ý] để Trả kết quả",
          statusCode: 10,
          targetText: "Kết thúc",
          targetTag: "button",
          selector: "button:contains('Kết thúc')",
          requiresSignedResult: true,
        },
      ],
    },
    BKHCN_BO_SUNG: {
      procedureCode: "BKHCN_BO_SUNG",
      procedureName: "Yêu cầu bổ sung hồ sơ (Kiểm soát 1 lần duy nhất)",
      department: "Bộ phận Một cửa",
      targetDays: 1,
      requiredDocuments: ["Văn bản thông báo yêu cầu bổ sung giấy tờ"],
      steps: [
        {
          order: 1,
          actionName: "Nút ba chấm -> [Yêu cầu bổ sung]",
          statusCode: 5,
          targetText: "Yêu cầu bổ sung",
          targetTag: "button",
          selector: "button:contains('Yêu cầu bổ sung')",
          blockSecondSupplement: true,
        },
        {
          order: 2,
          actionName: "Nhập Lý do, Nội dung & Tải tệp thông báo -> [Đồng ý]",
          statusCode: 5,
          targetText: "Đồng ý",
          targetTag: "button",
          selector: "button:contains('Đồng ý')",
          blockSecondSupplement: true,
        },
      ],
    },
  };
}

async function handleLoadPdfWorkflows(sendResponse) {
  const stdWorkflows = getPdfStandardWorkflows();
  const data = await chrome.storage.local.get(STORAGE_WORKFLOWS);
  const merged = { ...(data[STORAGE_WORKFLOWS] || {}), ...stdWorkflows };
  await chrome.storage.local.set({ [STORAGE_WORKFLOWS]: merged });
  sendResponse({ success: true, count: Object.keys(stdWorkflows).length });
}

async function handleGetStats(sendResponse) {
  const data = await chrome.storage.local.get(STORAGE_STATS);
  const rawStats = data[STORAGE_STATS] || getInitialStats();
  const scoreResult = computeScoreBreakdown(rawStats);
  sendResponse({ success: true, stats: rawStats, scoreResult });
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

function canApplyTransition(record, statusCode, source) {
  if (record.locked && statusCode !== record.currentStatus) {
    return {
      allowed: false,
      reason: `Hồ sơ đã khóa ở trạng thái kết thúc (Mã ${record.currentStatus}).`,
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
  const check = canApplyTransition(record, statusCode, source);
  if (!check.allowed) {
    return { applied: false, ...check, record, events: [] };
  }
  const prevStatus = record.currentStatus;
  const createdEvents = [];
  let inferredCode9 = false;
  if (statusCode === 10 && !record.transitions[9]) {
    const t9 = payload.inferredApprovalTime || nowIso;
    record.transitions[9] = {
      source: "auto_inferred",
      timestamp: t9,
      note: "Tự động bù mốc Mã 9 khi trả kết quả",
    };
    const evt9 = createDossierEvent({
      ...payload,
      dossierCode: id,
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
  syncDossierMetadata(record, payload, statusCode, nowIso);
  record.currentStatus = statusCode;
  if (TERMINAL_STATUS_CODES.has(statusCode)) {
    record.locked = true;
  }
  const mainEvt = createDossierEvent({
    ...payload,
    dossierCode: id,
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
    if (eventData.isDigitized || (eventData.digitizedCount || 0) > 0) {
      stats.digitizedReceived += 1;
    }
    if (eventData.isOnline) stats.onlineDossiers += 1;
    if (
      !isFeeFree &&
      (eventData.paymentStatus === "paid" ||
        eventData.paymentStatus === "qr_pending")
    ) {
      if (!dossierRecord || !dossierRecord.paymentCounted) {
        stats.onlinePayments += 1;
        if (dossierRecord) dossierRecord.paymentCounted = true;
      }
    }
  } else if (eventData.type === "PAYMENT_SUCCESS" || statusCode === 6) {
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

async function enqueueCreatedEvents(events) {
  if (!Array.isArray(events) || events.length === 0) return;
  for (const evt of events) {
    await enqueueDossierEvent(evt);
  }
  const store = await chrome.storage.local.get("ETX_766_CONFIG");
  const syncUrl = store.ETX_766_CONFIG && store.ETX_766_CONFIG.backendSyncUrl;
  if (syncUrl) {
    await flushEventQueue(syncUrl);
  }
}

async function handleLogEvent(eventData, sendResponse) {
  const data = await chrome.storage.local.get([
    STORAGE_STATS,
    STORAGE_DOSSIER_STATES,
    STORAGE_OFFICER_INFO,
  ]);
  const stats = data[STORAGE_STATS] || getInitialStats();
  const dossierStates = data[STORAGE_DOSSIER_STATES] || {};
  const officerInfo = data[STORAGE_OFFICER_INFO] || {};
  const statusCode = resolveStatusCodeFromEvent(eventData);
  const source = eventData.source || "auto_click";
  let effectiveDossierId = (eventData.dossierId || "").trim();
  if (!effectiveDossierId && statusCode > 0) {
    const procTag = (eventData.procedureCode || "TTHC")
      .replace(/[^a-zA-Z0-9.]/g, "");
    effectiveDossierId = `AUTO-${procTag}-${Date.now().toString(36).slice(-5)}`;
  }
  let stateRes = { applied: true, isUpgradeOnly: false, record: null, events: [] };

  if (effectiveDossierId && statusCode > 0) {
    stateRes = recordStatusOnDossier(dossierStates, {
      ...eventData,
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
  const scoreResult = computeScoreBreakdown(stats);
  const enrichedEvents = (stateRes.events || []).map((evt) => ({
    ...evt,
    scoreSnapshot: scoreResult,
  }));
  await chrome.storage.local.set({
    [STORAGE_STATS]: stats,
    [STORAGE_DOSSIER_STATES]: dossierStates,
  });
  await enqueueCreatedEvents(enrichedEvents);
  sendResponse({
    success: true,
    applied: stateRes.applied,
    inferredCode9: !!stateRes.inferredCode9,
    reason: stateRes.reason || "",
    stats,
    scoreResult,
  });
}

async function handleManualUpdateStatus(payload, sendResponse) {
  const id = (payload && payload.dossierId || "").trim();
  const statusCode = Number(payload && payload.statusCode);
  const note = (payload && payload.note || "").trim();
  if (!id || (statusCode !== 9 && statusCode !== 10)) {
    sendResponse({
      success: false,
      message: "Vui lòng nhập Mã hồ sơ và chọn Mã 9 hoặc Mã 10.",
    });
    return;
  }
  const data = await chrome.storage.local.get([
    STORAGE_STATS,
    STORAGE_DOSSIER_STATES,
    STORAGE_OFFICER_INFO,
  ]);
  const stats = data[STORAGE_STATS] || getInitialStats();
  const dossierStates = data[STORAGE_DOSSIER_STATES] || {};
  const officerInfo = data[STORAGE_OFFICER_INFO] || {};
  const res = recordStatusOnDossier(dossierStates, {
    dossierId: id,
    statusCode,
    officerId: officerInfo.name || "can-bo-mot-cua",
    unitId: officerInfo.ward || "UBND phường Ngũ Hành Sơn",
    actionLabel: `Cập nhật thủ công Mã ${statusCode}`,
    source: "manual_officer",
    note: note || "Cán bộ cập nhật thủ công",
  });
  if (!res.applied) {
    sendResponse({ success: false, message: res.reason });
    return;
  }
  if (!res.isUpgradeOnly) {
    applyStatsForEvent(
      stats,
      { type: "COMPLETE_SUCCESS", isOnTime: true },
      statusCode,
      res.record
    );
    appendRecentDossier(
      stats,
      { dossierId: id, type: "COMPLETE_SUCCESS", source: "manual_officer", note },
      statusCode
    );
  }
  await chrome.storage.local.set({
    [STORAGE_STATS]: stats,
    [STORAGE_DOSSIER_STATES]: dossierStates,
  });
  await enqueueCreatedEvents(res.events);
  const scoreResult = computeScoreBreakdown(stats);
  const extra = res.inferredCode9 ? " (đã tự bù mốc Mã 9)" : "";
  sendResponse({
    success: true,
    message: `Đã cập nhật ${id} ➔ Mã ${statusCode}${extra}.`,
    stats,
    scoreResult,
    dossierStates,
  });
}

async function handleGetDossierStates(sendResponse) {
  const data = await chrome.storage.local.get([
    STORAGE_DOSSIER_STATES,
    STORAGE_EVENT_QUEUE,
  ]);
  const raw = data[STORAGE_DOSSIER_STATES] || {};
  const queue = Array.isArray(data[STORAGE_EVENT_QUEUE])
    ? data[STORAGE_EVENT_QUEUE]
    : [];
  const { dossiers, slaAlerts } = evaluateAllDossierSla(raw);
  sendResponse({
    success: true,
    dossierStates: dossiers,
    slaAlerts,
    queueCount: queue.length,
  });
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
  sendResponse({
    success: !result.error && !pullRes.error,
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
  sendResponse({
    success: !flushRes.error && !pullRes.error,
    ...flushRes,
    pulled: !!pullRes.pulled,
    pulledCount: pullRes.dossierCount || 0,
    pullError: pullRes.error || "",
  });
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === "GET_WORKFLOWS") {
    handleGetWorkflows(sendResponse);
    return true;
  }
  if (message.action === "GET_SOFTWARE_BUTTONS") {
    handleGetSoftwareButtons(sendResponse);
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
  if (message.action === "LOAD_PDF_WORKFLOWS") {
    handleLoadPdfWorkflows(sendResponse);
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
    handleResetData(sendResponse);
    return true;
  }
  if (message.action === "GET_STATS") {
    handleGetStats(sendResponse);
    return true;
  }
  if (message.action === "LOG_EVENT") {
    handleLogEvent(message.data, sendResponse);
    return true;
  }
  if (message.action === "MANUAL_UPDATE_DOSSIER_STATUS") {
    handleManualUpdateStatus(message.data, sendResponse);
    return true;
  }
  if (message.action === "GET_DOSSIER_STATES") {
    handleGetDossierStates(sendResponse);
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
  if (message.action === "ACTIVATE_DEVICE") {
    handleActivateDevice(message.data, sendResponse);
    return true;
  }
  if (message.action === "GET_DEVICE_AUTH") {
    handleGetDeviceAuth(sendResponse);
    return true;
  }
});
