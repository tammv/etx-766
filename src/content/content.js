// Main Content Script with URL restriction and smart row tracking

let currentWorkflows = {};
let isServicePageActive = false;
let tableObserver = null;

function isMatchingServicePage(workflows) {
  if (!workflows || Object.keys(workflows).length === 0) {
    return false;
  }
  const href = window.location.href;
  const path = window.location.pathname;
  const host = window.location.hostname;

  for (const wf of Object.values(workflows)) {
    if (!wf) continue;
    if (wf.serviceUrl &&
        (href === wf.serviceUrl || href.startsWith(wf.serviceUrl))) {
      return true;
    }
    if (wf.urlPattern && href.startsWith(wf.urlPattern)) {
      return true;
    }
    if (wf.servicePath && path === wf.servicePath) {
      return true;
    }
    if (wf.guideUrl &&
        (href.includes(wf.guideUrl) || wf.guideUrl.includes(host))) {
      return true;
    }
  }

  const isGov = /motcua|dvc|hccd|bkhcn|dichvucong/i.test(host);
  const isDossierRoute = /danh-sach|ho-so|tiep-nhan|tra-ket-qua/i.test(path);
  return isGov && isDossierRoute;
}

async function initializeData() {
  chrome.runtime.sendMessage({ action: "GET_WORKFLOWS" }, (response) => {
    if (response && response.workflows) {
      currentWorkflows = response.workflows;
      evaluateAndActivateService();
    }
  });

  if (chrome && chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes.ETX_766_WORKFLOWS) {
        currentWorkflows = changes.ETX_766_WORKFLOWS.newValue || {};
        evaluateAndActivateService();
      }
    });
  }

  setupGlobalActionInterception();
  setupSelectionLearningListener();
}

function evaluateAndActivateService() {
  const matches = isMatchingServicePage(currentWorkflows);
  if (matches && !isServicePageActive) {
    isServicePageActive = true;
    activateServiceMonitoring();
  } else if (!matches && isServicePageActive) {
    isServicePageActive = false;
    deactivateServiceMonitoring();
  }
}

function activateServiceMonitoring() {
  chrome.runtime.sendMessage({ action: "GET_STATS" }, (response) => {
    if (response && response.scoreResult && window.UIOverlay) {
      window.UIOverlay.showFloatingHud(response.scoreResult);
    }
  });
  observePageTables();
  scanAllTableRows();
}

function deactivateServiceMonitoring() {
  if (tableObserver) {
    tableObserver.disconnect();
    tableObserver = null;
  }
}

function isDossierDataRow(row) {
  if (row.closest("thead")) return false;
  const cells = row.querySelectorAll("td");
  if (cells.length < 3) return false;

  const text = row.innerText.toLowerCase();
  if (text.includes("no data") || text.includes("không có dữ liệu")) {
    return false;
  }
  if (cells.length === 1 && cells[0].colSpan > 1) {
    return false;
  }
  return true;
}

function processTableRow(row) {
  if (row.dataset.etxProcessed) return;
  if (!isDossierDataRow(row)) return;
  row.dataset.etxProcessed = "true";

  const dossierId = window.DossierExtractor
    ? window.DossierExtractor.extractDossierCodeFromRow(row, currentWorkflows)
    : "";
  if (dossierId) {
    row.dataset.etxDossierId = dossierId;
  }

  bindRowHoverAndClick(row);

  const rowText = row.innerText;
  const match = rowText.match(/1\.\d{5,6}/);
  const procedureCode = match ? match[0] : null;

  checkCutoffTimeInRow(row, rowText, dossierId);
  attachGuideButton(row, procedureCode);
}

function bindRowHoverAndClick(row) {
  if (row.dataset.etxBound) return;
  row.dataset.etxBound = "true";
  const track = () => {
    if (window.DossierExtractor) {
      window.DossierExtractor.setLastActiveRow(row);
    }
  };
  row.addEventListener("mouseenter", track);
  row.addEventListener("click", track);
}

function checkCutoffTimeInRow(row, text, dossierId) {
  const timeMatch = text.match(/(\d{2}):(\d{2}):(\d{2})/);
  if (!timeMatch) return;
  const hour = parseInt(timeMatch[1], 10);
  if (hour < 15) return;

  const tag = document.createElement("span");
  tag.className = "etx766-cutoff-tag";
  tag.innerText = "⏰ Nộp sau 15h00 (D0 = Ngày sau)";
  tag.title = "Quy định 766: Hồ sơ nộp sau 15h00 tính hạn ngày kế tiếp";
  const targetCell = row.querySelector("td:nth-child(5)") ||
    row.cells[row.cells.length - 2];
  if (targetCell) targetCell.appendChild(tag);

  if (dossierId) {
    chrome.runtime.sendMessage({
      action: "REGISTER_WARNING_DOSSIER",
      data: {
        id: dossierId,
        reason: "Nộp sau 15h00 (D+1)",
        cutoffAfter15: true,
      },
    });
  }
}

function attachGuideButton(row, procedureCode) {
  const actionCell = row.cells[row.cells.length - 1];
  if (!actionCell) return;

  const btnContainer = document.createElement("span");
  btnContainer.className = "etx766-badge-container";
  btnContainer.innerHTML =
    `<button type="button" class="etx766-btn-guide">💡 Trợ lý 766</button>`;

  btnContainer.querySelector("button").onclick = (e) => {
    e.stopPropagation();
    e.preventDefault();
    openProcedureGuide(procedureCode);
  };
  actionCell.appendChild(btnContainer);
}

function handleActionSuccess(actionText, dossierId) {
  const lower = actionText.toLowerCase();
  let eventType = null;
  if (lower.includes("tiếp nhận")) {
    eventType = {
      type: "RECEIVE_SUCCESS",
      isDigitized: true,
      isOnline: true,
      dossierId: dossierId || null,
    };
  } else if (lower.includes("thanh toán")) {
    eventType = {
      type: "PAYMENT_SUCCESS",
      dossierId: dossierId || null,
    };
  } else if (lower.includes("trả kết quả") || lower.includes("kết thúc")) {
    eventType = {
      type: "COMPLETE_SUCCESS",
      isOnTime: true,
      dossierId: dossierId || null,
    };
  }
  dispatchLoggedEvent(eventType);
}

function dispatchLoggedEvent(eventType) {
  if (!eventType) return;
  chrome.runtime.sendMessage(
    { action: "LOG_EVENT", data: eventType },
    (res) => {
      if (res && res.scoreResult && window.UIOverlay) {
        window.UIOverlay.showFloatingHud(res.scoreResult);
      }
    }
  );
}

function getDefaultGuideWorkflow(code) {
  return {
    procedureCode: code || "BKHCN_ONLINE",
    procedureName: "Quy trình Tiếp nhận hồ sơ trực tuyến (Chuẩn Bộ KH&CN)",
    department: "Bộ phận Một cửa",
    targetDays: 13,
    guideUrl: "https://motcua.mst.gov.vn",
    requiredDocuments: [
      "1. Đơn đăng ký (Mẫu số 12 NĐ 13/2022/NĐ-CP)",
      "2. Bản sao GCN ĐKKD / Quyết định thành lập",
      "3. Chứng từ nộp phí, lệ phí",
    ],
    steps: [
      { order: 1, actionName: "Menu [Hồ sơ chờ tiếp nhận]", statusCode: 1 },
      { order: 2, actionName: "Nút ba chấm -> [Tiếp nhận]", statusCode: 2 },
      { order: 3, actionName: "Nút [Kiểm tra danh tính số]", statusCode: 2 },
      { order: 4, actionName: "Tab [Thành phần] -> Tải file", statusCode: 2 },
      { order: 5, actionName: "Tab [Lệ phí] -> Thu phí online", statusCode: 6 },
      { order: 6, actionName: "Nhấn nút [Lưu] & [Đồng ý]", statusCode: 2 },
      { order: 7, actionName: "Nhấn nút [Tiếp nhận]", statusCode: 2 },
      { order: 8, actionName: "Nhấn [In phiếu] -> Ký số phiếu", statusCode: 2 },
    ],
  };
}

function openProcedureGuide(code) {
  let workflow = (code && currentWorkflows[code])
    ? currentWorkflows[code] : null;
  if (!workflow) {
    const keys = Object.keys(currentWorkflows);
    if (keys.length > 0) workflow = currentWorkflows[keys[0]];
  }
  if (!workflow) {
    workflow = getDefaultGuideWorkflow(code);
  }
  if (window.UIOverlay) {
    window.UIOverlay.showTrainingGuideModal(workflow);
  }
}

function matchActionToStatusCode(text) {
  const lower = text.toLowerCase();
  for (const wf of Object.values(currentWorkflows)) {
    if (wf.steps) {
      for (const step of wf.steps) {
        if (step.targetText && lower.includes(step.targetText.toLowerCase())) {
          return step.statusCode;
        }
        if (step.actionName && lower.includes(step.actionName.toLowerCase())) {
          return step.statusCode;
        }
      }
    }
  }
  const dict = window.ACTION_MAP_TO_STATUS || {};
  for (const [key, code] of Object.entries(dict)) {
    if (lower.includes(key.toLowerCase())) return code;
  }
  return null;
}

function findClickedActionElement(raw) {
  return raw.closest(
    "button, a, [role='button'], [role='menuitem'], [role='tab'], " +
    ".ant-btn, .ant-dropdown-menu-item, .ant-tabs-tab, " +
    "input[type='button'], input[type='submit'], .btn"
  ) || raw;
}

function handleInterceptedAction(event, target, text, code) {
  const allowed = window.PreflightValidator.interceptActionClick(
    event, text, code
  );
  if (allowed) {
    const dossierId = window.DossierExtractor
      ? window.DossierExtractor.extractDossierCode(target, currentWorkflows)
      : "";
    handleActionSuccess(text, dossierId);
    const hsLabel = dossierId ? ` [Mã HS: ${dossierId}]` : "";
    window.UIOverlay.showNotificationToast(
      `🛡️ Trợ lý 766: Nhận diện "${text.slice(0, 18)}"${hsLabel} ➔ Mã ${code}`
    );
  }
}

function setupGlobalActionInterception() {
  document.addEventListener("click", (event) => {
    if (!isServicePageActive) return;
    if (window.WorkflowRecorder && window.WorkflowRecorder.isRecording()) {
      return;
    }
    const path = event.composedPath ? event.composedPath() : [];
    if (path.some((n) => n.id === "etx766-shadow-host")) return;

    const target = findClickedActionElement(event.target);
    const text = (target.innerText || target.textContent ||
      target.getAttribute("title") || target.getAttribute("aria-label") || "")
      .trim();
    if (!text || text.length < 2) return;

    const code = matchActionToStatusCode(text);
    if (code) {
      handleInterceptedAction(event, target, text, code);
    }
  }, true);
}

function scanAllTableRows() {
  const rows = document.querySelectorAll(
    "table tbody tr, .ant-table-row, .el-table__row"
  );
  rows.forEach((row) => processTableRow(row));
}

function rescanTableRows() {
  const rows = document.querySelectorAll(
    "table tbody tr, .ant-table-row, .el-table__row"
  );
  rows.forEach((row) => {
    delete row.dataset.etxProcessed;
    processTableRow(row);
  });
}

function observePageTables() {
  if (tableObserver) return;
  tableObserver = new MutationObserver(() => {
    if (!isServicePageActive) return;
    scanAllTableRows();
  });
  tableObserver.observe(document.body, { childList: true, subtree: true });
}

function setupSelectionLearningListener() {
  if (!window.DossierExtractor) return;
  window.DossierExtractor.setupGlobalSelectionLearning((detected) => {
    if (detected && detected.colIndex >= 0) {
      if (window.UIOverlay) {
        window.UIOverlay.showNotificationToast(
          `✔ Đã gán vị trí Mã HS: [${detected.code}] ` +
          `(Cột ${detected.colIndex + 1}). Đang quét lại bảng...`
        );
      }
      rescanTableRows();
    }
  });
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.action === "START_RECORDING") {
    window.WorkflowRecorder.startRecording(msg.code, msg.name);
    sendResponse({ success: true });
  } else if (msg.action === "STOP_RECORDING") {
    const res = window.WorkflowRecorder.stopRecording();
    sendResponse({ success: true, result: res });
  }
});

initializeData();
