// Recorder Modal - Mapping actions to 10-state 766 workflow

let activeMappingBackdrop = null;
let activeKeyHandler = null;

function getPreflightCheckList(statusCode) {
  return [
    {
      id: "chk-req-scan",
      label: "Bắt buộc có tệp scan giấy tờ đầu vào (Mã 2)",
      relevantStatus: [2],
      defaultChecked: statusCode === 2,
    },
    {
      id: "chk-req-signed",
      label: "Bắt buộc có file PDF kết quả ký số Lãnh đạo (Mã 10)",
      relevantStatus: [10],
      defaultChecked: statusCode === 10,
    },
    {
      id: "chk-block-second-supp",
      label: "Chặn cảnh báo nếu bổ sung từ lần 2 (Mã 5)",
      relevantStatus: [5],
      defaultChecked: statusCode === 5,
    },
  ];
}

function renderPreflightCheckboxes(statusCode, showAll) {
  const allChecks = getPreflightCheckList(statusCode);
  const visible = showAll
    ? allChecks
    : allChecks.filter((c) => c.relevantStatus.includes(statusCode));
  if (visible.length === 0) {
    return `<div style="color:#64748b;font-style:italic;">` +
      `Không có tiền kiểm bắt buộc cho trạng thái này.</div>`;
  }
  return visible.map((c) => `
    <label style="display:flex;align-items:flex-start;gap:6px;` +
      `margin-bottom:6px;cursor:pointer;">
      <input type="checkbox" id="${c.id}" ` +
        `${c.defaultChecked ? "checked" : ""} style="margin-top:2px;" />
      <span>${c.label}</span>
    </label>
  `).join("");
}

function buildStatusOptionsHtml(currentStatus) {
  const options = [
    { val: 2, label: "Mã 2 - Được tiếp nhận (Bắt đầu tính giờ 766)" },
    { val: 3, label: "Mã 3 - Không tiếp nhận (Từ chối ngay)" },
    { val: 4, label: "Mã 4 - Đang giải quyết (Xử lý nghiệp vụ)" },
    { val: 5, label: "Mã 5 - Yêu cầu bổ sung giấy tờ (Chỉ 1 lần)" },
    { val: 6, label: "Mã 6 - Yêu cầu thực hiện NVTC / Phí, lệ phí" },
    { val: 7, label: "Mã 7 - Cho phép rút hồ sơ" },
    { val: 8, label: "Mã 8 - Dừng xử lý / Từ chối giải quyết" },
    { val: 9, label: "Mã 9 - Đã giải quyết xong (Chờ trả kết quả)" },
    { val: 10, label: "Mã 10 - Trả kết quả (Hoàn thành hồ sơ)" },
  ];
  return options.map((opt) => {
    const isSel = currentStatus === opt.val ? "selected" : "";
    return `<option value="${opt.val}" ${isSel}>${opt.label}</option>`;
  }).join("");
}

function buildTargetInfoHtml(targetText) {
  return `
    <div style="background:#f1f5f9;padding:10px;border-radius:6px;` +
      `margin-bottom:12px;">
      <span style="font-size:11px;color:#64748b;display:block;">` +
        `Phần tử bạn vừa click:</span>
      <strong style="font-size:14px;color:#003366;">"${targetText}"</strong>
    </div>
  `;
}

function buildPreflightBoxHtml(currentStatus, showAll) {
  const toggleText = showAll ? "Thu gọn" : "Xem tất cả";
  return `
    <div style="background:#fffbeb;border:1px solid #fde68a;padding:10px;` +
      `border-radius:6px;">
      <div style="display:flex;justify-content:space-between;` +
        `align-items:center;margin-bottom:6px;">
        <strong style="font-size:12px;color:#92400e;">` +
          `Điều kiện tiền kiểm bắt buộc:</strong>
        <span id="etx-btn-toggle-all-checks" style="font-size:11px;` +
          `color:#0284c7;cursor:pointer;text-decoration:underline;">` +
          `${toggleText}</span>
      </div>
      <div id="etx-checks-container" style="font-size:12px;color:#78350f;">
        ${renderPreflightCheckboxes(currentStatus, showAll)}
      </div>
    </div>
  `;
}

function buildModalFooterHtml() {
  return `
    <div class="etx766-modal-footer">
      <button id="etx-btn-skip-modal" class="etx766-btn-secondary" ` +
        `style="cursor:pointer;pointer-events:auto !important;">` +
        `Bỏ qua click này</button>
      <button id="etx-btn-save-step-modal" class="etx766-btn-primary" ` +
        `style="cursor:pointer;pointer-events:auto !important;">` +
        `➕ Xác nhận Lưu bước này</button>
    </div>
  `;
}

function buildMapModalHtml(actionData, currentStatus, showAll) {
  return `
    <div class="etx766-modal-card" ` +
      `style="width:480px;pointer-events:auto !important;">
      <div class="etx766-modal-header">
        <h3 style="margin:0;font-size:14px;">` +
          `📌 GÁN MÃ TRẠNG THÁI 766 CHO THAO TÁC</h3>
        <span id="etx-close-map-btn" style="cursor:pointer;font-size:22px;` +
          `padding:2px 8px;line-height:1;">&times;</span>
      </div>
      <div class="etx766-modal-body" style="padding:16px;">
        ${buildTargetInfoHtml(actionData.targetText)}
        <div style="margin-bottom:12px;">
          <label style="font-weight:600;display:block;margin-bottom:4px;">` +
            `Ánh xạ vào Mã trạng thái (1 - 10):</label>
          <select id="etx-map-select-status" style="width:100%;padding:7px;` +
            `border-radius:6px;border:1px solid #cbd5e1;font-size:13px;` +
            `cursor:pointer;pointer-events:auto !important;">
            ${buildStatusOptionsHtml(currentStatus)}
          </select>
        </div>
        ${buildPreflightBoxHtml(currentStatus, showAll)}
      </div>
      ${buildModalFooterHtml()}
    </div>
  `;
}

function removeClickToMapModal() {
  if (activeKeyHandler) {
    window.removeEventListener("keydown", activeKeyHandler, true);
    activeKeyHandler = null;
  }
  if (activeMappingBackdrop) {
    activeMappingBackdrop.remove();
    activeMappingBackdrop = null;
  }
  if (window.UIOverlay && window.UIOverlay.setHostPointerEvents) {
    window.UIOverlay.setHostPointerEvents(false);
  }
  const host = document.getElementById("etx766-shadow-host");
  if (host) host.style.pointerEvents = "none";
}

function collectPreflightValues(backdrop, statusCode) {
  const sc = backdrop.querySelector("#chk-req-scan");
  const sig = backdrop.querySelector("#chk-req-signed");
  const blk = backdrop.querySelector("#chk-block-second-supp");
  return {
    statusCode,
    requiresScan: sc ? sc.checked : false,
    requiresSignedResult: sig ? sig.checked : false,
    blockSecondSupplement: blk ? blk.checked : false,
  };
}

function setupSelectAndToggle(backdrop, state) {
  const sel = backdrop.querySelector("#etx-map-select-status");
  const box = backdrop.querySelector("#etx-checks-container");
  const tog = backdrop.querySelector("#etx-btn-toggle-all-checks");
  sel.onchange = () => {
    state.status = parseInt(sel.value, 10);
    box.innerHTML = renderPreflightCheckboxes(state.status, state.showAll);
  };
  tog.onclick = () => {
    state.showAll = !state.showAll;
    tog.innerText = state.showAll ? "Thu gọn" : "Xem tất cả";
    box.innerHTML = renderPreflightCheckboxes(state.status, state.showAll);
  };
}

function bindModalActionButtons(backdrop, closeOnly, skipAndPass, onSave, st) {
  const closeBtn = backdrop.querySelector("#etx-close-map-btn");
  if (closeBtn) closeBtn.onclick = closeOnly;

  const skipBtn = backdrop.querySelector("#etx-btn-skip-modal");
  if (skipBtn) skipBtn.onclick = skipAndPass;

  const saveBtn = backdrop.querySelector("#etx-btn-save-step-modal");
  if (saveBtn) {
    saveBtn.onclick = (e) => {
      if (e) {
        e.preventDefault();
        e.stopPropagation();
      }
      const vals = collectPreflightValues(backdrop, st.status);
      removeClickToMapModal();
      if (onSave) onSave(vals);
    };
  }
}

function setupEscapeKeyListener(closeOnly) {
  activeKeyHandler = (e) => {
    if (e.key === "Escape" || e.keyCode === 27) {
      closeOnly(e);
    }
  };
  window.addEventListener("keydown", activeKeyHandler, true);
}

function attachMapModalHandlers(backdrop, state, onSave, onSkip) {
  setupSelectAndToggle(backdrop, state);
  const closeOnly = (e) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    removeClickToMapModal();
  };
  const skipAndPass = (e) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    removeClickToMapModal();
    if (onSkip) onSkip(true);
  };

  bindModalActionButtons(backdrop, closeOnly, skipAndPass, onSave, state);
  backdrop.onclick = (e) => {
    if (e.target === backdrop) closeOnly(e);
  };
  setupEscapeKeyListener(closeOnly);
}

function showClickToMapModal(actionData, onSave, onSkip) {
  removeClickToMapModal();
  const root = window.UIOverlay.ensureShadowRoot();
  if (window.UIOverlay && window.UIOverlay.setHostPointerEvents) {
    window.UIOverlay.setHostPointerEvents(true);
  }
  const host = document.getElementById("etx766-shadow-host");
  if (host) host.style.pointerEvents = "auto";

  const state = {
    status: actionData.guessedStatus || 2,
    showAll: false,
  };
  const backdrop = document.createElement("div");
  backdrop.className = "etx766-overlay-backdrop";
  backdrop.innerHTML = buildMapModalHtml(actionData, state.status, false);
  activeMappingBackdrop = backdrop;
  root.appendChild(backdrop);
  attachMapModalHandlers(backdrop, state, onSave, onSkip);
}

if (typeof window !== "undefined") {
  window.RecorderModal = {
    showClickToMapModal,
    removeClickToMapModal,
  };
}
