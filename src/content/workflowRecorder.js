// Workflow Recorder - Captures user interactions and maps them to 10-state 766 workflow

if (typeof window !== "undefined" && typeof window.__ETX766_RECORDER_CLEANUP__ === "function") {
  try {
    window.__ETX766_RECORDER_CLEANUP__();
  } catch (e) {
    // Ignored
  }
}

let isRecordingActive = false;
let isRecordingPaused = false;
let currentRecordedProcedure = null;
let currentRecordedSteps = [];

function isRecording() {
  return isRecordingActive;
}

let isExecutingBypassedClick = false;
const RECORDER_FRAME_ID = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
let lastLocalPauseUpdateAt = 0;

function isExtensionContextValid() {
  try {
    return typeof chrome !== "undefined" && !!chrome.runtime && !!chrome.runtime.id;
  } catch (e) {
    return false;
  }
}

function safeSendMessage(payload, cb) {
  if (!isExtensionContextValid()) return;
  try {
    chrome.runtime.sendMessage(payload, (res) => {
      try {
        if (isExtensionContextValid()) {
          void chrome.runtime.lastError;
        }
        if (cb) cb(res);
      } catch (e) {
        // Extension context invalidated
      }
    });
  } catch (e) {
    // Extension context invalidated
  }
}

function safeStorageSet(obj) {
  if (!isExtensionContextValid()) return;
  try {
    if (chrome.storage && chrome.storage.local) {
      chrome.storage.local.set(obj, () => {
        try {
          if (isExtensionContextValid()) {
            void chrome.runtime.lastError;
          }
        } catch (e) {
          // Ignored
        }
      });
    }
  } catch (e) {
    // Extension context invalidated
  }
}

function dispatchCleanClick(el) {
  if (!el) return;
  if (typeof el.click === "function") {
    el.click();
  } else {
    el.dispatchEvent(new MouseEvent("click", {
      bubbles: true,
      cancelable: true,
      view: window,
      button: 0,
    }));
  }
}

function isRealAnchorHref(anchor) {
  if (!anchor || typeof anchor.getAttribute !== "function") return false;
  const rawHref = (anchor.getAttribute("href") || "").trim();
  if (!rawHref || rawHref === "#" || rawHref.toLowerCase().startsWith("javascript:")) {
    return false;
  }
  return true;
}

function executeBypassedClick(actionData) {
  if (!actionData) return;
  const target = actionData.targetElement;
  const raw = actionData.rawTarget;
  if (!target && !raw) return;

  isExecutingBypassedClick = true;
  window.__ETX766_BYPASS_CLICK__ = true;

  try {
    const validRaw = raw && raw.isConnected ? raw : null;
    const validTarget = target && target.isConnected ? target : null;
    const baseEl = validRaw || validTarget || target || raw;
    const anchor = baseEl ? closestAcrossShadow(baseEl, "a") : null;

    if (anchor && anchor.isConnected && isRealAnchorHref(anchor)) {
      dispatchCleanClick(anchor);
    } else {
      const elToClick = (validRaw && typeof validRaw.click === "function")
        ? validRaw
        : (validTarget || validRaw || target || raw);
      if (elToClick) {
        dispatchCleanClick(elToClick);
      }
    }
  } catch (err) {
    // Ignored
  } finally {
    setTimeout(() => {
      isExecutingBypassedClick = false;
      window.__ETX766_BYPASS_CLICK__ = false;
    }, 150);
  }
}

async function checkAndResumeSession() {
  safeSendMessage({ action: "GET_RECORDING_SESSION" }, (res) => {
    if (res && res.session && res.session.isActive) {
      resumeRecording(res.session);
    }
  });
}

function handleRecorderSelection() {
  if (!isRecordingActive || !window.DossierExtractor) return;
  const detected = window.DossierExtractor.detectDossierFromSelection();
  if (!detected || !detected.code) return;

  if (currentRecordedProcedure) {
    if (detected.colIndex >= 0) {
      currentRecordedProcedure.dossierColIndex = detected.colIndex;
    }
    currentRecordedProcedure.dossierSampleCode = detected.code;
  }
  const host = document.querySelector("#etx766-shadow-host");
  const badge = host && host.shadowRoot
    ? host.shadowRoot.querySelector("#etx-banner-dossier")
    : null;
  if (badge) {
    badge.style.background = "#0284c7";
    badge.style.color = "#fff";
    badge.innerText = detected.colIndex >= 0
      ? `Mã HS: Cột ${detected.colIndex + 1}`
      : `Mã HS: ${detected.code.slice(0, 14)}`;
  }
  if (currentRecordedProcedure) {
    safeStorageSet({
      ETX_766_RECORDING_SESSION: {
        isActive: true,
        isPaused: isRecordingPaused,
        procedureCode: currentRecordedProcedure.procedureCode,
        procedureName: currentRecordedProcedure.procedureName,
        softwareId: currentRecordedProcedure.softwareId,
        hasFee: currentRecordedProcedure.hasFee,
        resultIsDocument: currentRecordedProcedure.resultIsDocument,
        workingDayLimit: currentRecordedProcedure.workingDayLimit,
        targetDays: currentRecordedProcedure.targetDays,
        serviceUrl: currentRecordedProcedure.serviceUrl,
        urlPattern: currentRecordedProcedure.urlPattern,
        dossierColIndex: currentRecordedProcedure.dossierColIndex,
        dossierSampleCode: currentRecordedProcedure.dossierSampleCode,
        steps: currentRecordedSteps,
      },
    });
  }
  const locText = detected.colIndex >= 0
    ? ` (Cột ${detected.colIndex + 1})`
    : "";
  if (window.UIOverlay) {
    window.UIOverlay.showNotificationToast(
      `✔ Đã gán vị trí Mã hồ sơ: [${detected.code}]${locText}`
    );
  }
}

function startRecording(procedureCode, procedureName, extra = {}) {
  isRecordingActive = true;
  isRecordingPaused = true;
  const origin = window.location.origin;
  const pathname = window.location.pathname;
  currentRecordedProcedure = {
    procedureCode: procedureCode || "TTHC_MOI",
    procedureName: procedureName || "Thủ tục hành chính mới",
    softwareId: extra.softwareId || "danang-motcua",
    hasFee: extra.hasFee !== undefined ? extra.hasFee : true,
    resultIsDocument: extra.resultIsDocument !== undefined ? extra.resultIsDocument : true,
    mainFlow: Array.isArray(extra.mainFlow) ? extra.mainFlow : null,
    workingDayLimit: extra.workingDayLimit || 5,
    targetDays: extra.workingDayLimit || 5,
    serviceUrl: window.location.href,
    urlPattern: origin + pathname,
    servicePath: pathname,
    serviceOrigin: origin,
    steps: [],
  };
  currentRecordedSteps = [];
  attachRecorderListeners();
  renderTopRecordingBanner();
  if (window === window.top && window.UIOverlay) {
    window.UIOverlay.showNotificationToast(
      "🟢 Tự do lướt web! Khi tới nút chuyển trạng thái, bấm [🎯 Chấm 1 nút] hoặc Alt+G."
    );
  }
}

function resumeRecording(session) {
  isRecordingActive = true;
  isRecordingPaused = session.isPaused !== undefined ? !!session.isPaused : true;
  const origin = window.location.origin;
  const pathname = window.location.pathname;
  currentRecordedProcedure = {
    procedureCode: session.procedureCode,
    procedureName: session.procedureName,
    softwareId: session.softwareId || "danang-motcua",
    hasFee: session.hasFee !== undefined ? session.hasFee : true,
    resultIsDocument: session.resultIsDocument !== undefined ? session.resultIsDocument : true,
    mainFlow: Array.isArray(session.mainFlow) ? session.mainFlow : null,
    workingDayLimit: session.workingDayLimit || 5,
    targetDays: session.targetDays || 5,
    serviceUrl: session.serviceUrl || window.location.href,
    urlPattern: session.urlPattern || (origin + pathname),
    servicePath: session.servicePath || pathname,
    serviceOrigin: session.serviceOrigin || origin,
    dossierColIndex: session.dossierColIndex,
    steps: session.steps || [],
  };
  currentRecordedSteps = session.steps || [];
  attachRecorderListeners();
  renderTopRecordingBanner();
}

function attachRecorderListeners() {
  document.removeEventListener("click", handleRecorderClick, true);
  document.removeEventListener("mouseup", handleRecorderSelection, true);
  document.removeEventListener("mousemove", handlePickerHover, true);
  window.removeEventListener("keydown", handleRecorderShortcut, true);
  document.addEventListener("click", handleRecorderClick, true);
  document.addEventListener("mouseup", handleRecorderSelection, true);
  document.addEventListener("mousemove", handlePickerHover, true);
  window.addEventListener("keydown", handleRecorderShortcut, true);
}

function detachRecorderListeners() {
  document.removeEventListener("click", handleRecorderClick, true);
  document.removeEventListener("mouseup", handleRecorderSelection, true);
  document.removeEventListener("mousemove", handlePickerHover, true);
  window.removeEventListener("keydown", handleRecorderShortcut, true);
  removePickerHighlight();
}

function stopRecording() {
  isRecordingActive = false;
  isRecordingPaused = true;
  detachRecorderListeners();
  removeTopRecordingBanner();
  if (window.RecorderModal) {
    window.RecorderModal.removeClickToMapModal();
  }
  safeSendMessage({ action: "STOP_RECORDING" });
  return currentRecordedProcedure;
}

function handleRecorderShortcut(event) {
  if (!isRecordingActive || isModalCurrentlyOpen()) return;
  if (event.altKey && (event.key === "g" || event.key === "G" || event.code === "KeyG")) {
    event.preventDefault();
    event.stopPropagation();
    togglePauseRecording();
    return;
  }
  if ((event.key === "Escape" || event.keyCode === 27) && !isRecordingPaused) {
    event.preventDefault();
    togglePauseRecording(true);
  }
}

function removePickerHighlight() {
  const host = document.querySelector("#etx766-shadow-host");
  const box = host && host.shadowRoot
    ? host.shadowRoot.querySelector("#etx766-picker-highlight")
    : null;
  if (box) box.remove();
}

function handlePickerHover(event) {
  if (!isRecordingActive || isRecordingPaused || isModalCurrentlyOpen()) {
    removePickerHighlight();
    return;
  }
  if (isClickInsideExtension(event)) {
    removePickerHighlight();
    return;
  }
  const rawTarget = (event.composedPath && event.composedPath()[0]) || event.target;
  const target = findInteractiveTarget(rawTarget);
  if (!target || isNonWorkflowUIElement(target)) {
    removePickerHighlight();
    return;
  }
  const rect = target.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) {
    removePickerHighlight();
    return;
  }
  const root = window.UIOverlay && window.UIOverlay.ensureShadowRoot
    ? window.UIOverlay.ensureShadowRoot()
    : null;
  if (!root) return;
  let box = root.querySelector("#etx766-picker-highlight");
  if (!box) {
    box = document.createElement("div");
    box.id = "etx766-picker-highlight";
    box.style.cssText =
      "position:fixed;pointer-events:none;z-index:2147483644;" +
      "border:2px solid #dc2626;background:rgba(220,38,38,0.12);" +
      "border-radius:5px;box-sizing:border-box;transition:all 0.05s;";
    root.appendChild(box);
  }
  box.style.top = `${rect.top - 2}px`;
  box.style.left = `${rect.left - 2}px`;
  box.style.width = `${rect.width + 4}px`;
  box.style.height = `${rect.height + 4}px`;
}

function buildTopBannerHtml(code, colText, stepCount) {
  const pauseText = isRecordingPaused ? "🎯 Chấm 1 nút (Alt+G)" : "⏸ Hủy chấm";
  const pauseBg = isRecordingPaused ? "#dc2626" : "#d97706";
  const statusLabel = isRecordingPaused
    ? `<span style="color:#4ade80;font-weight:800;">🟢 TỰ DO:</span>`
    : `<span style="color:#f87171;font-weight:800;">🎯 CHỌN NÚT:</span>`;

  return `
    ${statusLabel}
    <strong style="color:#38bdf8;">${code}</strong>
    <span id="etx-banner-count" style="background:#334155;padding:2px 8px;` +
      `border-radius:10px;font-size:11px;">${stepCount} bước</span>
    <span id="etx-banner-dossier" style="background:#0284c7;color:#fff;` +
      `padding:2px 8px;border-radius:10px;font-size:11px;">${colText}</span>
    <button id="etx-banner-pause" style="background:${pauseBg};color:#fff;` +
      `border:none;padding:5px 12px;border-radius:14px;cursor:pointer;` +
      `font-weight:bold;font-size:11.5px;">${pauseText}</button>
    <button id="etx-banner-finish" style="background:#10b981;color:#fff;` +
      `border:none;padding:5px 12px;border-radius:14px;cursor:pointer;` +
      `font-weight:bold;font-size:11.5px;">⏹ Hoàn thành</button>
    <button id="etx-banner-cancel" style="background:#475569;color:#fff;` +
      `border:none;padding:5px 10px;border-radius:14px;cursor:pointer;` +
      `font-size:11px;">❌ Hủy</button>
  `;
}

function togglePauseRecording(forceState, opts = {}) {
  isRecordingPaused = forceState !== undefined ? forceState : !isRecordingPaused;
  if (isRecordingPaused) removePickerHighlight();
  const pausedSnapshot = isRecordingPaused;
  const updateTs = Date.now();
  lastLocalPauseUpdateAt = updateTs;
  renderTopRecordingBanner();
  safeSendMessage({
    action: "SET_RECORDING_PAUSED",
    isPaused: pausedSnapshot,
    pauseUpdatedAt: updateTs,
    updatedByFrame: RECORDER_FRAME_ID,
  });
  if (!opts.silent && window === window.top && window.UIOverlay) {
    const msg = isRecordingPaused
      ? "🟢 Đã về chế độ Tự do. Bạn có thể lướt web & mở menu bình thường!"
      : "🎯 Hãy bấm vào đúng nút chuyển trạng thái cần gán (nhấn Esc để hủy)!";
    window.UIOverlay.showNotificationToast(msg);
  }
}

function renderTopRecordingBanner() {
  if (window !== window.top) return;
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
  const bannerHtml = buildTopBannerHtml(
    code, colText, currentRecordedSteps.length
  );
  if (window.UIOverlay && typeof window.UIOverlay.setSafeHtml === "function") {
    window.UIOverlay.setSafeHtml(banner, bannerHtml);
  } else {
    banner.innerHTML = bannerHtml;
  }
  const pauseBtn = banner.querySelector("#etx-banner-pause");
  if (pauseBtn) {
    pauseBtn.onclick = () => togglePauseRecording();
  }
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
  return path.some((n) => {
    if (!n) return false;
    if (n.id === "etx766-shadow-host" || n.id === "etx766-top-banner") {
      return true;
    }
    return typeof n.className === "string" && n.className.includes("etx766");
  });
}

function closestAcrossShadow(el, selector) {
  let curr = el;
  while (curr) {
    if (typeof curr.closest === "function") {
      const match = curr.closest(selector);
      if (match) return match;
    }
    const root = typeof curr.getRootNode === "function" ? curr.getRootNode() : null;
    curr = root && root.host ? root.host : null;
  }
  return null;
}

function findInteractiveTarget(el) {
  if (!el) return null;
  // Ưu tiên thẻ ngữ nghĩa chuẩn (a, button, role...) trước để không bắt nhầm span.btn-* bên trong thẻ a/button
  const semantic = closestAcrossShadow(
    el,
    "button, a, [role='button'], [role='link'], [role='tab'], " +
    "[role='menuitem'], [role='option'], input[type='button'], input[type='submit']"
  );
  if (semantic) return semantic;

  const framework = closestAcrossShadow(
    el,
    ".ant-btn, .ant-tabs-tab, .ant-dropdown-menu-item, .ant-menu-item, " +
    ".dropdown-item, .el-button, .v-btn, .mat-button, .btn, " +
    "[class*='btn-'], [class*='action'], [onclick], [tabindex]"
  );
  if (framework) return framework;

  // Fallback: kiểm tra phần tử có thuộc tính title/aria-label, custom element hoặc cursor: pointer
  let curr = el;
  let depth = 0;
  while (curr && curr !== document.body && curr !== document.documentElement && depth < 6) {
    if (curr.nodeType === 1) {
      const tag = curr.tagName.toLowerCase();
      if (tag === "table" || tag === "tbody" || tag === "tr" || tag === "form") {
        break;
      }
      const style = window.getComputedStyle(curr);
      const hasTooltip = curr.getAttribute("title") || curr.getAttribute("aria-label") ||
        curr.getAttribute("data-original-title") || curr.getAttribute("data-bs-original-title");
      const textLen = (curr.innerText || "").trim().length;
      if ((style && style.cursor === "pointer" && textLen <= 200 && !curr.querySelector("table")) ||
          (hasTooltip && textLen <= 120 && ["span", "i", "svg", "img", "li", "div"].includes(tag))) {
        return curr;
      }
    }
    if (curr.parentElement) {
      curr = curr.parentElement;
    } else {
      const root = typeof curr.getRootNode === "function" ? curr.getRootNode() : null;
      curr = root && root.host ? root.host : null;
    }
    depth++;
  }
  return null;
}

function isIconGlyphOnly(str) {
  if (!str) return true;
  const trimmed = str.trim();
  if (trimmed.length === 0) return true;
  // Ký tự icon font (Private Use Area) hoặc 1 ký tự biểu tượng đơn lẻ
  if (trimmed.length === 1) {
    const code = trimmed.charCodeAt(0);
    if (code >= 0xE000 && code <= 0xF8FF) return true;
    if (!/[a-zA-Z0-9\u00C0-\u1EF9]/.test(trimmed)) return true;
  }
  return false;
}

function getElementTooltip(el) {
  if (!el || typeof el.getAttribute !== "function") return "";
  return (
    el.value ||
    el.getAttribute("title") ||
    el.getAttribute("aria-label") ||
    el.getAttribute("data-original-title") ||
    el.getAttribute("data-bs-original-title") ||
    el.getAttribute("alt") ||
    ""
  ).trim();
}

function extractTargetText(el, rawEl) {
  let direct = "";
  for (const node of el.childNodes) {
    if (node.nodeType === Node.TEXT_NODE) direct += node.textContent;
  }
  direct = direct.replace(/\s+/g, " ").trim();
  if (direct && !isIconGlyphOnly(direct) && direct.length >= 2) {
    return direct.slice(0, 50);
  }

  const full = (el.innerText || el.textContent || "")
    .replace(/\s+/g, " ").trim();
  if (full && !isIconGlyphOnly(full)) {
    const firstLine = full.split(/[\r\n]+/)[0].trim();
    if (firstLine && firstLine.length <= 50) return firstLine;
    return full.slice(0, 45);
  }

  // Fallback cho nút icon: tìm title / aria-label trên target, rawTarget, hoặc thẻ con
  const elTip = getElementTooltip(el);
  if (elTip) return elTip.slice(0, 50);

  if (rawEl && rawEl !== el) {
    const rawTip = getElementTooltip(rawEl);
    if (rawTip) return rawTip.slice(0, 50);
  }

  if (el.querySelector) {
    const tippedChild = el.querySelector("[title], [aria-label], [data-original-title], img[alt]");
    if (tippedChild) {
      const childTip = getElementTooltip(tippedChild);
      if (childTip) return childTip.slice(0, 50);
    }
  }

  if (full) return full.slice(0, 50);
  return (el.tagName ? el.tagName.toLowerCase() : "button").slice(0, 50);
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

function guessNextFlowStatus() {
  const flow = (currentRecordedProcedure &&
    Array.isArray(currentRecordedProcedure.mainFlow) &&
    currentRecordedProcedure.mainFlow.length > 0)
    ? currentRecordedProcedure.mainFlow
    : [1, 2, 4, 9, 10];
  const recordedSet = new Set(
    (currentRecordedSteps || []).map((s) => Number(s.statusCode))
  );
  const candidates = flow.filter((c) => c !== 1);
  const next = candidates.find((c) => !recordedSet.has(Number(c)));
  return next || 2;
}

function guessStatusFromText(text) {
  const lower = (text || "").toLowerCase();
  if (lower.includes("dừng xử lý") || lower.includes("từ chối xử lý")) return 8;
  if (lower.includes("không tiếp nhận") || lower.includes("từ chối")) return 3;
  if (lower.includes("bổ sung")) return 5;
  if (lower.includes("thanh toán") || lower.includes("lệ phí") ||
      lower.includes("thu phí") || lower.includes("nvtc")) return 6;
  if (lower.includes("rút hồ sơ") || lower.includes("xin rút")) return 7;
  if (lower.includes("đã xử lý xong") || lower.includes("chờ trả") ||
      lower.includes("hoàn thành")) return 9;
  if (lower.includes("trả kết quả") || lower.includes("kết thúc")) return 10;
  if (lower.includes("chờ tiếp nhận") || lower.includes("mới đăng ký")) return 1;
  if (lower.includes("tiếp nhận") || lower.includes("danh tính số")) return 2;
  if (lower.includes("thụ lý") || lower.includes("đang xử lý") ||
      lower.includes("chuyển xử lý")) return 4;
  return guessNextFlowStatus();
}

function isModalCurrentlyOpen() {
  const hosts = document.querySelectorAll("#etx766-shadow-host");
  for (const host of hosts) {
    if (host.shadowRoot &&
        host.shadowRoot.querySelector(".etx766-overlay-backdrop")) {
      return true;
    }
  }
  return false;
}

function prepareClickActionData(target, text, rawTarget) {
  return {
    name: text,
    targetText: text,
    targetTag: target.tagName.toLowerCase(),
    selector: buildRobustSelector(target, text),
    isTableRow: !!target.closest("tr, .ant-table-row"),
    guessedStatus: guessStatusFromText(text),
    mainFlow: (currentRecordedProcedure && currentRecordedProcedure.mainFlow) || null,
    targetElement: target,
    rawTarget: rawTarget,
  };
}

function isNonWorkflowUIElement(el) {
  if (!el || typeof el.closest !== "function") return false;
  return !!el.closest(
    ".slick-slide, .slick-arrow, .slick-dots, .slick-track, .slick-list, " +
    ".owl-item, .owl-nav, .owl-dots, " +
    ".swiper-slide, .swiper-button-prev, .swiper-button-next, " +
    ".swiper-pagination, .carousel-item, .carousel-indicators, " +
    ".carousel-control-prev, .carousel-control-next, " +
    ".slider, .carousel"
  );
}

function handleRecorderClick(event) {
  if (!isRecordingActive || isRecordingPaused ||
      isExecutingBypassedClick || window.__ETX766_BYPASS_CLICK__ ||
      isClickInsideExtension(event) || isModalCurrentlyOpen()) {
    return;
  }
  const sel = window.getSelection();
  if (sel && !sel.isCollapsed && sel.toString().trim().length > 0) {
    return;
  }
  const rawTarget = (event.composedPath && event.composedPath()[0]) || event.target;
  const target = findInteractiveTarget(rawTarget);
  if (!target) return;
  if (isNonWorkflowUIElement(target) || isNonWorkflowUIElement(rawTarget)) {
    return;
  }
  const text = extractTargetText(target, rawTarget);
  if (!text || isDropdownOpener(target, text)) return;

  event.preventDefault();
  event.stopPropagation();
  event.stopImmediatePropagation();

  showClickToMapModal(prepareClickActionData(target, text, rawTarget));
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

function setRecordedSteps(steps) {
  currentRecordedSteps = steps || [];
  if (currentRecordedProcedure) {
    currentRecordedProcedure.steps = currentRecordedSteps;
  }
  updateBannerStepCount();
}

function commitStepFromValues(actionData, vals) {
  const customName = (vals && vals.actionName) || actionData.name || actionData.targetText;
  const step = {
    order: currentRecordedSteps.length + 1,
    actionName: customName,
    statusCode: vals.statusCode || 2,
    targetText: actionData.targetText || actionData.name,
    targetTag: actionData.targetTag || "button",
    selector: actionData.selector,
    pageUrl: window.location.origin + window.location.pathname,
    pageOrigin: window.location.origin,
    isTableRow: !!actionData.isTableRow,
    requiresScan: vals.requiresScan || false,
    requiresSignedResult: vals.requiresSignedResult || false,
    blockSecondSupplement: vals.blockSecondSupplement || false,
    dryRunOnly: !!(vals && vals.dryRunOnly),
  };
  currentRecordedSteps.push(step);
  currentRecordedProcedure.steps = currentRecordedSteps;
  safeStorageSet({
    ETX_766_RECORDING_SESSION: {
      isActive: true,
      isPaused: isRecordingPaused,
      pauseUpdatedAt: lastLocalPauseUpdateAt,
      updatedByFrame: RECORDER_FRAME_ID,
      procedureCode: currentRecordedProcedure.procedureCode,
      procedureName: currentRecordedProcedure.procedureName,
      softwareId: currentRecordedProcedure.softwareId,
      hasFee: currentRecordedProcedure.hasFee,
      resultIsDocument: currentRecordedProcedure.resultIsDocument,
      mainFlow: currentRecordedProcedure.mainFlow,
      workingDayLimit: currentRecordedProcedure.workingDayLimit,
      targetDays: currentRecordedProcedure.targetDays,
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
  removePickerHighlight();
  window.RecorderModal.showClickToMapModal(
    actionData,
    (vals) => {
      togglePauseRecording(true, { silent: true });
      commitStepFromValues(actionData, vals);
      if (vals && vals.dryRunOnly) {
        if (window.UIOverlay) {
          const stepName = vals.actionName || actionData.targetText;
          window.UIOverlay.showNotificationToast(
            `🔒 Đã lưu nút "${stepName}" (Mã ${vals.statusCode}) — KHÔNG bấm thật!`
          );
        }
        return;
      }
      executeBypassedClick(actionData);
    },
    () => {
      togglePauseRecording(true, { silent: true });
    }
  );
}

function finishAndDownloadWorkflow() {
  currentRecordedProcedure.steps = currentRecordedSteps;
  if (!isExtensionContextValid()) {
    triggerDownloadJson(currentRecordedProcedure);
    stopRecording();
    return;
  }
  safeSendMessage(
    { action: "SAVE_WORKFLOW", workflow: currentRecordedProcedure },
    () => {
      triggerDownloadJson(currentRecordedProcedure);
      stopRecording();
    }
  );
}

function triggerDownloadJson(workflow) {
  const payload = typeof window.convertToStandard766Payload === "function"
    ? window.convertToStandard766Payload({ [workflow.procedureCode || "766"]: workflow })
    : workflow;
  const jsonStr = JSON.stringify(payload, null, 2);
  const blob = new Blob([jsonStr], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `kich-ban-766-${workflow.procedureCode || "standard"}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  alert(`🎉 Đã lưu kịch bản ${workflow.procedureCode} ` +
    `(${workflow.steps.length} bước) và tải xuống file JSON chuẩn 766!`);
}

function removeTopRecordingBanner() {
  const root = window.UIOverlay.ensureShadowRoot();
  const banner = root.querySelector("#etx766-top-banner");
  if (banner) banner.remove();
}

if (typeof window !== "undefined") {
  window.__ETX766_RECORDER_CLEANUP__ = () => {
    isRecordingActive = false;
    isRecordingPaused = true;
    detachRecorderListeners();
  };
  window.WorkflowRecorder = {
    isRecording,
    isPaused: () => isRecordingPaused,
    togglePauseRecording,
    startRecording,
    stopRecording,
    setRecordedSteps,
    checkAndResumeSession,
    renderTopRecordingBanner,
    removeTopRecordingBanner,
    finishAndDownloadWorkflow,
  };
}

if (chrome && chrome.storage && chrome.storage.onChanged) {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || !changes.ETX_766_RECORDING_SESSION) return;
    const session = changes.ETX_766_RECORDING_SESSION.newValue;
    if (!session || !session.isActive) {
      if (isRecordingActive) {
        isRecordingActive = false;
        isRecordingPaused = true;
        detachRecorderListeners();
        removeTopRecordingBanner();
        if (window.RecorderModal) {
          window.RecorderModal.removeClickToMapModal();
        }
      }
      return;
    }
    if (!isRecordingActive) {
      resumeRecording(session);
      return;
    }
    if (session.updatedByFrame !== RECORDER_FRAME_ID &&
        typeof session.isPaused === "boolean" &&
        (!session.pauseUpdatedAt || session.pauseUpdatedAt >= lastLocalPauseUpdateAt)) {
      isRecordingPaused = !!session.isPaused;
      if (isRecordingPaused) removePickerHighlight();
    }
    if (Array.isArray(session.steps)) {
      currentRecordedSteps = session.steps;
      if (currentRecordedProcedure) {
        currentRecordedProcedure.steps = currentRecordedSteps;
      }
      updateBannerStepCount();
    }
    renderTopRecordingBanner();
  });
}

checkAndResumeSession();
