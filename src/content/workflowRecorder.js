// Workflow Recorder - Captures user interactions and maps them to 10 states

let isRecordingActive = false;
let currentRecordedProcedure = null;
let currentRecordedSteps = [];

function isRecording() {
  return isRecordingActive;
}

let isExecutingBypassedClick = false;

function executeBypassedClick(el) {
  if (!el) return;
  isExecutingBypassedClick = true;
  setTimeout(() => {
    try {
      if (typeof el.click === "function") {
        el.click();
      } else {
        const ev = new MouseEvent("click", {
          bubbles: true, cancelable: true, view: window,
        });
        el.dispatchEvent(ev);
      }
    } catch (err) {
      // Ignored
    } finally {
      setTimeout(() => {
        isExecutingBypassedClick = false;
      }, 500);
    }
  }, 40);
}

async function checkAndResumeSession() {
  chrome.runtime.sendMessage({ action: "GET_RECORDING_SESSION" }, (res) => {
    if (res && res.session && res.session.isActive) {
      resumeRecording(res.session);
    }
  });
}

function handleRecorderSelection() {
  if (!isRecordingActive || !window.DossierExtractor) return;
  const detected = window.DossierExtractor.detectDossierFromSelection();
  if (detected && detected.colIndex >= 0) {
    if (currentRecordedProcedure) {
      currentRecordedProcedure.dossierColIndex = detected.colIndex;
      currentRecordedProcedure.dossierSampleCode = detected.code;
    }
    const host = document.querySelector("#etx766-shadow-host");
    const badge = host && host.shadowRoot
      ? host.shadowRoot.querySelector("#etx-banner-dossier")
      : null;
    if (badge) {
      badge.style.background = "#0284c7";
      badge.style.color = "#fff";
      badge.innerText = `Mã HS: Cột ${detected.colIndex + 1}`;
    }
    window.UIOverlay.showNotificationToast(
      `✔ Đã gán vị trí Mã hồ sơ: [${detected.code}] ` +
      `(Cột ${detected.colIndex + 1})`
    );
  }
}

function startRecording(procedureCode, procedureName) {
  isRecordingActive = true;
  const origin = window.location.origin;
  const pathname = window.location.pathname;
  currentRecordedProcedure = {
    procedureCode: procedureCode || "TTHC_MOI",
    procedureName: procedureName || "Thủ tục hành chính mới",
    serviceUrl: window.location.href,
    urlPattern: origin + pathname,
    servicePath: pathname,
    serviceOrigin: origin,
    steps: [],
  };
  currentRecordedSteps = [];
  document.addEventListener("click", handleRecorderClick, true);
  document.addEventListener("mouseup", handleRecorderSelection, true);
  renderTopRecordingBanner();
}

function resumeRecording(session) {
  isRecordingActive = true;
  const origin = window.location.origin;
  const pathname = window.location.pathname;
  currentRecordedProcedure = {
    procedureCode: session.procedureCode,
    procedureName: session.procedureName,
    serviceUrl: session.serviceUrl || window.location.href,
    urlPattern: session.urlPattern || (origin + pathname),
    servicePath: session.servicePath || pathname,
    serviceOrigin: session.serviceOrigin || origin,
    dossierColIndex: session.dossierColIndex,
    steps: session.steps || [],
  };
  currentRecordedSteps = session.steps || [];
  document.addEventListener("click", handleRecorderClick, true);
  document.addEventListener("mouseup", handleRecorderSelection, true);
  renderTopRecordingBanner();
}

function stopRecording() {
  isRecordingActive = false;
  document.removeEventListener("click", handleRecorderClick, true);
  document.removeEventListener("mouseup", handleRecorderSelection, true);
  removeTopRecordingBanner();
  if (window.RecorderModal) {
    window.RecorderModal.removeClickToMapModal();
  }
  chrome.runtime.sendMessage({ action: "STOP_RECORDING" });
  return currentRecordedProcedure;
}

function buildTopBannerHtml(code, colText, stepCount) {
  return `
    <span style="color:#ef4444;font-weight:800;">🔴 ĐANG GHI:</span>
    <strong style="color:#38bdf8;">${code}</strong>
    <span id="etx-banner-count" style="background:#334155;padding:2px 8px;` +
      `border-radius:10px;font-size:11px;">${stepCount} bước</span>
    <span id="etx-banner-dossier" style="background:#0284c7;color:#fff;` +
      `padding:2px 8px;border-radius:10px;font-size:11px;">${colText}</span>
    <button id="etx-banner-finish" style="background:#10b981;color:#fff;` +
      `border:none;padding:5px 12px;border-radius:14px;cursor:pointer;` +
      `font-weight:bold;font-size:11.5px;">⏹ Hoàn thành</button>
    <button id="etx-banner-cancel" style="background:#475569;color:#fff;` +
      `border:none;padding:5px 10px;border-radius:14px;cursor:pointer;` +
      `font-size:11px;">❌ Hủy</button>
  `;
}

function renderTopRecordingBanner() {
  const root = window.UIOverlay.ensureShadowRoot();
  removeTopRecordingBanner();
  const code = (currentRecordedProcedure &&
    currentRecordedProcedure.procedureCode) || "766";
  const colText = (currentRecordedProcedure &&
    typeof currentRecordedProcedure.dossierColIndex === "number")
    ? `Mã HS: Cột ${currentRecordedProcedure.dossierColIndex + 1}`
    : "💡 Bôi đen Mã HS để gán";

  const banner = document.createElement("div");
  banner.id = "etx766-top-banner";
  banner.style = "position:fixed;top:10px;left:50%;" +
    "transform:translateX(-50%);background:#0f172a;color:#fff;" +
    "padding:8px 16px;border-radius:24px;" +
    "box-shadow:0 6px 20px rgba(0,0,0,0.35);z-index:2147483645;" +
    "display:flex;align-items:center;gap:10px;font-size:12.5px;" +
    "pointer-events:auto;";
  banner.innerHTML = buildTopBannerHtml(
    code, colText, currentRecordedSteps.length
  );
  banner.querySelector("#etx-banner-finish").onclick = () => {
    finishAndDownloadWorkflow();
  };
  banner.querySelector("#etx-banner-cancel").onclick = () => {
    stopRecording();
  };
  root.appendChild(banner);
}

function isClickInsideExtension(event) {
  const path = event.composedPath ? event.composedPath() : [];
  return path.some(
    (n) => n.id === "etx766-shadow-host" || n.id === "etx766-top-banner"
  );
}

function findInteractiveTarget(el) {
  const interactive = el.closest(
    "button, a, [role='button'], [role='tab'], [role='menuitem'], " +
    "[role='option'], input, select, .ant-btn, .ant-tabs-tab, " +
    ".ant-dropdown-menu-item, .ant-select-item, .btn"
  );
  return interactive || el;
}

function extractTargetText(el) {
  let direct = "";
  for (const node of el.childNodes) {
    if (node.nodeType === Node.TEXT_NODE) direct += node.textContent;
  }
  direct = direct.replace(/\s+/g, " ").trim();
  if (direct && direct.length >= 2) return direct.slice(0, 50);

  const full = (el.innerText || el.textContent || "")
    .replace(/\s+/g, " ").trim();
  if (full) {
    const firstLine = full.split(/[\r\n]+/)[0].trim();
    if (firstLine && firstLine.length <= 50) return firstLine;
    return full.slice(0, 45);
  }
  const val = el.value || el.getAttribute("title") ||
    el.getAttribute("aria-label");
  return (val || el.tagName.toLowerCase()).trim().slice(0, 50);
}

function buildRobustSelector(el, text) {
  const tag = el.tagName.toLowerCase();
  const meaningfulClasses = Array.from(el.classList || [])
    .filter((c) =>
      !c.startsWith("ng-") && !c.includes("active") &&
      !c.includes("focus") && !c.includes("hover") &&
      !c.includes("selected") && c.length < 30
    )
    .slice(0, 2);
  const classPart = meaningfulClasses.length > 0
    ? "." + meaningfulClasses.join(".")
    : "";
  if (text && text.length < 30) {
    return `${tag}${classPart}:has-text("${text.replace(/"/g, "")}")`;
  }
  return `${tag}${classPart}`;
}

function isDropdownOpener(el, text) {
  const clean = text.trim();
  if (clean === "..." || clean === "⋮" || clean === "⋯" || clean === "•") {
    return true;
  }
  if (el.querySelector &&
      el.querySelector(".anticon-ellipsis, .anticon-more")) {
    return true;
  }
  if (el.closest(".ant-select-selector, .ant-select-arrow, .dropdown-toggle")) {
    return true;
  }
  return false;
}

function guessStatusFromText(text) {
  const lower = text.toLowerCase();
  if (lower.includes("tiếp nhận")) return 2;
  if (lower.includes("từ chối") || lower.includes("không tiếp nhận")) return 3;
  if (lower.includes("bổ sung")) return 5;
  if (lower.includes("thanh toán") || lower.includes("phí") ||
      lower.includes("lệ phí")) return 6;
  if (lower.includes("rút")) return 7;
  if (lower.includes("trả kết quả") || lower.includes("kết thúc")) return 10;
  return 2;
}

function isModalCurrentlyOpen() {
  const host = document.getElementById("etx766-shadow-host");
  return !!(host && host.shadowRoot &&
    host.shadowRoot.querySelector(".etx766-overlay-backdrop"));
}

function prepareClickActionData(target, text) {
  return {
    name: text,
    targetText: text,
    targetTag: target.tagName.toLowerCase(),
    selector: buildRobustSelector(target, text),
    isTableRow: !!target.closest("tr, .ant-table-row"),
    guessedStatus: guessStatusFromText(text),
    targetElement: target,
  };
}

function handleRecorderClick(event) {
  if (!isRecordingActive || isExecutingBypassedClick ||
      isClickInsideExtension(event) || isModalCurrentlyOpen()) {
    return;
  }
  const rawTarget = event.target;
  const target = findInteractiveTarget(rawTarget);
  const text = extractTargetText(target);
  if (!text || text.length < 2 || isDropdownOpener(target, text)) return;

  event.preventDefault();
  event.stopPropagation();
  event.stopImmediatePropagation();

  showClickToMapModal(prepareClickActionData(target, text));
}

function updateBannerStepCount() {
  const host = document.querySelector("#etx766-shadow-host");
  const countEl = host && host.shadowRoot
    ? host.shadowRoot.querySelector("#etx-banner-count")
    : null;
  if (countEl) {
    countEl.innerText = `${currentRecordedSteps.length} bước đã gán`;
  }
}

function commitStepFromValues(actionData, vals) {
  const step = {
    order: currentRecordedSteps.length + 1,
    actionName: actionData.name || actionData.targetText,
    statusCode: vals.statusCode || 2,
    targetText: actionData.targetText || actionData.name,
    targetTag: actionData.targetTag || "button",
    selector: actionData.selector,
    isTableRow: !!actionData.isTableRow,
    requiresScan: vals.requiresScan || false,
    requiresSignedResult: vals.requiresSignedResult || false,
    blockSecondSupplement: vals.blockSecondSupplement || false,
  };
  currentRecordedSteps.push(step);
  currentRecordedProcedure.steps = currentRecordedSteps;
  chrome.storage.local.set({
    ETX_766_RECORDING_SESSION: {
      isActive: true,
      procedureCode: currentRecordedProcedure.procedureCode,
      procedureName: currentRecordedProcedure.procedureName,
      serviceUrl: currentRecordedProcedure.serviceUrl,
      urlPattern: currentRecordedProcedure.urlPattern,
      dossierColIndex: currentRecordedProcedure.dossierColIndex,
      steps: currentRecordedSteps,
    },
  });
  updateBannerStepCount();
}

function showClickToMapModal(actionData) {
  if (!window.RecorderModal) return;
  window.RecorderModal.showClickToMapModal(
    actionData,
    (vals) => {
      commitStepFromValues(actionData, vals);
      if (actionData.targetElement) {
        executeBypassedClick(actionData.targetElement);
      }
    },
    () => {
      if (actionData.targetElement) {
        executeBypassedClick(actionData.targetElement);
      }
    }
  );
}

function finishAndDownloadWorkflow() {
  currentRecordedProcedure.steps = currentRecordedSteps;
  chrome.runtime.sendMessage(
    { action: "SAVE_WORKFLOW", workflow: currentRecordedProcedure },
    () => {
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
  alert(`🎉 Đã lưu kịch bản ${workflow.procedureCode} ` +
    `(${workflow.steps.length} bước) và tải xuống file JSON!`);
}

function removeTopRecordingBanner() {
  const root = window.UIOverlay.ensureShadowRoot();
  const banner = root.querySelector("#etx766-top-banner");
  if (banner) banner.remove();
}

if (typeof window !== "undefined") {
  window.WorkflowRecorder = {
    isRecording,
    startRecording,
    stopRecording,
    checkAndResumeSession,
    renderTopRecordingBanner,
    removeTopRecordingBanner,
    finishAndDownloadWorkflow,
  };
}

checkAndResumeSession();
