// Background service worker for dynamic 766 scoring, recording, export/import
try {
  importScripts("../utils/constants.js");
} catch (e) {
  // Constants might be loaded in browser environment
}

const STORAGE_WORKFLOWS = "ETX_766_WORKFLOWS";
const STORAGE_STATS = "ETX_766_DAILY_STATS";
const STORAGE_RECORDING_SESSION = "ETX_766_RECORDING_SESSION";
const STORAGE_SOFTWARE_BUTTONS = "ETX_766_SOFTWARE_BUTTONS";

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
  return {
    online: rec > 0 ? ((stats.onlineDossiers || 0) / rec) * 10.0 : 0,
    payment: rec > 0 ? ((stats.onlinePayments || 0) / rec) * 10.0 : 0,
    digitization: rec > 0 ? ((stats.digitizedReceived || 0) / rec) * 22.0 : 0,
    progress: comp > 0 ? ((stats.onTimeCompleted || 0) / comp) * 20.0 : 0,
    satisfaction: stats.satisfactionScore || 18.0,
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
    raw.progress + raw.satisfaction;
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
});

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

async function handleLogEvent(eventData, sendResponse) {
  const data = await chrome.storage.local.get(STORAGE_STATS);
  const stats = data[STORAGE_STATS] || getInitialStats();
  if (eventData.type === "RECEIVE_SUCCESS") {
    stats.totalReceived += 1;
    if (eventData.isDigitized) stats.digitizedReceived += 1;
    if (eventData.isOnline) stats.onlineDossiers += 1;
  } else if (eventData.type === "PAYMENT_SUCCESS") {
    stats.onlinePayments += 1;
  } else if (eventData.type === "COMPLETE_SUCCESS") {
    stats.totalCompleted += 1;
    if (eventData.isOnTime) stats.onTimeCompleted += 1;
  }
  if (!stats.recentDossiers) stats.recentDossiers = [];
  if (eventData.dossierId) {
    stats.recentDossiers.unshift({
      id: eventData.dossierId,
      type: eventData.type,
      time: new Date().toLocaleTimeString("vi-VN"),
    });
    if (stats.recentDossiers.length > 10) {
      stats.recentDossiers = stats.recentDossiers.slice(0, 10);
    }
  }
  await chrome.storage.local.set({ [STORAGE_STATS]: stats });
  const scoreResult = computeScoreBreakdown(stats);
  sendResponse({ success: true, stats, scoreResult });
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
});
