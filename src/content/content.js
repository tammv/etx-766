// Main Content Script with refined table inspection and HUD integration

let currentWorkflows = {};

async function initializeData() {
  chrome.runtime.sendMessage({ action: "GET_WORKFLOWS" }, (response) => {
    if (response && response.workflows) {
      currentWorkflows = response.workflows;
    }
  });

  chrome.runtime.sendMessage({ action: "GET_STATS" }, (response) => {
    if (response && response.scoreResult) {
      window.UIOverlay.showFloatingHud(response.scoreResult);
    }
  });

  if (chrome && chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes.ETX_766_WORKFLOWS) {
        currentWorkflows = changes.ETX_766_WORKFLOWS.newValue || {};
      }
    });
  }

  setupGlobalActionInterception();
}

function isDossierDataRow(row) {
  if (row.closest("thead")) return false;
  const cells = row.querySelectorAll("td");
  if (cells.length < 3) return false;

  const text = row.innerText.toLowerCase();
  if (text.includes("no data") || text.includes("không có dữ liệu")) {
    return false;
  }
  // Check if any cell has a colspan spanning whole table
  if (cells.length === 1 && cells[0].colSpan > 1) {
    return false;
  }
  return true;
}

function processTableRow(row) {
  if (row.dataset.etxProcessed) return;
  if (!isDossierDataRow(row)) return;
  row.dataset.etxProcessed = "true";

  const rowText = row.innerText;
  const match = rowText.match(/1\.\d{5,6}/);
  const procedureCode = match ? match[0] : null;

  checkCutoffTimeInRow(row, rowText);
  attachGuideButton(row, procedureCode);
  interceptMenuActions(row);
}

function checkCutoffTimeInRow(row, text) {
  const timeMatch = text.match(/(\d{2}):(\d{2}):(\d{2})/);
  if (timeMatch) {
    const hour = parseInt(timeMatch[1], 10);
    if (hour >= 15) {
      const tag = document.createElement("span");
      tag.className = "etx766-cutoff-tag";
      tag.innerText = "⏰ Nộp sau 15h00 (D0 = Ngày sau)";
      tag.title = "Quy định 766: Hồ sơ nộp sau 15h00 tính hạn từ ngày làm việc tiếp theo";
      const targetCell = row.querySelector("td:nth-child(5)") || row.cells[row.cells.length - 2];
      if (targetCell) targetCell.appendChild(tag);
    }
  }
}

function attachGuideButton(row, procedureCode) {
  const actionCell = row.cells[row.cells.length - 1];
  if (!actionCell) return;

  const btnContainer = document.createElement("span");
  btnContainer.className = "etx766-badge-container";
  btnContainer.innerHTML = `<button type="button" class="etx766-btn-guide">💡 Trợ lý 766</button>`;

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
  if (eventType) {
    chrome.runtime.sendMessage(
      { action: "LOG_EVENT", data: eventType },
      (res) => {
        if (res && res.scoreResult) {
          window.UIOverlay.showFloatingHud(res.scoreResult);
        }
      }
    );
  }
}

function openProcedureGuide(code) {
  let workflow = (code && currentWorkflows[code]) ? currentWorkflows[code] : null;
  if (!workflow) {
    const keys = Object.keys(currentWorkflows);
    if (keys.length > 0) workflow = currentWorkflows[keys[0]];
  }
  if (!workflow) {
    workflow = {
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
        { order: 2, actionName: "Nút ba chấm -> [Tiếp nhận hồ sơ]", statusCode: 2 },
        { order: 3, actionName: "Nút [Kiểm tra danh tính số]", statusCode: 2 },
        { order: 4, actionName: "Tab [Thành phần hồ sơ] -> [Chọn tệp tin]", statusCode: 2 },
        { order: 5, actionName: "Tab [Lệ phí] -> Thu phí trực tuyến", statusCode: 6 },
        { order: 6, actionName: "Nhấn nút [Lưu] & [Đồng ý]", statusCode: 2 },
        { order: 7, actionName: "Nhấn nút [Tiếp nhận]", statusCode: 2 },
        { order: 8, actionName: "Nhấn [In phiếu] -> Ký số phiếu tiếp nhận", statusCode: 2 },
      ],
    };
  }
  window.UIOverlay.showTrainingGuideModal(workflow);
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

function setupGlobalActionInterception() {
  document.addEventListener("click", (event) => {
    if (window.WorkflowRecorder && window.WorkflowRecorder.isRecording()) {
      return;
    }
    const path = event.composedPath ? event.composedPath() : [];
    if (path.some((n) => n.id === "etx766-shadow-host")) return;

    const raw = event.target;
    const target = raw.closest(
      "button, a, [role='button'], [role='menuitem'], [role='tab'], " +
      ".ant-btn, .ant-dropdown-menu-item, .ant-tabs-tab, " +
      "input[type='button'], input[type='submit'], .btn"
    ) || raw;

    const text = (target.innerText || target.textContent ||
      target.getAttribute("title") || target.getAttribute("aria-label") || "")
      .trim();
    if (!text || text.length < 2) return;

    const code = matchActionToStatusCode(text);
    if (!code) return;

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
  }, true);
}

function interceptMenuActions(row) {
  // Maintained for backward compatibility; handled by global listener
}

function observePageTables() {
  const observer = new MutationObserver(() => {
    const rows = document.querySelectorAll("table tbody tr, .ant-table-row, .el-table__row");
    rows.forEach((row) => processTableRow(row));
  });

  observer.observe(document.body, { childList: true, subtree: true });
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
observePageTables();
