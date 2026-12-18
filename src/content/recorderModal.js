// Recorder Modal - Clean 3-tab situational selector for 10-state 766 workflow

let activeMappingBackdrop = null;
let activeKeyHandler = null;
const TERMINAL_DRY_RUN_CODES = [3, 7, 8];

const STATUS_TABS = [
  {
    id: "normal",
    label: "🟢 Xử lý bình thường",
    tone: "normal",
    items: [
      { val: 2, title: "Mã 2 · Tiếp nhận", desc: "Nhận hồ sơ & hẹn ngày trả" },
      { val: 4, title: "Mã 4 · Đang xử lý", desc: "Chuyển chuyên môn thụ lý" },
      { val: 6, title: "Mã 6 · Thu phí / NVTC", desc: "Tạo yêu cầu / thanh toán phí" },
      { val: 9, title: "Mã 9 · Đã xử lý xong", desc: "Lãnh đạo ký duyệt, chốt giờ" },
      { val: 10, title: "Mã 10 · Trả kết quả", desc: "Giao KQ cho dân / đóng hồ sơ" },
      { val: 1, title: "Mã 1 · Mới đăng ký", desc: "Hồ sơ mới nộp / chờ tiếp nhận" },
    ],
  },
  {
    id: "pause",
    label: "🟡 Bổ sung",
    tone: "pause",
    items: [
      {
        val: 5,
        title: "Mã 5 · Yêu cầu bổ sung giấy tờ",
        desc: "Hồ sơ thiếu giấy tờ, báo công dân nộp thêm (chỉ 1 lần duy nhất)",
      },
    ],
  },
  {
    id: "stop",
    label: "🔴 Từ chối / Dừng / Rút",
    tone: "stop",
    items: [
      { val: 3, title: "Mã 3 · Không tiếp nhận", desc: "Từ chối ngay từ đầu (chưa tiếp nhận)" },
      { val: 8, title: "Mã 8 · Dừng / Từ chối xử lý", desc: "Đã tiếp nhận nhưng thẩm định từ chối" },
      { val: 7, title: "Mã 7 · Cho phép rút hồ sơ", desc: "Công dân có đơn xin rút hồ sơ" },
    ],
  },
];

function isTerminalDryRunStatus(statusCode) {
  return TERMINAL_DRY_RUN_CODES.includes(Number(statusCode));
}

function findTabIdForStatus(statusCode) {
  const num = Number(statusCode);
  const found = STATUS_TABS.find((t) => t.items.some((i) => i.val === num));
  return found ? found.id : "normal";
}

function getPreflightCheckList(statusCode) {
  return [
    {
      id: "chk-req-scan",
      label: "Bắt buộc có tệp scan giấy tờ đầu vào (Mã 2)",
      relevantStatus: [2],
      defaultChecked: statusCode === 2,
    },
    {
      id: "chk-req-reason",
      label: "Bắt buộc ghi rõ lý do / căn cứ pháp lý từ chối (Mã 3, 8)",
      relevantStatus: [3, 8],
      defaultChecked: statusCode === 3 || statusCode === 8,
    },
    {
      id: "chk-block-second-supp",
      label: "Chặn cảnh báo nếu bổ sung từ lần 2 (Mã 5)",
      relevantStatus: [5],
      defaultChecked: statusCode === 5,
    },
    {
      id: "chk-req-online-pay",
      label: "Bắt buộc chọn Thanh toán trực tuyến qua Cổng DVCQG (Mã 6)",
      relevantStatus: [6],
      defaultChecked: statusCode === 6,
    },
    {
      id: "chk-req-signed",
      label: "Nhắc kiểm tra kết quả ký số Lãnh đạo (Mã 9, 10) — chỉ nhắc, không chặn",
      relevantStatus: [9, 10],
      defaultChecked: statusCode === 9 || statusCode === 10,
    },
  ];
}

function renderPreflightCheckboxes(statusCode, showAll) {
  const allChecks = getPreflightCheckList(statusCode);
  const visible = showAll
    ? allChecks
    : allChecks.filter((c) => c.relevantStatus.includes(statusCode));
  if (visible.length === 0) {
    return `<div style="color:#64748b;font-style:italic;font-size:11.5px;">` +
      `Không có điều kiện tiền kiểm riêng cho mã này.</div>`;
  }
  return visible.map((c) => `
    <label style="display:flex;align-items:flex-start;gap:7px;` +
      `margin-bottom:5px;cursor:pointer;font-size:12px;color:#334155;">
      <input type="checkbox" id="${c.id}" ` +
        `${c.defaultChecked ? "checked" : ""} style="margin-top:2px;" />
      <span>${c.label}</span>
    </label>
  `).join("");
}

function buildTabsBarHtml(activeTabId) {
  return `
    <div style="display:flex;gap:6px;margin-bottom:10px;background:#f1f5f9;` +
      `padding:4px;border-radius:8px;">
      ${STATUS_TABS.map((t) => {
        const isAct = t.id === activeTabId;
        const st = isAct
          ? "background:#ffffff;color:#003366;font-weight:700;" +
            "box-shadow:0 1px 3px rgba(0,0,0,0.12);"
          : "background:transparent;color:#64748b;font-weight:600;";
        return `
          <button type="button" class="etx-tab-pill" data-tab="${t.id}"
            style="flex:1;border:none;padding:7px 6px;border-radius:6px;` +
            `font-size:11.5px;cursor:pointer;${st}">${t.label}</button>
        `;
      }).join("")}
    </div>
  `;
}

function getCardStyle(tone, isSelected) {
  if (!isSelected) {
    return "background:#ffffff;border:1px solid #e2e8f0;color:#1e293b;";
  }
  if (tone === "stop") {
    return "background:#fef2f2;border:2px solid #dc2626;color:#991b1b;";
  }
  if (tone === "pause") {
    return "background:#fffbeb;border:2px solid #d97706;color:#92400e;";
  }
  return "background:#f0f9ff;border:2px solid #0284c7;color:#003366;";
}

function buildActiveTabCardsHtml(activeTabId, currentStatus) {
  const tab = STATUS_TABS.find((t) => t.id === activeTabId) || STATUS_TABS[0];
  const cols = tab.items.length === 1 ? "1fr" : "1fr 1fr";
  const cards = tab.items.map((it) => {
    const isSel = Number(currentStatus) === it.val;
    const style = getCardStyle(tab.tone, isSel);
    return `
      <div class="etx-status-card" data-status="${it.val}"
        style="${style}padding:9px 11px;border-radius:8px;cursor:pointer;` +
        `transition:all 0.12s;pointer-events:auto !important;">
        <div style="font-size:12.5px;font-weight:700;">
          ${isSel ? "✔ " : ""}${it.title}
        </div>
        <div style="font-size:11px;color:#64748b;margin-top:3px;line-height:1.3;">
          ${it.desc}
        </div>
      </div>
    `;
  }).join("");
  return `<div style="display:grid;grid-template-columns:${cols};gap:8px;">${cards}</div>`;
}

function buildTargetInfoHtml(targetText) {
  const safeText = (targetText || "").replace(/"/g, "&quot;");
  return `
    <div style="margin-bottom:12px;">
      <label style="font-size:11.5px;color:#475569;font-weight:600;` +
        `display:block;margin-bottom:4px;">Tên thao tác hiển thị trong kịch bản:</label>
      <input type="text" id="etx-map-action-name" value="${safeText}"
        style="width:100%;padding:8px 10px;border-radius:6px;` +
        `border:1px solid #cbd5e1;font-size:13px;font-weight:600;` +
        `color:#0f172a;box-sizing:border-box;background:#ffffff;" />
    </div>
  `;
}

function buildOptionsBoxHtml(currentStatus, showAll) {
  const checked = isTerminalDryRunStatus(currentStatus) ? "checked" : "";
  const toggleText = showAll ? "Thu gọn" : "Xem thêm";
  return `
    <div style="background:#f8fafc;border:1px solid #e2e8f0;padding:10px 12px;` +
      `border-radius:8px;margin-top:12px;">
      <div style="display:flex;justify-content:space-between;` +
        `align-items:center;margin-bottom:6px;">
        <strong style="font-size:11.5px;color:#334155;">Tùy chọn kiểm tra & an toàn:</strong>
        <span id="etx-btn-toggle-all-checks" style="font-size:11px;` +
          `color:#0284c7;cursor:pointer;text-decoration:underline;">${toggleText}</span>
      </div>
      <div id="etx-checks-container">
        ${renderPreflightCheckboxes(currentStatus, showAll)}
      </div>
      <div style="border-top:1px solid #e2e8f0;margin-top:7px;padding-top:7px;">
        <label style="display:flex;align-items:flex-start;gap:7px;` +
          `cursor:pointer;font-size:12px;color:#b91c1c;font-weight:600;">
          <input type="checkbox" id="chk-dry-run-only" ${checked} style="margin-top:2px;" />
          <span>🔒 Chỉ lưu nút (KHÔNG bấm thật lên hồ sơ)</span>
        </label>
      </div>
    </div>
  `;
}

function buildModalFooterHtml() {
  return `
    <div class="etx766-modal-footer" style="display:flex;` +
      `justify-content:space-between;align-items:center;padding:12px 18px;">
      <button id="etx-btn-skip-modal" class="etx766-btn-secondary" ` +
        `style="cursor:pointer;background:#e2e8f0;color:#334155;` +
        `font-size:12px;padding:8px 13px;border-radius:6px;` +
        `pointer-events:auto !important;">
        ⚪ Nút phụ (bỏ qua)</button>
      <button id="etx-btn-save-step-modal" class="etx766-btn-primary" ` +
        `style="cursor:pointer;background:#0066cc;color:#fff;` +
        `font-size:12.5px;padding:8px 18px;border-radius:6px;` +
        `font-weight:700;pointer-events:auto !important;">
        ➕ Lưu bước này</button>
    </div>
  `;
}

function buildMapModalHtml(actionData, state) {
  return `
    <div class="etx766-modal-card" ` +
      `style="width:500px;pointer-events:auto !important;">
      <div class="etx766-modal-header" style="padding:13px 18px;">
        <h3 style="margin:0;font-size:14px;">📌 GÁN MÃ TRẠNG THÁI 766</h3>
        <span id="etx-close-map-btn" style="cursor:pointer;font-size:22px;` +
          `padding:0 6px;line-height:1;">&times;</span>
      </div>
      <div class="etx766-modal-body" style="padding:16px 18px;">
        ${buildTargetInfoHtml(actionData.targetText)}
        <div id="etx-tabs-bar-container">${buildTabsBarHtml(state.activeTab)}</div>
        <div id="etx-status-cards-container">
          ${buildActiveTabCardsHtml(state.activeTab, state.status)}
        </div>
        ${buildOptionsBoxHtml(state.status, state.showAll)}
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
  const root = window.UIOverlay && window.UIOverlay.ensureShadowRoot
    ? window.UIOverlay.ensureShadowRoot()
    : null;
  if (root) {
    root.querySelectorAll(".etx766-overlay-backdrop").forEach((b) => b.remove());
  }
}

function collectPreflightValues(backdrop, statusCode) {
  const nameInput = backdrop.querySelector("#etx-map-action-name");
  const sc = backdrop.querySelector("#chk-req-scan");
  const rsn = backdrop.querySelector("#chk-req-reason");
  const pay = backdrop.querySelector("#chk-req-online-pay");
  const sig = backdrop.querySelector("#chk-req-signed");
  const blk = backdrop.querySelector("#chk-block-second-supp");
  const dry = backdrop.querySelector("#chk-dry-run-only");
  return {
    actionName: nameInput ? nameInput.value.trim() : "",
    statusCode,
    requiresScan: sc ? sc.checked : false,
    requiresReason: rsn ? rsn.checked : false,
    requiresOnlinePay: pay ? pay.checked : false,
    requiresSignedResult: sig ? sig.checked : false,
    blockSecondSupplement: blk ? blk.checked : false,
    dryRunOnly: dry ? dry.checked : isTerminalDryRunStatus(statusCode),
  };
}

function setInnerSafe(el, html) {
  if (!el) return;
  if (window.UIOverlay && window.UIOverlay.setSafeHtml) {
    window.UIOverlay.setSafeHtml(el, html);
  } else {
    el.innerHTML = html;
  }
}

function rerenderTabsAndCards(backdrop, state) {
  const tabsBar = backdrop.querySelector("#etx-tabs-bar-container");
  const cardsBox = backdrop.querySelector("#etx-status-cards-container");
  const checksBox = backdrop.querySelector("#etx-checks-container");
  const dryChk = backdrop.querySelector("#chk-dry-run-only");

  setInnerSafe(tabsBar, buildTabsBarHtml(state.activeTab));
  setInnerSafe(cardsBox, buildActiveTabCardsHtml(state.activeTab, state.status));
  if (checksBox) {
    checksBox.innerHTML = renderPreflightCheckboxes(state.status, state.showAll);
  }
  if (dryChk) dryChk.checked = isTerminalDryRunStatus(state.status);
  bindTabsAndCards(backdrop, state);
}

function bindTabsAndCards(backdrop, state) {
  backdrop.querySelectorAll(".etx-tab-pill").forEach((btn) => {
    btn.onclick = () => {
      state.activeTab = btn.dataset.tab;
      const tabObj = STATUS_TABS.find((t) => t.id === state.activeTab);
      if (tabObj && !tabObj.items.some((i) => i.val === state.status)) {
        state.status = tabObj.items[0].val;
      }
      rerenderTabsAndCards(backdrop, state);
    };
  });
  backdrop.querySelectorAll(".etx-status-card").forEach((card) => {
    card.onclick = () => {
      state.status = parseInt(card.dataset.status, 10);
      rerenderTabsAndCards(backdrop, state);
    };
  });
}

function setupToggleChecks(backdrop, state) {
  const box = backdrop.querySelector("#etx-checks-container");
  const tog = backdrop.querySelector("#etx-btn-toggle-all-checks");
  if (!tog || !box) return;
  tog.onclick = () => {
    state.showAll = !state.showAll;
    tog.innerText = state.showAll ? "Thu gọn" : "Xem thêm";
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
    if (e.key === "Escape" || e.keyCode === 27) closeOnly(e);
  };
  window.addEventListener("keydown", activeKeyHandler, true);
}

function attachMapModalHandlers(backdrop, state, onSave, onSkip) {
  bindTabsAndCards(backdrop, state);
  setupToggleChecks(backdrop, state);

  const closeOnly = (e) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    removeClickToMapModal();
    if (onSkip) onSkip(false);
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
  const stopHostLeak = (e) => {
    if (e) e.stopPropagation();
  };
  backdrop.addEventListener("pointerdown", stopHostLeak);
  backdrop.addEventListener("mousedown", stopHostLeak);
  backdrop.addEventListener("pointerup", stopHostLeak);
  backdrop.addEventListener("mouseup", stopHostLeak);
  backdrop.addEventListener("click", (e) => {
    if (e.target === backdrop) closeOnly(e);
  });
  setupEscapeKeyListener(closeOnly);
}

function showClickToMapModal(actionData, onSave, onSkip) {
  removeClickToMapModal();
  const root = window.UIOverlay.ensureShadowRoot();
  const initialStatus = actionData.guessedStatus || 2;
  const state = {
    status: initialStatus,
    activeTab: findTabIdForStatus(initialStatus),
    showAll: false,
  };
  const backdrop = document.createElement("div");
  backdrop.className = "etx766-overlay-backdrop";
  setInnerSafe(backdrop, buildMapModalHtml(actionData, state));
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
