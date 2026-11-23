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

function openProcedureGuide(code) {
  const workflow = (code && currentWorkflows[code]) ? currentWorkflows[code] : {
    procedureCode: code || "Chưa xác định",
    procedureName: "Thủ tục chưa có kịch bản mẫu",
    department: "Bộ phận Một cửa",
    targetDays: 0,
    guideUrl: "",
    requiredDocuments: [
      "Thủ tục này chưa có kịch bản thao tác được ghi nhận.",
      "Vui lòng mở popup Extension -> Thao tác & Cấu hình để ghi nhận hoặc import file JSON.",
    ],
    steps: [],
  };
  window.UIOverlay.showTrainingGuideModal(workflow);
}

function interceptMenuActions(row) {
  row.addEventListener("click", (e) => {
    const target = e.target;
    const text = (target.innerText || target.textContent || "").trim();
    if (!text) return;
    window.PreflightValidator.interceptActionClick(e, text);
  }, true);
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
