// Background service worker for dynamic 766 scoring, recording, export/import

const STORAGE_WORKFLOWS = "ETX_766_WORKFLOWS";
const STORAGE_STATS = "ETX_766_DAILY_STATS";
const STORAGE_RECORDING_SESSION = "ETX_766_RECORDING_SESSION";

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
  };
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
        online: 0.0,
        payment: 0.0,
        digitization: 0.0,
        progress: 0.0,
        satisfaction: 0.0,
      },
    };
  }

  const onlineScore = rec > 0 ? ((stats.onlineDossiers || 0) / rec) * 10.0 : 0;
  const paymentScore = rec > 0 ? ((stats.onlinePayments || 0) / rec) * 10.0 : 0;
  const digScore = rec > 0 ? ((stats.digitizedReceived || 0) / rec) * 22.0 : 0;
  const progScore = comp > 0 ? ((stats.onTimeCompleted || 0) / comp) * 20.0 : 0;
  const satScore = stats.satisfactionScore || 18.0;

  const total = onlineScore + paymentScore + digScore + progScore + satScore;
  const roundedTotal = Math.round(total * 100) / 100;

  let tier = "Yếu (<50)";
  if (roundedTotal >= 80) tier = "Xuất sắc (>=80)";
  else if (roundedTotal >= 70) tier = "Khá (70-<80)";
  else if (roundedTotal >= 50) tier = "Trung bình (50-<70)";

  return {
    total: roundedTotal,
    maxScore: 86.0,
    tier,
    breakdown: {
      online: Math.round(onlineScore * 100) / 100,
      payment: Math.round(paymentScore * 100) / 100,
      digitization: Math.round(digScore * 100) / 100,
      progress: Math.round(progScore * 100) / 100,
      satisfaction: Math.round(satScore * 100) / 100,
    },
  };
}

chrome.runtime.onInstalled.addListener(async () => {
  const data = await chrome.storage.local.get([
    STORAGE_WORKFLOWS,
    STORAGE_STATS,
  ]);
  if (!data[STORAGE_WORKFLOWS]) {
    await chrome.storage.local.set({ [STORAGE_WORKFLOWS]: {} });
  }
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
  const jsonString = JSON.stringify(workflow, null, 2);
  sendResponse({ success: true, jsonString });
}

async function handleStartRecording(code, name, sendResponse) {
  const session = {
    isActive: true,
    procedureCode: code || "TTHC_MOI",
    procedureName: name || "Thủ tục hành chính mới",
    steps: [],
    startedAt: Date.now(),
  };
  await chrome.storage.local.set({ [STORAGE_RECORDING_SESSION]: session });
  sendResponse({ success: true, session });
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
  const payload = {
    version: "1.0.0",
    exportedAt: new Date().toISOString(),
    workflows: data[STORAGE_WORKFLOWS] || {},
  };
  sendResponse({ success: true, jsonString: JSON.stringify(payload, null, 2) });
}

async function handleImportWorkflows(jsonString, sendResponse) {
  try {
    const parsed = JSON.parse(jsonString);
    const workflowsToImport = parsed.workflows || (parsed.procedureCode ? { [parsed.procedureCode]: parsed } : parsed);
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
    [STORAGE_STATS]: getInitialStats(),
    [STORAGE_RECORDING_SESSION]: { isActive: false },
  });
  sendResponse({ success: true });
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
  await chrome.storage.local.set({ [STORAGE_STATS]: stats });
  const scoreResult = computeScoreBreakdown(stats);
  sendResponse({ success: true, stats, scoreResult });
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === "GET_WORKFLOWS") {
    handleGetWorkflows(sendResponse);
    return true;
  }
  if (message.action === "SAVE_WORKFLOW") {
    handleSaveWorkflow(message.workflow, sendResponse);
    return true;
  }
  if (message.action === "START_RECORDING") {
    handleStartRecording(message.code, message.name, sendResponse);
    return true;
  }
  if (message.action === "STOP_RECORDING") {
    handleStopRecording(sendResponse);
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
