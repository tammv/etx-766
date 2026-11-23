// Workflow Recorder - Non-blocking action recorder for One-stop-shop portals

let isRecordingActive = false;
let currentRecordedProcedure = null;
let currentRecordedSteps = [];
let pendingActionElement = null;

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

function stopRecording() {
  isRecordingActive = false;
  document.removeEventListener("click", handlePassiveClick, true);
  removeRecorderDock();
  return currentRecordedProcedure;
}

function handlePassiveClick(event) {
  if (!isRecordingActive) return;
  const el = event.target;
  if (el.closest("#etx766-shadow-host")) return;

  // PASSIVE: DO NOT preventDefault! Let page actions happen naturally.
  const rawText = (el.innerText || el.value || el.title || el.ariaLabel || "").trim();
  const text = rawText.slice(0, 35);
  if (!text) return;

  pendingActionElement = {
    name: text,
    selector: getElementSelector(el),
    suggestedStatus: guessStatusFromText(text),
  };
  updateRecorderDockWithAction(pendingActionElement);
}

function guessStatusFromText(text) {
  const lower = text.toLowerCase();
  for (const [key, code] of Object.entries(window.ACTION_MAP_TO_STATUS || {})) {
    if (lower.includes(key)) return code;
  }
  return 2; // Default to Reception if uncertain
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
    <span id="etx-step-count" style="background:#334155;padding:2px 8px;border-radius:10px;font-size:11px;">0 bước</span>
    <span id="etx-last-action" style="color:#cbd5e1;font-style:italic;">(Hãy click thao tác trên web...)</span>
    <span id="etx-dock-controls" style="display:none;align-items:center;gap:6px;"></span>
    <button id="etx-btn-finish" style="background:#10b981;color:#fff;border:none;padding:5px 12px;border-radius:16px;cursor:pointer;font-weight:600;font-size:12px;">⏹ Hoàn thành & Lưu</button>
    <button id="etx-btn-cancel" style="background:#475569;color:#fff;border:none;padding:5px 10px;border-radius:16px;cursor:pointer;font-size:11.5px;">❌ Hủy</button>
  `;

  dock.querySelector("#etx-btn-finish").onclick = () => finishAndSaveWorkflow();
  dock.querySelector("#etx-btn-cancel").onclick = () => stopRecording();
  root.appendChild(dock);
}

function updateRecorderDockWithAction(actionData) {
  const root = window.UIOverlay.ensureShadowRoot();
  const lastActionEl = root.querySelector("#etx-last-action");
  const controlsEl = root.querySelector("#etx-dock-controls");
  if (!lastActionEl || !controlsEl) return;

  lastActionEl.innerHTML = `Nút vừa click: <strong style="color:#fde047;">"${actionData.name}"</strong> ➔ Gán:`;
  controlsEl.style.display = "inline-flex";
  controlsEl.innerHTML = `
    <select id="etx-dock-status" style="padding:3px 6px;border-radius:4px;font-size:11.5px;background:#1e293b;color:#fff;border:1px solid #475569;">
      <option value="2" ${actionData.suggestedStatus === 2 ? "selected" : ""}>Mã 2 - Tiếp nhận</option>
      <option value="3" ${actionData.suggestedStatus === 3 ? "selected" : ""}>Mã 3 - Không tiếp nhận</option>
      <option value="4" ${actionData.suggestedStatus === 4 ? "selected" : ""}>Mã 4 - Đang xử lý</option>
      <option value="5" ${actionData.suggestedStatus === 5 ? "selected" : ""}>Mã 5 - Yêu cầu bổ sung</option>
      <option value="6" ${actionData.suggestedStatus === 6 ? "selected" : ""}>Mã 6 - Yêu cầu NVTC</option>
      <option value="7" ${actionData.suggestedStatus === 7 ? "selected" : ""}>Mã 7 - Rút hồ sơ</option>
      <option value="8" ${actionData.suggestedStatus === 8 ? "selected" : ""}>Mã 8 - Từ chối xử lý</option>
      <option value="9" ${actionData.suggestedStatus === 9 ? "selected" : ""}>Mã 9 - Đã xử lý xong</option>
      <option value="10" ${actionData.suggestedStatus === 10 ? "selected" : ""}>Mã 10 - Trả kết quả</option>
    </select>
    <button id="etx-btn-save-step" style="background:#0284c7;color:#fff;border:none;padding:4px 10px;border-radius:4px;cursor:pointer;font-weight:600;font-size:11.5px;">➕ Lưu bước</button>
  `;

  controlsEl.querySelector("#etx-btn-save-step").onclick = () => {
    commitCurrentStep(actionData);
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

  const countEl = root.querySelector("#etx-step-count");
  if (countEl) countEl.innerText = `${currentRecordedSteps.length} bước`;

  const lastActionEl = root.querySelector("#etx-last-action");
  if (lastActionEl) {
    lastActionEl.innerHTML = `<span style="color:#4ade80;">✅ Đã lưu bước ${step.order}: "${step.actionName}" ➔ Mã ${step.statusCode}</span>`;
  }
  const controlsEl = root.querySelector("#etx-dock-controls");
  if (controlsEl) controlsEl.style.display = "none";
}

function finishAndSaveWorkflow() {
  currentRecordedProcedure.steps = currentRecordedSteps;
  chrome.runtime.sendMessage(
    { action: "SAVE_WORKFLOW", workflow: currentRecordedProcedure },
    () => {
      alert(`Đã lưu thành công kịch bản TTHC: ${currentRecordedProcedure.procedureCode} (${currentRecordedSteps.length} bước)!`);
      stopRecording();
    }
  );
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
  };
}
