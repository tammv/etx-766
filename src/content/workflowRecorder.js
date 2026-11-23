// Workflow Recorder with prominent Click-to-Map Modal and guaranteed download

let isRecordingActive = false;
let isBypassingRecorder = false;
let currentRecordedProcedure = null;
let currentRecordedSteps = [];

function executeBypassedClick(el) {
  if (!el) return;
  isBypassingRecorder = true;
  setTimeout(() => {
    try {
      if (typeof el.click === "function") {
        el.click();
      } else {
        const evt = new MouseEvent("click", {
          bubbles: true,
          cancelable: true,
          view: window,
        });
        el.dispatchEvent(evt);
      }
    } catch (err) {
      console.warn("Could not replay click:", err);
    } finally {
      setTimeout(() => {
        isBypassingRecorder = false;
      }, 150);
    }
  }, 30);
}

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
  document.addEventListener("click", handleRecorderClick, true);
  renderTopRecordingBanner();
}

function resumeRecording(session) {
  isRecordingActive = true;
  currentRecordedProcedure = {
    procedureCode: session.procedureCode,
    procedureName: session.procedureName,
    steps: session.steps || [],
  };
  currentRecordedSteps = session.steps || [];
  document.addEventListener("click", handleRecorderClick, true);
  renderTopRecordingBanner();
}

function stopRecording() {
  isRecordingActive = false;
  document.removeEventListener("click", handleRecorderClick, true);
  removeTopRecordingBanner();
  removeClickToMapModal();
  chrome.runtime.sendMessage({ action: "STOP_RECORDING" });
  return currentRecordedProcedure;
}

function renderTopRecordingBanner() {
  const root = window.UIOverlay.ensureShadowRoot();
  removeTopRecordingBanner();

  const code = (currentRecordedProcedure &&
    currentRecordedProcedure.procedureCode) || "766";
  const banner = document.createElement("div");
  banner.id = "etx766-top-banner";
  banner.style = "position:fixed;top:10px;left:50%;transform:translateX(-50%);" +
    "background:#0f172a;color:#fff;padding:8px 18px;border-radius:24px;" +
    "box-shadow:0 6px 20px rgba(0,0,0,0.35);z-index:2147483645;display:flex;" +
    "align-items:center;gap:12px;font-size:12.5px;" +
    "font-family:-apple-system,BlinkMacSystemFont,sans-serif;pointer-events:auto;";
  banner.innerHTML = `
    <span style="color:#ef4444;font-weight:800;">🔴 ĐANG GHI NHẬN:</span>
    <strong style="color:#38bdf8;">${code}</strong>
    <span id="etx-banner-count" style="background:#334155;padding:2px 8px;border-radius:10px;font-size:11px;">${currentRecordedSteps.length} bước đã gán</span>
    <span style="color:#fde047;font-size:11.5px;">(Click nút trên web để gán mã)</span>
    <button id="etx-banner-finish" style="background:#10b981;color:#fff;border:none;padding:5px 12px;border-radius:14px;cursor:pointer;font-weight:bold;font-size:11.5px;">⏹ Hoàn thành & Tải JSON</button>
    <button id="etx-banner-cancel" style="background:#475569;color:#fff;border:none;padding:5px 10px;border-radius:14px;cursor:pointer;font-size:11px;">❌ Hủy</button>
  `;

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
    if (node.nodeType === Node.TEXT_NODE) {
      direct += node.textContent;
    }
  }
  direct = direct.replace(/\s+/g, " ").trim();
  if (direct && direct.length >= 2) return direct.slice(0, 50);

  const full = (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim();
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
  if (el.id && !el.id.includes(":") && !el.id.startsWith("rc-")) {
    return `#${el.id}`;
  }
  const tag = el.tagName.toLowerCase();
  const title = el.getAttribute("title");
  if (title) return `${tag}[title="${title}"]`;
  const aria = el.getAttribute("aria-label");
  if (aria) return `${tag}[aria-label="${aria}"]`;

  const isRow = !!el.closest("tr, .ant-table-row, .el-table__row");
  if (isRow) {
    return text ? `tr ${tag}:contains("${text}")` : `tr ${tag}`;
  }
  if (text) return `${tag}:contains("${text}")`;

  if (el.className && typeof el.className === "string") {
    const clsList = el.className.trim().split(/\s+/)
      .filter((c) => !c.includes("hover") && !c.includes("active"));
    if (clsList.length > 0) return `${tag}.${clsList.slice(0, 2).join(".")}`;
  }
  return tag;
}

function isDropdownOpener(el, text) {
  if (!el) return false;
  const trigger = el.closest(
    ".ant-dropdown-trigger, .ant-select-selector, .ant-select, " +
    ".dropdown-toggle, [aria-haspopup='true'], [aria-haspopup='menu'], " +
    "[aria-haspopup='listbox'], .ant-menu-submenu-title"
  );
  if (trigger) return true;

  const clean = text ? text.trim() : "";
  if (clean === "..." || clean === "⋮" || clean === "⋯" || clean === "ellipsis") {
    return true;
  }
  if (el.querySelector && el.querySelector(".anticon-ellipsis, .anticon-more")) {
    return true;
  }
  return false;
}

function handleRecorderClick(event) {
  if (!isRecordingActive || isBypassingRecorder) return;

  const root = window.UIOverlay.ensureShadowRoot();
  if (root.querySelector("#etx766-map-modal")) {
    return;
  }
  if (isClickInsideExtension(event)) return;

  const rawEl = event.target;
  const targetEl = findInteractiveTarget(rawEl);
  const text = extractTargetText(targetEl);
  if (!text) return;

  if (isDropdownOpener(targetEl, text)) {
    return;
  }

  event.preventDefault();
  event.stopPropagation();

  const tag = targetEl.tagName.toLowerCase();
  const isRow = !!targetEl.closest("tr, .ant-table-row, .el-table__row");
  const robustSel = buildRobustSelector(targetEl, text);

  const actionData = {
    name: text,
    targetText: text,
    targetTag: tag,
    targetElement: targetEl,
    selector: robustSel,
    isTableRow: isRow,
    suggestedStatus: guessStatusFromText(text),
  };

  showClickToMapModal(actionData);
}

function guessStatusFromText(text) {
  const lower = text.toLowerCase();
  for (const [key, code] of Object.entries(window.ACTION_MAP_TO_STATUS || {})) {
    if (lower.includes(key)) return code;
  }
  return 2;
}

function renderPreflightCheckboxes(statusCode, showAll) {
  const checks = [
    {
      id: "etx-chk-scan",
      label: "Bắt buộc có tệp scan giấy tờ đầu vào (Số hóa - 22đ)",
      codes: [2],
      defaultChecked: statusCode === 2,
    },
    {
      id: "etx-chk-auth",
      label: "Bắt buộc xác thực danh tính số / CCCD qua CSDL dân cư",
      codes: [2],
      defaultChecked: statusCode === 2,
    },
    {
      id: "etx-chk-receipt",
      label: "Bắt buộc in & ký số Phiếu tiếp nhận và hẹn trả",
      codes: [2],
      defaultChecked: false,
    },
    {
      id: "etx-chk-supp",
      label: "Chốt chặn bổ sung lần 2 (Chỉ bổ sung DUY NHẤT 1 lần)",
      codes: [5],
      defaultChecked: statusCode === 5,
    },
    {
      id: "etx-chk-notice",
      label: "Bắt buộc đính kèm văn bản thông báo hướng dẫn bổ sung",
      codes: [5],
      defaultChecked: statusCode === 5,
    },
    {
      id: "etx-chk-pay",
      label: "Bắt buộc chọn thanh toán trực tuyến Cổng DVCQG (10đ)",
      codes: [6],
      defaultChecked: statusCode === 6,
    },
    {
      id: "etx-chk-sign",
      label: "Bắt buộc có file PDF kết quả ký số Lãnh đạo (22đ)",
      codes: [10],
      defaultChecked: statusCode === 10,
    },
    {
      id: "etx-chk-archive",
      label: "Bắt buộc lưu vào Kho dữ liệu điện tử (Tái sử dụng số hóa)",
      codes: [10],
      defaultChecked: statusCode === 10,
    },
    {
      id: "etx-chk-cutoff",
      label: "Kiểm soát mốc 15h00 (Nộp sau 15h tính ngày hôm sau)",
      codes: [1, 2],
      defaultChecked: false,
    },
  ];

  const visible = showAll ? checks : checks.filter((c) => c.codes.includes(statusCode));
  const list = visible.length > 0 ? visible : checks;

  return list.map((c) => `
    <label style="display:flex;align-items:flex-start;gap:6px;cursor:pointer;line-height:1.35;">
      <input type="checkbox" id="${c.id}" ${c.defaultChecked ? "checked" : ""} style="margin-top:2px;cursor:pointer;" />
      <span>${c.label}</span>
    </label>
  `).join("");
}

function showClickToMapModal(actionData) {
  removeClickToMapModal();
  const root = window.UIOverlay.ensureShadowRoot();
  window.UIOverlay.setHostPointerEvents(true);

  let showAllChecks = false;
  let currentStatus = actionData.suggestedStatus || 2;

  const backdrop = document.createElement("div");
  backdrop.id = "etx766-map-modal";
  backdrop.className = "etx766-overlay-backdrop";
  backdrop.innerHTML = `
    <div class="etx766-modal-card" style="width:500px;">
      <div class="etx766-modal-header" style="background:#003366;">
        <h3 style="margin:0;font-size:14.5px;">📌 GÁN MÃ TRẠNG THÁI 766 CHO THAO TÁC</h3>
        <span id="etx-close-map-btn" style="cursor:pointer;font-size:20px;line-height:1;">&times;</span>
      </div>
      <div class="etx766-modal-body">
        <div style="background:#f1f5f9;padding:10px;border-radius:6px;margin-bottom:12px;">
          <span style="font-size:11px;color:#64748b;display:block;">Phần tử bạn vừa click:</span>
          <strong style="font-size:14px;color:#003366;">"${actionData.name}"</strong>
        </div>
        <div style="margin-bottom:12px;">
          <label style="font-weight:600;display:block;margin-bottom:4px;">Ánh xạ vào Mã trạng thái (1 - 10):</label>
          <select id="etx-map-select-status" style="width:100%;padding:8px;border-radius:6px;border:1px solid #cbd5e1;font-size:13px;cursor:pointer;">
            <option value="2" ${currentStatus === 2 ? "selected" : ""}>Mã 2 - Được tiếp nhận (Bắt đầu tính giờ 766)</option>
            <option value="3" ${currentStatus === 3 ? "selected" : ""}>Mã 3 - Không được tiếp nhận (Từ chối ban đầu)</option>
            <option value="4" ${currentStatus === 4 ? "selected" : ""}>Mã 4 - Đang xử lý (Chuyên môn thẩm định)</option>
            <option value="5" ${currentStatus === 5 ? "selected" : ""}>Mã 5 - Yêu cầu bổ sung (Duy nhất 1 lần)</option>
            <option value="6" ${currentStatus === 6 ? "selected" : ""}>Mã 6 - Yêu cầu nghĩa vụ tài chính</option>
            <option value="7" ${currentStatus === 7 ? "selected" : ""}>Mã 7 - Yêu cầu rút hồ sơ</option>
            <option value="8" ${currentStatus === 8 ? "selected" : ""}>Mã 8 - Từ chối xử lý</option>
            <option value="9" ${currentStatus === 9 ? "selected" : ""}>Mã 9 - Đã xử lý xong (Chốt giờ tiến độ)</option>
            <option value="10" ${currentStatus === 10 ? "selected" : ""}>Mã 10 - Đã trả kết quả (Kết thúc quy trình)</option>
          </select>
        </div>
        <div style="background:#fffbeb;border:1px solid #fde68a;padding:10px;border-radius:6px;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
            <strong style="font-size:12px;color:#92400e;">Điều kiện tiền kiểm 766 áp dụng:</strong>
            <span id="etx-btn-toggle-all-checks" style="font-size:11px;color:#0284c7;cursor:pointer;font-weight:600;">+ Xem tất cả</span>
          </div>
          <div id="etx-checks-container" style="font-size:12px;display:flex;flex-direction:column;gap:5px;">
            ${renderPreflightCheckboxes(currentStatus, false)}
          </div>
        </div>
      </div>
      <div class="etx766-modal-footer">
        <button id="etx-btn-skip-modal" class="etx766-btn-secondary">Bỏ qua click này</button>
        <button id="etx-btn-save-step-modal" class="etx766-btn-primary">➕ Xác nhận Lưu bước này</button>
      </div>
    </div>
  `;

  const selectStatus = backdrop.querySelector("#etx-map-select-status");
  const checksContainer = backdrop.querySelector("#etx-checks-container");
  const toggleBtn = backdrop.querySelector("#etx-btn-toggle-all-checks");

  selectStatus.onchange = () => {
    currentStatus = parseInt(selectStatus.value, 10);
    checksContainer.innerHTML = renderPreflightCheckboxes(currentStatus, showAllChecks);
  };

  toggleBtn.onclick = () => {
    showAllChecks = !showAllChecks;
    toggleBtn.innerText = showAllChecks ? "- Thu gọn" : "+ Xem tất cả";
    checksContainer.innerHTML = renderPreflightCheckboxes(currentStatus, showAllChecks);
  };

  backdrop.querySelector("#etx-close-map-btn").onclick = () => {
    removeClickToMapModal();
  };

  backdrop.querySelector("#etx-btn-skip-modal").onclick = () => {
    removeClickToMapModal();
    if (actionData.targetElement) {
      executeBypassedClick(actionData.targetElement);
    }
  };

  backdrop.querySelector("#etx-btn-save-step-modal").onclick = () => {
    commitStepFromModal(actionData, backdrop);
    if (actionData.targetElement) {
      executeBypassedClick(actionData.targetElement);
    }
  };

  root.appendChild(backdrop);
}

function commitStepFromModal(actionData, modalBackdrop) {
  const root = window.UIOverlay.ensureShadowRoot();
  const select = modalBackdrop.querySelector("#etx-map-select-status");
  const statusCode = select ? parseInt(select.value, 10) : 2;

  const isChecked = (id) => {
    const el = modalBackdrop.querySelector(id);
    return el ? el.checked : false;
  };

  const step = {
    order: currentRecordedSteps.length + 1,
    actionName: actionData.name,
    statusCode: statusCode,
    targetText: actionData.targetText || actionData.name,
    targetTag: actionData.targetTag || "button",
    selector: actionData.selector,
    isTableRow: !!actionData.isTableRow,
    // Comprehensive 766 conditions
    requiresScan: isChecked("#etx-chk-scan"),
    requiresCitizenAuth: isChecked("#etx-chk-auth"),
    requiresSignedReceipt: isChecked("#etx-chk-receipt"),
    blockSecondSupplement: isChecked("#etx-chk-supp"),
    requiresSupplementNotice: isChecked("#etx-chk-notice"),
    requiresOnlinePayment: isChecked("#etx-chk-pay"),
    requiresSignedResult: isChecked("#etx-chk-sign"),
    requiresArchiveStorage: isChecked("#etx-chk-archive"),
    checkCutoffTime: isChecked("#etx-chk-cutoff"),
  };
  currentRecordedSteps.push(step);
  currentRecordedProcedure.steps = currentRecordedSteps;

  chrome.storage.local.set({
    ETX_766_RECORDING_SESSION: {
      isActive: true,
      procedureCode: currentRecordedProcedure.procedureCode,
      procedureName: currentRecordedProcedure.procedureName,
      steps: currentRecordedSteps,
    },
  });

  const bannerCount = root.querySelector("#etx-banner-count");
  if (bannerCount) {
    bannerCount.innerText = `${currentRecordedSteps.length} bước đã gán`;
  }
  removeClickToMapModal();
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
  alert(`🎉 Đã lưu thành công kịch bản ${workflow.procedureCode} (${workflow.steps.length} bước) và tải xuống file JSON!`);
}

function removeTopRecordingBanner() {
  const root = window.UIOverlay.ensureShadowRoot();
  const banner = root.querySelector("#etx766-top-banner");
  if (banner) banner.remove();
}

function removeClickToMapModal() {
  const root = window.UIOverlay.ensureShadowRoot();
  const modal = root.querySelector("#etx766-map-modal");
  if (modal) modal.remove();
  if (window.UIOverlay && window.UIOverlay.setHostPointerEvents) {
    window.UIOverlay.setHostPointerEvents(false);
  }
}

function initStorageSync() {
  if (chrome && chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes.ETX_766_RECORDING_SESSION) {
        const s = changes.ETX_766_RECORDING_SESSION.newValue;
        if (s && s.isActive && !isRecordingActive) {
          resumeRecording(s);
        } else if ((!s || !s.isActive) && isRecordingActive) {
          stopRecording();
        }
      }
    });
  }
}

if (typeof window !== "undefined") {
  window.WorkflowRecorder = {
    startRecording,
    stopRecording,
    checkAndResumeSession,
    finishAndDownloadWorkflow,
    isRecording: () => isRecordingActive,
  };
  checkAndResumeSession();
  initStorageSync();
}
