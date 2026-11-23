// Workflow Recorder - Persistent action recorder with click-to-map dialog and auto-download

let isRecordingActive = false;
let currentRecordedProcedure = null;
let currentRecordedSteps = [];

async function checkAndResumeSession() {
  chrome.runtime.sendMessage({ action: "GET_RECORDING_SESSION" }, (res) => {
    if (res && res.session && res.session.isActive) {
      resumeRecording(res.session);
    }
  });
}

function startRecording(procedureCode, procedureName) {
  isRecordingActive = true;
  currentRecordedProcedure = {
    procedureCode: procedureCode || "TTHC_MOI",
    procedureName: procedureName || "Thủ tục hành chính mới",
    steps: [],
  };
  currentRecordedSteps = [];
  document.addEventListener("click", handlePassiveClick, true);
  renderRecorderDock();
}

function resumeRecording(session) {
  isRecordingActive = true;
  currentRecordedProcedure = {
    procedureCode: session.procedureCode,
    procedureName: session.procedureName,
    steps: session.steps || [],
  };
  currentRecordedSteps = session.steps || [];
  document.addEventListener("click", handlePassiveClick, true);
  renderRecorderDock();
}

function stopRecording() {
  isRecordingActive = false;
  document.removeEventListener("click", handlePassiveClick, true);
  removeRecorderDock();
  chrome.runtime.sendMessage({ action: "STOP_RECORDING" });
  return currentRecordedProcedure;
}

function handlePassiveClick(event) {
  if (!isRecordingActive) return;
  const el = event.target;
  if (el.closest("#etx766-shadow-host")) return;

  const rawText = (el.innerText || el.value || el.title || el.ariaLabel || "").trim();
  const text = rawText.slice(0, 35);
  if (!text) return;

  const actionData = {
    name: text,
    selector: getElementSelector(el),
    suggestedStatus: guessStatusFromText(text),
  };
  updateRecorderDockWithAction(actionData);
}

function guessStatusFromText(text) {
  const lower = text.toLowerCase();
  for (const [key, code] of Object.entries(window.ACTION_MAP_TO_STATUS || {})) {
    if (lower.includes(key)) return code;
  }
  return 2;
}

function renderRecorderDock() {
  const root = window.UIOverlay.ensureShadowRoot();
  removeRecorderDock();

  const dock = document.createElement("div");
  dock.id = "etx766-recorder-dock";
  dock.className = "etx766-recorder-dock";
  dock.innerHTML = `
    <span style="color:#ef4444;font-weight:bold;">🔴 ĐANG GHI:</span>
    <strong style="color:#38bdf8;">${currentRecordedProcedure.procedureCode}</strong>
    <span id="etx-step-count" style="background:#334155;padding:2px 8px;border-radius:10px;font-size:11px;">${currentRecordedSteps.length} bước</span>
    <span id="etx-last-action" style="color:#fde047;font-style:italic;">👉 Click vào nút bấm/menu trên trang để gán mã...</span>
    <span id="etx-dock-controls" style="display:none;align-items:center;gap:6px;"></span>
    <button id="etx-btn-finish" style="background:#10b981;color:#fff;border:none;padding:5px 12px;border-radius:16px;cursor:pointer;font-weight:600;font-size:12px;">⏹ Hoàn thành & Tải JSON</button>
    <button id="etx-btn-cancel" style="background:#475569;color:#fff;border:none;padding:5px 10px;border-radius:16px;cursor:pointer;font-size:11.5px;">❌ Hủy</button>
  `;

  dock.querySelector("#etx-btn-finish").onclick = () => finishAndDownloadWorkflow();
  dock.querySelector("#etx-btn-cancel").onclick = () => stopRecording();
  root.appendChild(dock);
}

function updateRecorderDockWithAction(actionData) {
  const root = window.UIOverlay.ensureShadowRoot();
  const lastActionEl = root.querySelector("#etx-last-action");
  const controlsEl = root.querySelector("#etx-dock-controls");
  if (!lastActionEl || !controlsEl) return;

  lastActionEl.innerHTML = `Vừa click: <strong style="color:#38bdf8;">"${actionData.name}"</strong> ➔`;
  controlsEl.style.display = "inline-flex";
  controlsEl.innerHTML = `
    <select id="etx-dock-status" style="padding:3px 6px;border-radius:4px;font-size:11.5px;background:#1e293b;color:#fff;border:1px solid #475569;">
      <option value="2" ${actionData.suggestedStatus === 2 ? "selected" : ""}>Mã 2 - Tiếp nhận</option>
      <option value="3" ${actionData.suggestedStatus === 3 ? "selected" : ""}>Mã 3 - Không tiếp nhận</option>
      <option value="4" ${actionData.suggestedStatus === 4 ? "selected" : ""}>Mã 4 - Đang xử lý</option>
      <option value="5" ${actionData.suggestedStatus === 5 ? "selected" : ""}>Mã 5 - Bổ sung</option>
      <option value="6" ${actionData.suggestedStatus === 6 ? "selected" : ""}>Mã 6 - Yêu cầu NVTC</option>
      <option value="7" ${actionData.suggestedStatus === 7 ? "selected" : ""}>Mã 7 - Rút hồ sơ</option>
      <option value="8" ${actionData.suggestedStatus === 8 ? "selected" : ""}>Mã 8 - Từ chối</option>
      <option value="9" ${actionData.suggestedStatus === 9 ? "selected" : ""}>Mã 9 - Đã xử lý xong</option>
      <option value="10" ${actionData.suggestedStatus === 10 ? "selected" : ""}>Mã 10 - Trả kết quả</option>
    </select>
    <button id="etx-btn-save-step" style="background:#0284c7;color:#fff;border:none;padding:4px 10px;border-radius:4px;cursor:pointer;font-weight:600;font-size:11.5px;">➕ Lưu bước</button>
    <button id="etx-btn-skip-step" style="background:#64748b;color:#fff;border:none;padding:4px 8px;border-radius:4px;cursor:pointer;font-size:11px;">Bỏ qua</button>
  `;

  controlsEl.querySelector("#etx-btn-save-step").onclick = () => commitCurrentStep(actionData);
  controlsEl.querySelector("#etx-btn-skip-step").onclick = () => {
    controlsEl.style.display = "none";
    lastActionEl.innerHTML = `👉 Đã bỏ qua. Hãy click nút tiếp theo trên web...`;
  };
}

function commitCurrentStep(actionData) {
  const root = window.UIOverlay.ensureShadowRoot();
  const select = root.querySelector("#etx-dock-status");
  const statusCode = select ? parseInt(select.value, 10) : 2;

  const step = {
    order: currentRecordedSteps.length + 1,
    actionName: actionData.name,
    statusCode: statusCode,
    selector: actionData.selector,
    requiresScan: statusCode === 2,
    requiresSignedResult: statusCode === 10,
    blockSecondSupplement: statusCode === 5,
  };
  currentRecordedSteps.push(step);
  currentRecordedProcedure.steps = currentRecordedSteps;

  const countEl = root.querySelector("#etx-step-count");
  if (countEl) countEl.innerText = `${currentRecordedSteps.length} bước`;

  const lastActionEl = root.querySelector("#etx-last-action");
  if (lastActionEl) {
    lastActionEl.innerHTML = `<span style="color:#4ade80;">✅ Đã lưu bước ${step.order}: "${step.actionName}" ➔ Mã ${step.statusCode}. Tiếp tục click nút khác...</span>`;
  }
  const controlsEl = root.querySelector("#etx-dock-controls");
  if (controlsEl) controlsEl.style.display = "none";
}

function finishAndDownloadWorkflow() {
  currentRecordedProcedure.steps = currentRecordedSteps;
  chrome.runtime.sendMessage(
    { action: "SAVE_WORKFLOW", workflow: currentRecordedProcedure },
    (res) => {
      triggerDownloadJson(currentRecordedProcedure);
      stopRecording();
    }
  );
}

function triggerDownloadJson(workflow) {
  const jsonStr = JSON.stringify(workflow, null, 2);
  const blob = new Blob([jsonStr], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `kich-ban-thao-tac-${workflow.procedureCode || "766"}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  alert(`🎉 Đã lưu kịch bản ${workflow.procedureCode} và tải xuống file JSON thành công!`);
}

function removeRecorderDock() {
  const root = window.UIOverlay.ensureShadowRoot();
  const dock = root.querySelector("#etx766-recorder-dock");
  if (dock) dock.remove();
}

function getElementSelector(el) {
  if (el.id) return `#${el.id}`;
  if (el.className && typeof el.className === "string") {
    const cls = el.className.trim().split(/\s+/)[0];
    if (cls) return `.${cls}`;
  }
  return el.tagName.toLowerCase();
}

if (typeof window !== "undefined") {
  window.WorkflowRecorder = {
    startRecording,
    stopRecording,
    checkAndResumeSession,
  };
  // Automatically check on script load
  checkAndResumeSession();
}
