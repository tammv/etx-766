// Background service worker for 766 scoring, recording, export/import

const STORAGE_WORKFLOWS = "ETX_766_WORKFLOWS";
const STORAGE_STATS = "ETX_766_DAILY_STATS";
const STORAGE_RECORDING = "ETX_766_RECORDING_STATE";

const SAMPLE_WORKFLOWS = {
  "1.013928": {
    procedureCode: "1.013928",
    procedureName: "Thủ tục ghi nhận thay đổi thông tin sử dụng mã số mã vạch",
    department: "Tiêu chuẩn Đo lường Chất lượng",
    guideUrl: "https://dvc.dongthap.gov.vn/huong-dan/1-013928.pdf",
    targetDays: 5,
    requiredDocuments: [
      "Đơn đề nghị thay đổi thông tin",
      "Bản sao giấy chứng nhận đã cấp",
      "Giấy tờ chứng minh nội dung thay đổi",
    ],
    steps: [
      {
        order: 1,
        statusCode: 2,
        actionName: "Tiếp nhận hồ sơ",
        requiresScan: true,
        requiresCitizenCheck: true,
      },
      {
        order: 2,
        statusCode: 9,
        actionName: "Xử lý xong",
        requiresSignedResult: true,
      },
      {
        order: 3,
        statusCode: 10,
        actionName: "Trả kết quả",
        requiresSignedResult: true,
      },
    ],
  },
  "1.008089": {
    procedureCode: "1.008089",
    procedureName: "Cấp Giấy chứng nhận quyền sử dụng mã số, mã vạch",
    department: "Ủy ban Tiêu chuẩn Đo lường Chất lượng Quốc gia",
    guideUrl: "https://motcua.mst.gov.vn/huong-dan/1-008089.html",
    targetDays: 13,
    requiredDocuments: [
      "Bản đăng ký sử dụng mã số, mã vạch (Mẫu số 12)",
      "Bản sao Giấy chứng nhận đăng ký doanh nghiệp",
    ],
    steps: [
      {
        order: 1,
        statusCode: 2,
        actionName: "Tiếp nhận hồ sơ",
        requiresScan: true,
      },
      {
        order: 2,
        statusCode: 6,
        actionName: "Yêu cầu nghĩa vụ tài chính",
        onlinePaymentOnly: true,
      },
      {
        order: 3,
        statusCode: 10,
        actionName: "Trả kết quả",
        requiresSignedResult: true,
      },
    ],
  },
};

function getInitialStats() {
  const todayStr = new Date().toISOString().split("T")[0];
  return {
    date: todayStr,
    totalReceived: 24,
    digitizedReceived: 22,
    onlineDossiers: 20,
    onlinePayments: 18,
    onTimeCompleted: 19,
    totalCompleted: 20,
    satisfactionScore: 18.0,
    warningDossiers: [
      {
        dossierId: "H20.7-251204-0001",
        procedureCode: "1.013928",
        message: "Hồ sơ nộp sau 15h00 - Cần tính D0 ngày hôm sau",
        level: "warning",
      },
      {
        dossierId: "G06.20-251022-0145",
        procedureCode: "1.008089",
        message: "Cận hạn trong ngày hôm nay - Cần chuyển Mã 9 trước 16h30",
        level: "danger",
      },
    ],
  };
}

function computeScoreBreakdown(stats) {
  const rec = stats.totalReceived || 1;
  const comp = stats.totalCompleted || 1;

  const onlineScore = ((stats.onlineDossiers || 0) / rec) * 10.0;
  const paymentScore = ((stats.onlinePayments || 0) / rec) * 10.0;
  const digScore = ((stats.digitizedReceived || 0) / rec) * 22.0;
  const progScore = ((stats.onTimeCompleted || 0) / comp) * 20.0;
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
    await chrome.storage.local.set({ [STORAGE_WORKFLOWS]: SAMPLE_WORKFLOWS });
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
  await chrome.storage.local.set({ [STORAGE_WORKFLOWS]: current });
  sendResponse({ success: true });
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
    const workflowsToImport = parsed.workflows || parsed;
    const data = await chrome.storage.local.get(STORAGE_WORKFLOWS);
    const merged = { ...(data[STORAGE_WORKFLOWS] || {}), ...workflowsToImport };
    await chrome.storage.local.set({ [STORAGE_WORKFLOWS]: merged });
    const count = Object.keys(workflowsToImport).length;
    sendResponse({ success: true, importedCount: count });
  } catch (err) {
    sendResponse({ success: false, error: err.message });
  }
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
  if (message.action === "EXPORT_WORKFLOWS") {
    handleExportWorkflows(sendResponse);
    return true;
  }
  if (message.action === "IMPORT_WORKFLOWS") {
    handleImportWorkflows(message.jsonString, sendResponse);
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
