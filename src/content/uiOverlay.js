// UI Overlay Manager utilizing Shadow DOM with inlined styles

let shadowContainer = null;
let shadowRoot = null;
let etxTrustedPolicy = null;

function getTrustedPolicy() {
  if (etxTrustedPolicy) return etxTrustedPolicy;
  if (typeof window !== "undefined" && window.trustedTypes &&
      typeof window.trustedTypes.createPolicy === "function") {
    try {
      etxTrustedPolicy = window.trustedTypes.createPolicy("etx766-ui-policy", {
        createHTML: (s) => s,
      });
    } catch (e) {
      // Policy creation restricted by site CSP
    }
  }
  return etxTrustedPolicy;
}

function setSafeHtml(el, html) {
  if (!el) return;
  const policy = getTrustedPolicy();
  if (policy) {
    el.innerHTML = policy.createHTML(html);
    return;
  }
  try {
    el.innerHTML = html;
  } catch (e) {
    el.textContent = html.replace(/<[^>]+>/g, " ").trim();
  }
}

const INLINE_STYLES = `
  .etx766-overlay-backdrop {
    position: fixed; top: 0; left: 0; width: 100vw; height: 100vh;
    background: rgba(15, 23, 42, 0.75); backdrop-filter: blur(3px);
    z-index: 2147483647; display: flex; align-items: center;
    justify-content: center;
    font-family: -apple-system, BlinkMacSystemFont,
      "Segoe UI", Roboto, sans-serif;
    pointer-events: auto !important;
  }
  .etx766-modal-card {
    background: #ffffff; border-radius: 14px; width: 640px; max-width: 95vw;
    box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.5); overflow: hidden;
    border: 1px solid #cbd5e1; animation: etx766FadeIn 0.2s ease-out;
    pointer-events: auto !important; position: relative; z-index: 2147483647;
  }
  .etx766-modal-card * {
    pointer-events: auto !important; box-sizing: border-box;
  }
  .etx766-modal-card select,
  .etx766-modal-card input[type="checkbox"],
  .etx766-modal-card button {
    cursor: pointer !important;
  }
  @keyframes etx766FadeIn {
    from { opacity: 0; transform: scale(0.96); }
    to { opacity: 1; transform: scale(1); }
  }
  .etx766-modal-header {
    padding: 16px 22px; background: #003366; color: #ffffff;
    display: flex; align-items: center; justify-content: space-between;
  }
  .etx766-modal-body {
    padding: 22px; font-size: 13.5px; color: #1e293b; line-height: 1.6;
    max-height: 72vh; overflow-y: auto;
  }
  .etx766-modal-footer {
    padding: 14px 22px; background: #f8fafc; border-top: 1px solid #e2e8f0;
    display: flex; justify-content: flex-end; gap: 10px;
  }
  .etx766-btn-primary {
    background: #0066cc; color: #fff; border: none; padding: 9px 18px;
    border-radius: 6px; cursor: pointer; font-weight: 700; font-size: 13px;
  }
  .etx766-btn-danger {
    background: #dc2626; color: #fff; border: none; padding: 9px 18px;
    border-radius: 6px; cursor: pointer; font-weight: 700; font-size: 13px;
  }
  .etx766-btn-secondary {
    background: #e2e8f0; color: #334155; border: none; padding: 9px 18px;
    border-radius: 6px; cursor: pointer; font-weight: 600; font-size: 13px;
  }
  .etx766-alert-box {
    padding: 14px 18px; border-radius: 8px; margin-bottom: 14px;
    font-size: 13.5px;
  }
  .etx766-alert-danger {
    background: #fef2f2; border: 2px solid #ef4444; color: #991b1b;
  }
  .etx766-alert-success {
    background: #f0fdf4; border: 2px solid #22c55e; color: #166534;
  }
  .etx766-toast {
    position: fixed; top: 64px; right: 24px; z-index: 2147483647;
    background: #0f172a; color: #38bdf8; border: 2px solid #0284c7;
    padding: 12px 22px; border-radius: 30px; font-size: 13.5px;
    font-weight: 700; box-shadow: 0 10px 30px rgba(0,0,0,0.4);
    pointer-events: none !important; animation: etx766FadeIn 0.25s ease-out;
  }
`;

function setHostPointerEvents(enabled) {
  // Hosts are fixed width:0;height:0;pointer-events:none.
  // Children (backdrop and banner) manage their own pointer-events.
}

function ensureShadowRoot() {
  const allHosts = document.querySelectorAll("#etx766-shadow-host");
  if (allHosts.length > 1) {
    for (let i = 0; i < allHosts.length - 1; i++) {
      allHosts[i].remove();
    }
  }
  const existing = document.getElementById("etx766-shadow-host");
  if (existing) {
    shadowContainer = existing;
    shadowContainer.style.cssText =
      "position:fixed;top:0;left:0;width:0;height:0;" +
      "z-index:2147483647;pointer-events:none;border:none;margin:0;padding:0;";
    if (existing.shadowRoot) {
      shadowRoot = existing.shadowRoot;
      return shadowRoot;
    }
    shadowRoot = existing.attachShadow({ mode: "open" });
    injectShadowStyles(shadowRoot);
    return shadowRoot;
  }
  shadowContainer = document.createElement("div");
  shadowContainer.id = "etx766-shadow-host";
  shadowContainer.style.cssText =
    "position:fixed;top:0;left:0;width:0;height:0;" +
    "z-index:2147483647;pointer-events:none;border:none;margin:0;padding:0;";
  document.body.appendChild(shadowContainer);
  shadowRoot = shadowContainer.attachShadow({ mode: "open" });
  injectShadowStyles(shadowRoot);
  return shadowRoot;
}

function injectShadowStyles(root) {
  const styleEl = document.createElement("style");
  styleEl.textContent = INLINE_STYLES;
  root.appendChild(styleEl);
}

function setupModalButtons(card, buttons, closeModal) {
  const footer = card.querySelector(".etx766-modal-footer");
  buttons.forEach((btn) => {
    const buttonEl = document.createElement("button");
    buttonEl.className = btn.className || "etx766-btn-secondary";
    buttonEl.innerText = btn.text;
    buttonEl.onclick = () => btn.onClick(closeModal);
    footer.appendChild(buttonEl);
  });
}

function buildModalCardElement(title, contentHtml) {
  const card = document.createElement("div");
  card.className = "etx766-modal-card";
  card.innerHTML = `
    <div class="etx766-modal-header">
      <div style="display:flex;align-items:center;gap:8px;">
        <span style="font-size:18px;">🛡️</span>
        <h3 style="margin:0;font-size:16px;font-weight:700;">${title}</h3>
      </div>
      <span class="etx766-close-btn" style="cursor:pointer;font-size:22px;` +
        `line-height:1;opacity:0.8;">&times;</span>
    </div>
    <div class="etx766-modal-body">${contentHtml}</div>
    <div class="etx766-modal-footer"></div>
  `;
  return card;
}

function createModalElement(title, contentHtml, buttons) {
  const root = ensureShadowRoot();
  setHostPointerEvents(true);
  const backdrop = document.createElement("div");
  backdrop.className = "etx766-overlay-backdrop";
  const card = buildModalCardElement(title, contentHtml);
  const closeModal = () => {
    backdrop.remove();
    setHostPointerEvents(false);
  };
  card.querySelector(".etx766-close-btn").onclick = closeModal;
  setupModalButtons(card, buttons, closeModal);
  backdrop.appendChild(card);
  root.appendChild(backdrop);
  return backdrop;
}

function buildPreflightModalHtml(message, details) {
  const listItems = details.map((d) =>
    `<li style="margin-bottom:6px;">${d}</li>`
  ).join("");
  return `
    <div class="etx766-alert-box etx766-alert-danger">
      <div style="display:flex;align-items:center;gap:10px;margin-bottom:6px;">
        <span style="font-size:24px;">🚨</span>
        <strong style="font-size:15px;text-transform:uppercase;">` +
          `CẢNH BÁO TIỀN KIỂM BỘ CHỈ SỐ 766</strong>
      </div>
      <p style="margin:4px 0 0;font-weight:600;font-size:14px;` +
        `line-height:1.5;">${message}</p>
    </div>
    <div style="background:#fff7ed;border:1px solid #ffedd5;` +
      `padding:12px 16px;border-radius:8px;margin-bottom:12px;` +
      `font-size:13px;color:#9a3412;">
      ⚠️ <strong>Hậu quả vi phạm:</strong> Hành động này sẽ bị trừ điểm trực ` +
      `tiếp trên Hệ thống Giám sát Quốc gia (C12) và Cổng DVCQG!
    </div>
    <div style="background:#f8fafc;border:1px solid #e2e8f0;padding:14px;` +
      `border-radius:8px;font-size:13px;">
      <strong style="color:#0f172a;display:block;margin-bottom:6px;">` +
        `📋 Danh mục hành động cần khắc phục ngay:</strong>
      <ul style="margin:0;padding-left:20px;color:#334155;">
        ${listItems}
      </ul>
    </div>
  `;
}

function showPreflightBlockModal(title, message, details) {
  const contentHtml = buildPreflightModalHtml(message, details);
  createModalElement(title, contentHtml, [
    {
      text: "Đã hiểu - Bổ sung tài liệu ngay",
      className: "etx766-btn-danger",
      onClick: (close) => close(),
    },
  ]);
}

function showPreflightRemindModal(title, message, details, onProceed) {
  const listItems = details.map((d) => `<li style="margin-bottom:6px;">${d}</li>`).join("");
  const contentHtml = `
    <div class="etx766-alert-box" style="background:#fffbeb;border:2px solid #f59e0b;color:#92400e;">
      <div style="display:flex;align-items:center;gap:10px;margin-bottom:6px;">
        <span style="font-size:22px;">💡</span>
        <strong style="font-size:15px;text-transform:uppercase;">NHẮC NHỞ NGHIỆP VỤ BỘ CHỈ SỐ 766</strong>
      </div>
      <p style="margin:4px 0 0;font-weight:600;font-size:14px;line-height:1.5;">${message}</p>
    </div>
    <div style="background:#f8fafc;border:1px solid #e2e8f0;padding:14px;border-radius:8px;font-size:13px;">
      <strong style="color:#0f172a;display:block;margin-bottom:6px;">📋 Danh mục lưu ý để tối ưu điểm số:</strong>
      <ul style="margin:0;padding-left:20px;color:#334155;">
        ${listItems}
      </ul>
    </div>
    <label style="display:flex;align-items:center;gap:7px;margin-top:12px;font-size:12.5px;color:#475569;cursor:pointer;">
      <input type="checkbox" id="etx766-chk-mute-rule" />
      <span>Không nhắc lại cảnh báo này cho đến khi đóng tab</span>
    </label>
  `;
  const backdrop = createModalElement(title, contentHtml, [
    {
      text: "Quay lại kiểm tra",
      className: "etx766-btn-secondary",
      onClick: (close) => close(),
    },
    {
      text: "Tôi đã hiểu - Vẫn tiếp tục thực hiện",
      className: "etx766-btn-primary",
      onClick: (close) => {
        const muteEl = backdrop && backdrop.querySelector("#etx766-chk-mute-rule");
        const muteForSession = !!(muteEl && muteEl.checked);
        close();
        if (typeof onProceed === "function") {
          onProceed({ muteForSession });
        }
      },
    },
  ]);
}

function renderGuideDocsHtml(reqDocs) {
  if (!reqDocs || reqDocs.length === 0) {
    return `<div style="color:#64748b;font-style:italic;">` +
      `Chưa có danh mục giấy tờ.</div>`;
  }
  return reqDocs.map((doc) => `
    <div style="padding:6px 10px;background:#f8fafc;border:1px solid #e2e8f0;` +
      `border-radius:6px;margin-bottom:4px;display:flex;align-items:center;` +
      `gap:6px;font-size:12.5px;">
      <span style="color:#16a34a;">✔</span> <span>${doc}</span>
    </div>
  `).join("");
}

function renderGuideStepsHtml(steps) {
  if (!steps || steps.length === 0) {
    return `<div style="color:#64748b;font-style:italic;">` +
      `Chưa có lộ trình bước thực hiện.</div>`;
  }
  return steps.map((s, idx) => `
    <div style="display:flex;align-items:center;` +
      `justify-content:space-between;padding:7px 12px;background:#f1f5f9;` +
      `border-radius:6px;margin-bottom:5px;font-size:12.5px;">
      <div style="display:flex;align-items:center;gap:8px;">
        <span style="background:#003366;color:#fff;font-size:11px;` +
          `font-weight:700;width:22px;height:22px;border-radius:50%;` +
          `display:flex;align-items:center;justify-content:center;">` +
          `${idx + 1}</span>
        <strong>${s.actionName || "Thao tác cán bộ"}</strong>
      </div>
      <span style="background:#e0f2fe;color:#0369a1;font-size:11px;` +
        `font-weight:700;padding:2px 8px;border-radius:10px;">` +
        `Mã ${s.statusCode || 2}</span>
    </div>
  `).join("");
}

function renderGuideHeaderHtml(procedure, stepCount) {
  return `
    <div style="margin-bottom:12px;border-bottom:1px solid #e2e8f0;` +
      `padding-bottom:10px;">
      <h3 style="margin:0 0 4px;color:#003366;font-size:16px;">` +
        `${procedure.procedureName}</h3>
      <p style="margin:0;color:#64748b;font-size:12.5px;">Đơn vị: ` +
        `<strong>${procedure.department || "Bộ phận Một cửa"}</strong></p>
    </div>
    <div class="etx766-alert-box etx766-alert-success" ` +
      `style="margin-bottom:12px;">
      <div style="display:flex;align-items:center;gap:8px;">
        <span style="font-size:20px;">⏱️</span>
        <div>
          <strong>Thời hạn giải quyết chuẩn 766: ` +
            `${procedure.targetDays || 0} ngày làm việc</strong>
          <div style="font-size:12px;margin-top:2px;">` +
            `Quy trình gồm ${stepCount} bước chuẩn hóa đã học.</div>
        </div>
      </div>
    </div>
  `;
}

function buildGuideModalHtml(procedure, reqDocs, steps) {
  const guideLink = procedure.guideUrl ? `
    <div style="margin-top:12px;padding:8px 12px;background:#e0f2fe;` +
      `border-radius:6px;">
      <a href="${procedure.guideUrl}" target="_blank" ` +
        `style="color:#0284c7;font-weight:700;text-decoration:none;` +
        `font-size:12.5px;">🌐 Bấm để xem Video / Tài liệu hướng dẫn ➔</a>
    </div>` : "";
  return `
    ${renderGuideHeaderHtml(procedure, steps.length)}
    <div style="margin-bottom:12px;">
      <strong style="display:block;margin-bottom:6px;color:#0f172a;` +
        `font-size:13px;">📑 Thành phần hồ sơ & Tệp đính kèm bắt buộc:</strong>
      ${renderGuideDocsHtml(reqDocs)}
    </div>
    <div>
      <strong style="display:block;margin-bottom:6px;color:#0f172a;` +
        `font-size:13px;">` +
        `🗺️ Lộ trình các bước thực hiện trên phần mềm:</strong>
      ${renderGuideStepsHtml(steps)}
    </div>
    ${guideLink}
  `;
}

function showTrainingGuideModal(procedure) {
  const title = `Cẩm nang Nghiệp vụ: ${procedure.procedureCode || "766"}`;
  const reqDocs = procedure.requiredDocuments || [];
  const steps = procedure.steps || [];
  const contentHtml = buildGuideModalHtml(procedure, reqDocs, steps);
  createModalElement(title, contentHtml, [
    {
      text: "Đã nắm rõ quy trình",
      className: "etx766-btn-primary",
      onClick: (close) => close(),
    },
  ]);
}

function showNotificationToast(message) {
  const root = ensureShadowRoot();
  const existing = root.querySelector(".etx766-toast");
  if (existing) existing.remove();

  const toast = document.createElement("div");
  toast.className = "etx766-toast";
  toast.innerHTML = `<span>🔔 ${message}</span>`;
  root.appendChild(toast);

  setTimeout(() => {
    if (toast.parentNode) toast.remove();
  }, 3500);
}

function renderBreakdownItem(label, score, maxScore) {
  return `
    <div style="display:flex;justify-content:space-between;` +
      `background:#f8fafc;padding:8px 12px;border-radius:6px;` +
      `border:1px solid #e2e8f0;">
      <span>${label}</span><strong>${score}/${maxScore} đ</strong>
    </div>`;
}

function renderBreakdownHtml(b) {
  return `
    <div style="font-size:13px;display:flex;flex-direction:column;gap:8px;">
      ${renderBreakdownItem("1. Số hóa hồ sơ:", b.digitization, 22)}
      ${renderBreakdownItem("2. Tiến độ giải quyết:", b.progress, 20)}
      ${renderBreakdownItem("3. DVC trực tuyến:", b.online, 10)}
      ${renderBreakdownItem("4. Thanh toán trực tuyến:", b.payment, 10)}
      ${renderBreakdownItem("5. Mức độ hài lòng:", b.satisfaction, 18)}
    </div>
  `;
}

function renderDiagnosticSummaryHtml(total) {
  const lost = Math.max(0, 86.0 - parseFloat(total));
  if (lost <= 0.05) {
    return `
      <div style="margin-top:10px;padding:8px 12px;background:#f0fdf4;` +
        `border:1px solid #86efac;border-radius:6px;font-size:12px;` +
        `color:#166534;font-weight:600;">
        ✅ Đạt chuẩn 86/86đ: Toàn bộ thao tác đều tuân thủ Bộ chỉ số 766!
      </div>`;
  }
  return `
    <div style="margin-top:10px;padding:10px 12px;background:#fff7ed;` +
      `border:1px solid #fdba74;border-radius:6px;font-size:12px;` +
      `color:#9a3412;line-height:1.5;">
      <strong style="display:block;margin-bottom:4px;">` +
        `🔍 Chẩn đoán mất -${lost.toFixed(2)}đ điểm 766:</strong>
      <div>• Bổ sung tệp scan đầu vào ở bước Tiếp nhận (Mã 2).</div>
      <div>• Tránh yêu cầu bổ sung từ lần 2 (Mã 5); ưu tiên trước 16h30.</div>
      <div>• Đính kèm kết quả ký số điện tử trước khi hoàn tất (Mã 10).</div>
    </div>`;
}

function buildScoreDetailModalHtml(total, b) {
  return `
    <div style="background:#003366;color:#fff;padding:16px;` +
      `border-radius:10px;margin-bottom:14px;text-align:center;">
      <div style="font-size:12px;letter-spacing:0.5px;opacity:0.85;">` +
        `TỔNG ĐIỂM BỘ CHỈ SỐ 766 HÔM NAY</div>
      <div style="font-size:28px;font-weight:800;color:#38bdf8;` +
        `margin:4px 0;">${total}/86.00 đ</div>
      <span style="background:rgba(255,255,255,0.2);padding:3px 10px;` +
        `border-radius:12px;font-size:11.5px;">` +
        `🟢 Đang tự động giám sát tiền kiểm</span>
    </div>
    ${renderBreakdownHtml(b)}
    ${renderDiagnosticSummaryHtml(total)}
    <div style="margin-top:14px;padding:10px;background:#f1f5f9;` +
      `border-radius:8px;text-align:center;">
      <button id="etx-btn-start-record-page" ` +
        `style="background:#dc2626;color:#fff;border:none;padding:8px 16px;` +
        `border-radius:6px;cursor:pointer;font-weight:700;font-size:12.5px;">
        🔴 Bắt đầu Ghi & Gán mã Thao tác trên trang này
      </button>
    </div>
  `;
}

function attachRecordButtonHandler(modal) {
  const recBtn = modal.querySelector("#etx-btn-start-record-page");
  if (!recBtn) return;
  recBtn.onclick = () => {
    modal.remove();
    const code = prompt("Nhập mã TTHC cần ghi nhận:", "TTHC_01");
    if (code) {
      window.WorkflowRecorder.startRecording(
        code.trim(), `Thủ tục ${code.trim()}`
      );
    }
  };
}

/** Đã thật sự qua bước thu phí (Mã 6). Mã 10 không còn tự coi là đã thanh toán. */
function hasPassedCode6(d) {
  if (!d) return false;
  const st = Number(d.currentStatus) || 0;
  if (st === 6) return true;
  if (d.transitions && d.transitions[6]) return true;
  return (d.timeline || []).some((stItem) => Number(stItem.toStatus) === 6);
}

function formatDossierPayBadge(d) {
  if (d.paymentStatus === "paid" || hasPassedCode6(d)) {
    return `<span style="background:#dcfce7;color:#15803d;padding:2px 6px;border-radius:4px;font-size:11px;font-weight:600;">Đã thanh toán</span>`;
  }
  if (d.paymentStatus === "not_applicable" || d.hasFee === false) {
    return `<span style="background:#e0f2fe;color:#0369a1;padding:2px 6px;border-radius:4px;font-size:11px;font-weight:600;">Miễn phí</span>`;
  }
  if (d.paymentStatus === "qr_pending") {
    return `<span style="background:#fef3c7;color:#92400e;padding:2px 6px;border-radius:4px;font-size:11px;font-weight:600;">Chờ QR</span>`;
  }
  return `<span style="background:#f1f5f9;color:#475569;padding:2px 6px;border-radius:4px;font-size:11px;">Chưa TT</span>`;
}

const MODAL_STATUS_OPTIONS = [
  { code: 1, label: "Mã 1 · Mới nộp" },
  { code: 2, label: "Mã 2 · Tiếp nhận" },
  { code: 4, label: "Mã 4 · Đang xử lý" },
  { code: 5, label: "Mã 5 · Bổ sung" },
  { code: 6, label: "Mã 6 · Thu phí" },
  { code: 9, label: "Mã 9 · Đã duyệt" },
  { code: 10, label: "Mã 10 · Trả KQ" },
];

function buildStatusSelectHtml(d) {
  const cur = Number(d.currentStatus) || 2;
  const bg = cur >= 9 ? "#dcfce7" : "#e0f2fe";
  const fg = cur >= 9 ? "#15803d" : "#0369a1";
  const opts = MODAL_STATUS_OPTIONS.map((o) =>
    `<option value="${o.code}"${o.code === cur ? " selected" : ""}>${o.label}</option>`
  ).join("");
  return `<select class="etx-modal-status-select" data-id="${d.dossierId}" ` +
    `title="Bấm để đổi mã trạng thái nếu ghi nhận chưa kịp hoặc sai" ` +
    `style="background:${bg};color:${fg};border:1px solid #cbd5e1;border-radius:8px;` +
    `padding:4px 6px;font-size:11.5px;font-weight:700;cursor:pointer;white-space:nowrap;">` +
    `${opts}</select>`;
}

function buildDossierTableRowsHtml(dossiers, selectedSet) {
  if (!dossiers.length) {
    return `<tr><td colspan="7" style="padding:18px;text-align:center;color:#64748b;">Chưa có hồ sơ nào phù hợp bộ lọc.</td></tr>`;
  }
  return dossiers.map((d) => {
    const isChecked = selectedSet && selectedSet.has(d.dossierId);
    const syncTag = d.syncStatus === "suspected_unsynced"
      ? `<span style="background:#fee2e2;color:#b91c1c;padding:1px 6px;border-radius:4px;font-size:10.5px;font-weight:700;margin-left:6px;white-space:nowrap;">Treo đồng bộ</span>`
      : "";
    const kqTag = d.hasSignedResult
      ? `<span style="background:#dcfce7;color:#15803d;padding:1px 6px;border-radius:4px;font-size:10.5px;font-weight:600;margin-left:4px;white-space:nowrap;">KQĐT ✓</span>`
      : "";
    const hasScan = (Number(d.digitizedCount) || 0) > 0 || (Number(d.currentStatus) || 0) >= 2;
    const scanText = hasScan
      ? `<span style="color:#15803d;font-weight:600;white-space:nowrap;">Đã scan ✓${(Number(d.digitizedCount) || 0) > 1 ? ` (${d.digitizedCount})` : ""}</span>`
      : `<span style="color:#b45309;white-space:nowrap;">Chưa scan</span>`;
    const urgentTag = d._urgentMessage
      ? `<div style="margin-top:4px;font-size:11px;color:#b91c1c;background:#fef2f2;border:1px solid #fecaca;padding:2px 7px;border-radius:4px;display:inline-block;font-weight:600;">⏰ ${d._urgentMessage}</div>`
      : "";
    const stepsHtml = (d.timeline || []).map((st) => {
      const t = st.timestamp ? new Date(st.timestamp).toLocaleTimeString("vi-VN") : "--";
      return `<div style="font-size:11.5px;color:#334155;padding:2px 0;border-left:2px solid #93c5fd;padding-left:8px;margin-bottom:3px;">` +
        `<strong>${t}</strong> · Mã ${st.fromStatus} → <strong>Mã ${st.toStatus}</strong> · ${st.actionLabel || ""}` +
        `${st.assignee ? ` <em>(${st.assignee})</em>` : ""}</div>`;
    }).join("") || `<div style="font-size:11.5px;color:#64748b;">Chưa có bước ghi nhận.</div>`;
    const flagBtn = d.syncStatus === "suspected_unsynced"
      ? `<span style="font-size:11px;color:#b91c1c;font-weight:600;white-space:nowrap;">Đã báo ✓</span>`
      : `<button type="button" class="etx-modal-flag-sync" data-id="${d.dossierId}" style="background:#fff7ed;color:#c2410c;border:1px solid #fdba74;border-radius:6px;padding:4px 9px;font-size:11.5px;font-weight:600;cursor:pointer;white-space:nowrap;">⚠️ Treo đồng bộ</button>`;
    return `
      <tr style="border-bottom:1px solid #e2e8f0;${d._urgentMessage ? "background:#fffafa;" : ""}">
        <td style="padding:10px 6px;text-align:center;vertical-align:top;">
          <input type="checkbox" class="etx-modal-row-chk" data-id="${d.dossierId}"${isChecked ? " checked" : ""} style="width:15px;height:15px;cursor:pointer;" />
        </td>
        <td style="padding:10px 10px;vertical-align:top;">
          <div style="display:flex;align-items:center;flex-wrap:wrap;gap:4px;">
            <strong style="color:#0b3d7a;font-size:13px;white-space:nowrap;">${d.dossierId}</strong>${syncTag}
          </div>
          <div style="font-size:11.5px;color:#64748b;margin-top:2px;">TTHC: ${d.procedureCode || "—"}</div>
          ${urgentTag}
          <details style="margin-top:5px;">
            <summary style="cursor:pointer;font-size:11.5px;color:#0284c7;font-weight:600;white-space:nowrap;">Xem timeline (${(d.timeline || []).length} bước)</summary>
            <div style="margin-top:5px;">${stepsHtml}</div>
          </details>
        </td>
        <td style="padding:10px 8px;text-align:center;vertical-align:top;">
          ${buildStatusSelectHtml(d)}
        </td>
        <td style="padding:10px 8px;text-align:center;vertical-align:top;font-size:12px;">
          ${scanText}${kqTag}
        </td>
        <td style="padding:10px 8px;text-align:center;vertical-align:top;white-space:nowrap;">
          ${formatDossierPayBadge(d)}
        </td>
        <td style="padding:10px 8px;text-align:center;vertical-align:top;font-size:12px;color:#475569;white-space:nowrap;">
          ${d.heldHours || 0}h
        </td>
        <td style="padding:10px 8px;text-align:center;vertical-align:top;white-space:nowrap;">
          ${flagBtn}
        </td>
      </tr>`;
  }).join("");
}

function buildDossierListPanelHtml() {
  const chipStyle = "border:1px solid #cbd5e1;background:#f8fafc;color:#334155;" +
    "padding:5px 11px;border-radius:16px;font-size:12px;font-weight:600;" +
    "cursor:pointer;white-space:nowrap;";
  return `
    <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:10px 12px;margin-bottom:10px;">
      <div id="etx-modal-chips" style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;">
        <button type="button" class="etx-filter-chip" data-chip="all" style="${chipStyle}background:#003366;color:#fff;border-color:#003366;">Tất cả</button>
        <button type="button" class="etx-filter-chip" data-chip="urgent" style="${chipStyle}">⏰ Cần xử lý gấp</button>
        <button type="button" class="etx-filter-chip" data-chip="recent" style="${chipStyle}">🕒 Xử lý gần đây</button>
        <button type="button" class="etx-filter-chip" data-chip="active" style="${chipStyle}">⏳ Đang xử lý</button>
        <button type="button" class="etx-filter-chip" data-chip="done" style="${chipStyle}">✅ Đã duyệt / trả</button>
        <button type="button" class="etx-filter-chip" data-chip="sync" style="${chipStyle}">⚠️ Treo đồng bộ</button>
      </div>
      <div style="display:grid;grid-template-columns:1fr 165px 175px;gap:8px;align-items:center;">
        <input id="etx-modal-search" type="text" placeholder="🔍 Tìm theo mã hồ sơ hoặc mã TTHC..." style="height:34px;padding:0 10px;border:1px solid #cbd5e1;border-radius:6px;font-size:12.5px;background:#fff;" />
        <select id="etx-modal-pay-filter" style="height:34px;padding:0 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:12px;background:#fff;">
          <option value="all">Tất cả phí</option>
          <option value="unpaid">Chưa thanh toán</option>
          <option value="paid">Đã thanh toán</option>
          <option value="free">Miễn phí</option>
        </select>
        <select id="etx-modal-dig-filter" style="height:34px;padding:0 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:12px;background:#fff;">
          <option value="all">Tất cả số hóa</option>
          <option value="none">Chưa số hóa (0 file)</option>
          <option value="done">Đã số hóa (≥1 file)</option>
        </select>
      </div>
    </div>
    <div id="etx-modal-bulk-bar" style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:8px 12px;margin-bottom:10px;font-size:12px;">
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
        <span id="etx-bulk-count" style="font-weight:700;color:#1e40af;white-space:nowrap;">Đã chọn: 0 HS</span>
        <select id="etx-bulk-status-select" style="height:30px;padding:0 8px;border:1px solid #93c5fd;border-radius:6px;font-size:12px;background:#fff;font-weight:600;color:#0f172a;">
          <option value="10">Mã 10 — Đã trả KQ</option>
          <option value="9">Mã 9 — Đã xử lý xong</option>
          <option value="6">Mã 6 — Đã thanh toán</option>
          <option value="4">Mã 4 — Đang xử lý</option>
          <option value="2">Mã 2 — Tiếp nhận</option>
        </select>
        <button type="button" id="etx-btn-bulk-apply" style="height:30px;background:#0284c7;color:#fff;border:none;border-radius:6px;padding:0 12px;font-size:12px;font-weight:700;cursor:pointer;white-space:nowrap;">⚡ Cập nhật đã chọn</button>
      </div>
      <button type="button" id="etx-btn-bulk-finish-all" style="height:30px;background:#16a34a;color:#fff;border:none;border-radius:6px;padding:0 12px;font-size:12px;font-weight:700;cursor:pointer;white-space:nowrap;" title="Chốt Mã 10 cho các hồ sơ đã được Lãnh đạo duyệt (Mã 9) trong bộ lọc hiện tại">✅ Chốt Mã 10 cho HS đã duyệt (Mã 9)</button>
    </div>
    <div style="max-height:48vh;overflow-y:auto;border:1px solid #e2e8f0;border-radius:8px;background:#fff;">
      <table style="width:100%;border-collapse:collapse;font-size:12.5px;">
        <thead style="position:sticky;top:0;z-index:2;">
          <tr style="background:#f1f5f9;border-bottom:1px solid #cbd5e1;color:#334155;">
            <th style="padding:9px 6px;text-align:center;width:36px;">
              <input type="checkbox" id="etx-modal-check-all" title="Chọn / bỏ chọn tất cả đang hiển thị" style="width:15px;height:15px;cursor:pointer;" />
            </th>
            <th style="padding:9px 10px;text-align:left;min-width:260px;">Mã hồ sơ &amp; Timeline</th>
            <th style="padding:9px 8px;text-align:center;width:165px;white-space:nowrap;">Trạng thái</th>
            <th style="padding:9px 8px;text-align:center;width:120px;white-space:nowrap;">Số hóa</th>
            <th style="padding:9px 8px;text-align:center;width:105px;white-space:nowrap;">Phí</th>
            <th style="padding:9px 8px;text-align:center;width:65px;white-space:nowrap;">Giữ</th>
            <th style="padding:9px 8px;text-align:center;width:130px;white-space:nowrap;">Thao tác</th>
          </tr>
        </thead>
        <tbody id="etx-modal-dossier-tbody">
          <tr><td colspan="7" style="padding:20px;text-align:center;color:#64748b;">Đang tải danh sách hồ sơ...</td></tr>
        </tbody>
      </table>
    </div>`;
}

function matchesDossierModalFilter(d, state) {
  const cutoff24h = Date.now() - 24 * 60 * 60 * 1000;
  if (state.chip === "urgent" && !d._urgentMessage) return false;
  if (state.chip === "recent") {
    const ts = new Date(d.updatedAt || d.statusEnteredAt || 0).getTime();
    if (ts < cutoff24h) return false;
  }
  if (state.chip === "active" && d.currentStatus >= 9) return false;
  if (state.chip === "done" && d.currentStatus < 9) return false;
  if (state.chip === "sync" && d.syncStatus !== "suspected_unsynced") {
    return false;
  }
  const isPaid = d.paymentStatus === "paid" || hasPassedCode6(d);
  const isFree = !isPaid && (d.paymentStatus === "not_applicable" || d.hasFee === false);
  if (state.pay === "free" && !isFree) return false;
  if (state.pay === "paid" && !isPaid) return false;
  if (state.pay === "unpaid" && (isFree || isPaid)) {
    return false;
  }
  const digCnt = Number(d.digitizedCount) || 0;
  if (state.dig === "none" && digCnt > 0) return false;
  if (state.dig === "done" && digCnt === 0) return false;
  if (!state.q) return true;
  return String(d.dossierId || "").toLowerCase().includes(state.q) ||
    String(d.procedureCode || "").toLowerCase().includes(state.q);
}

function updateModalChipCounts(modal, allDossiers, activeChip) {
  const cutoff24h = Date.now() - 24 * 60 * 60 * 1000;
  const counts = {
    all: allDossiers.length,
    urgent: allDossiers.filter((d) => !!d._urgentMessage).length,
    recent: allDossiers.filter((d) =>
      new Date(d.updatedAt || d.statusEnteredAt || 0).getTime() >= cutoff24h
    ).length,
    active: allDossiers.filter((d) => d.currentStatus < 9).length,
    done: allDossiers.filter((d) => d.currentStatus >= 9).length,
    sync: allDossiers.filter((d) => d.syncStatus === "suspected_unsynced").length,
  };
  const labels = {
    all: "Tất cả",
    urgent: "⏰ Cần xử lý gấp",
    recent: "🕒 Xử lý gần đây",
    active: "⏳ Đang xử lý",
    done: "✅ Đã duyệt / trả",
    sync: "⚠️ Treo đồng bộ",
  };
  modal.querySelectorAll(".etx-filter-chip").forEach((btn) => {
    const key = btn.getAttribute("data-chip");
    const isAct = key === activeChip;
    btn.innerText = `${labels[key]} (${counts[key] || 0})`;
    btn.style.background = isAct ? "#003366" : "#f8fafc";
    btn.style.color = isAct ? "#fff" : "#334155";
    btn.style.borderColor = isAct ? "#003366" : "#cbd5e1";
  });
}

function applyLocalDossierStatusChange(target, nextCode) {
  if (!target) return;
  target.currentStatus = nextCode;
  target.followOnly = false;
  if (nextCode >= 9) target._urgentMessage = "";
  if (nextCode === 6) {
    target.hasFee = true;
    if (target.paymentStatus !== "paid") target.paymentStatus = "qr_pending";
  }
  if (nextCode >= 2 && (target.digitizedCount || 0) === 0) {
    target.digitizedCount = 1;
  }
}

function bindDossierListModalEvents(modal, allDossiers) {
  const searchEl = modal.querySelector("#etx-modal-search");
  const payEl = modal.querySelector("#etx-modal-pay-filter");
  const digEl = modal.querySelector("#etx-modal-dig-filter");
  const tbody = modal.querySelector("#etx-modal-dossier-tbody");
  const checkAllEl = modal.querySelector("#etx-modal-check-all");
  const bulkCountEl = modal.querySelector("#etx-bulk-count");
  const bulkStatusEl = modal.querySelector("#etx-bulk-status-select");
  const bulkApplyBtn = modal.querySelector("#etx-btn-bulk-apply");
  const bulkFinishBtn = modal.querySelector("#etx-btn-bulk-finish-all");
  if (!tbody) return;
  let activeChip = "all";
  let lastFiltered = [];
  const selectedIds = new Set();

  const updateBulkHeader = () => {
    if (bulkCountEl) {
      bulkCountEl.innerText = `Đã chọn: ${selectedIds.size} HS`;
    }
    if (checkAllEl) {
      const visibleIds = lastFiltered.map((d) => d.dossierId);
      checkAllEl.checked = visibleIds.length > 0 &&
        visibleIds.every((id) => selectedIds.has(id));
    }
  };

  const runBulkUpdate = (ids, nextCode) => {
    if (!ids.length) {
      showNotificationToast("⚠️ Chưa chọn hồ sơ nào để cập nhật.");
      return;
    }
    chrome.runtime.sendMessage(
      {
        action: "BULK_UPDATE_DOSSIER_STATUS",
        data: { dossierIds: ids, statusCode: nextCode },
      },
      (res) => {
        if (res && res.success) {
          ids.forEach((id) => {
            const target = allDossiers.find((x) => x.dossierId === id);
            applyLocalDossierStatusChange(target, nextCode);
            selectedIds.delete(id);
          });
          if (res.scoreResult) showFloatingHud(res.scoreResult);
          showNotificationToast(`✅ Đã cập nhật ${ids.length} hồ sơ ➔ Mã ${nextCode}`);
          render();
        }
      }
    );
  };

  const render = () => {
    updateModalChipCounts(modal, allDossiers, activeChip);
    const state = {
      q: (searchEl ? searchEl.value : "").trim().toLowerCase(),
      chip: activeChip,
      pay: payEl ? payEl.value : "all",
      dig: digEl ? digEl.value : "all",
    };
    const list = allDossiers.filter((d) => matchesDossierModalFilter(d, state));
    lastFiltered = list;
    setSafeHtml(tbody, buildDossierTableRowsHtml(list, selectedIds));
    updateBulkHeader();
    tbody.querySelectorAll(".etx-modal-row-chk").forEach((chk) => {
      chk.onchange = () => {
        const id = chk.getAttribute("data-id");
        if (chk.checked) selectedIds.add(id);
        else selectedIds.delete(id);
        updateBulkHeader();
      };
    });
    tbody.querySelectorAll(".etx-modal-status-select").forEach((sel) => {
      sel.onchange = () => {
        const id = sel.getAttribute("data-id");
        const nextCode = Number(sel.value);
        chrome.runtime.sendMessage(
          {
            action: "MANUAL_UPDATE_DOSSIER_STATUS",
            data: {
              dossierId: id,
              statusCode: nextCode,
              note: "Cán bộ điều chỉnh mã trạng thái trực tiếp",
            },
          },
          (res) => {
            if (res && res.success) {
              const target = allDossiers.find((x) => x.dossierId === id);
              applyLocalDossierStatusChange(target, nextCode);
              if (res.scoreResult) showFloatingHud(res.scoreResult);
              showNotificationToast(`Đã đổi ${id} ➔ Mã ${nextCode}`);
              render();
            }
          }
        );
      };
    });
    tbody.querySelectorAll(".etx-modal-flag-sync").forEach((btn) => {
      btn.onclick = () => {
        const id = btn.getAttribute("data-id");
        const reason = prompt(
          `Ghi chú lỗi treo đồng bộ cho hồ sơ ${id}:`,
          "Đã xử lý/đính kèm KQĐT trên phần mềm nhưng DVCQG chưa đồng bộ"
        );
        if (reason === null) return;
        chrome.runtime.sendMessage(
          { action: "FLAG_SYNC_SUSPECT", data: { dossierId: id, reason } },
          () => {
            const target = allDossiers.find((x) => x.dossierId === id);
            if (target) target.syncStatus = "suspected_unsynced";
            render();
          }
        );
      };
    });
  };

  if (checkAllEl) {
    checkAllEl.onchange = () => {
      lastFiltered.forEach((d) => {
        if (checkAllEl.checked) selectedIds.add(d.dossierId);
        else selectedIds.delete(d.dossierId);
      });
      render();
    };
  }
  if (bulkApplyBtn) {
    bulkApplyBtn.onclick = () => {
      const nextCode = Number(bulkStatusEl ? bulkStatusEl.value : 10);
      runBulkUpdate(Array.from(selectedIds), nextCode);
    };
  }
  if (bulkFinishBtn) {
    bulkFinishBtn.onclick = () => {
      // Chốt nhanh chỉ dành cho hồ sơ Lãnh đạo đã duyệt (Mã 9) mà chưa bấm Trả kết quả.
      // Hồ sơ còn ở Mã 2/4/6 phải được xử lý thật trên phần mềm Một cửa, không chốt hộ.
      const pool = selectedIds.size > 0
        ? allDossiers.filter((d) => selectedIds.has(d.dossierId))
        : lastFiltered;
      const ready = pool.filter((d) => Number(d.currentStatus) === 9);
      const notReady = pool.filter((d) => Number(d.currentStatus) < 9);
      if (!ready.length) {
        showNotificationToast(
          notReady.length
            ? `⚠️ ${notReady.length} hồ sơ chưa được Lãnh đạo duyệt (chưa ở Mã 9) — không chốt Mã 10 được.`
            : "✅ Không có hồ sơ Mã 9 nào cần chốt Mã 10."
        );
        return;
      }
      const warn = notReady.length
        ? `\n(Bỏ qua ${notReady.length} hồ sơ chưa ở Mã 9.)`
        : "";
      if (!confirm(
        `Chốt Mã 10 (Đã trả kết quả) cho ${ready.length} hồ sơ đã ở Mã 9?${warn}\n` +
        "Lượt chốt tay được ghi riêng, không tính là thao tác tự ghi nhận và không tự đánh dấu đã thanh toán."
      )) {
        return;
      }
      runBulkUpdate(ready.map((d) => d.dossierId), 10);
    };
  }

  modal.querySelectorAll(".etx-filter-chip").forEach((btn) => {
    btn.onclick = () => {
      activeChip = btn.getAttribute("data-chip") || "all";
      render();
    };
  });
  if (searchEl) searchEl.oninput = render;
  if (payEl) payEl.onchange = render;
  if (digEl) digEl.onchange = render;
  render();
}

function showScoreDetailModal(scoreResult) {
  const b = (scoreResult && scoreResult.breakdown) || {
    digitization: 0, progress: 0, online: 0, payment: 0, satisfaction: 18,
  };
  const total = scoreResult && scoreResult.total > 0
    ? scoreResult.total.toFixed(2)
    : "86.00";
  const contentHtml = `
    <div style="display:flex;gap:8px;margin-bottom:12px;border-bottom:1px solid #e2e8f0;padding-bottom:8px;">
      <button type="button" id="etx-tab-list" style="background:#003366;color:#fff;border:none;padding:6px 14px;border-radius:6px;font-weight:700;font-size:12.5px;cursor:pointer;">📋 Danh sách Hồ sơ của tôi</button>
      <button type="button" id="etx-tab-score" style="background:#e2e8f0;color:#334155;border:none;padding:6px 14px;border-radius:6px;font-weight:700;font-size:12.5px;cursor:pointer;">📊 Chi tiết điểm 766 (${total}/86đ)</button>
    </div>
    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:10px;">
      <div style="background:#fffbeb;border:1px solid #fde68a;border-radius:8px;padding:7px 10px;font-size:11.5px;color:#92400e;">
        <div style="font-weight:700;color:#78350f;">🪪 Kiểm tra thông tin dân cư</div>
        <div style="margin-top:2px;">Bấm “Tra cứu thông tin” để ghi nhận ngay. Với nút tra cứu khác, chờ kết quả trên Một cửa.</div>
      </div>
      <div style="background:#fffbeb;border:1px solid #fde68a;border-radius:8px;padding:7px 10px;font-size:11.5px;color:#92400e;">
        <div style="font-weight:700;color:#78350f;">🖍️ Bôi đen mã hồ sơ mới</div>
        <div style="margin-top:2px;">Quét chọn mã HS để gắn vào danh sách theo dõi</div>
      </div>
      <div style="background:#fffbeb;border:1px solid #fde68a;border-radius:8px;padding:7px 10px;font-size:11.5px;color:#92400e;">
        <div style="font-weight:700;color:#78350f;">💳 Thanh toán hồ sơ trực tuyến</div>
        <div style="margin-top:2px;">Ưu tiên mã QR DVCQG &amp; xuất biên lai (Mã 6)</div>
      </div>
    </div>
    <div id="etx-panel-list">${buildDossierListPanelHtml()}</div>
    <div id="etx-panel-score" style="display:none;">${buildScoreDetailModalHtml(total, b)}</div>
  `;
  const modal = createModalElement(
    "Trợ lý 766 — Danh sách Hồ sơ & Điểm Giám sát",
    contentHtml,
    [{ text: "Đóng", className: "etx766-btn-secondary", onClick: (c) => c() }]
  );
  const dialog = modal.querySelector(".etx766-modal-card");
  if (dialog) {
    dialog.style.width = "92vw";
    dialog.style.maxWidth = "1100px";
  }
  const bodyEl = modal.querySelector(".etx766-modal-body");
  if (bodyEl) {
    bodyEl.style.padding = "16px 20px";
    bodyEl.style.maxHeight = "78vh";
  }
  attachRecordButtonHandler(modal);

  const tabList = modal.querySelector("#etx-tab-list");
  const tabScore = modal.querySelector("#etx-tab-score");
  const panelList = modal.querySelector("#etx-panel-list");
  const panelScore = modal.querySelector("#etx-panel-score");
  if (tabList && tabScore && panelList && panelScore) {
    tabList.onclick = () => {
      panelList.style.display = "block";
      panelScore.style.display = "none";
      tabList.style.background = "#003366";
      tabList.style.color = "#fff";
      tabScore.style.background = "#e2e8f0";
      tabScore.style.color = "#334155";
    };
    tabScore.onclick = () => {
      panelList.style.display = "none";
      panelScore.style.display = "block";
      tabScore.style.background = "#003366";
      tabScore.style.color = "#fff";
      tabList.style.background = "#e2e8f0";
      tabList.style.color = "#334155";
    };
  }

  const showReloadPrompt = () => {
    const tbody = modal.querySelector("#etx-modal-dossier-tbody");
    if (!tbody) return;
    setSafeHtml(
      tbody,
      `<tr><td colspan="6" style="padding:18px;text-align:center;color:#b45309;">` +
        `Extension vừa được tải lại. Vui lòng bấm <b>F5</b> hoặc ` +
        `<button type="button" id="etx-btn-reload-page" ` +
        `style="background:#003366;color:#fff;border:none;padding:4px 10px;` +
        `border-radius:6px;cursor:pointer;font-weight:700;margin-left:4px;">` +
        `🔄 Tải lại trang</button></td></tr>`
    );
    const btn = tbody.querySelector("#etx-btn-reload-page");
    if (btn) btn.onclick = () => window.location.reload();
  };

  try {
    if (!chrome.runtime || !chrome.runtime.id) {
      showReloadPrompt();
      return;
    }
    chrome.runtime.sendMessage({ action: "GET_STATS" }, (stRes) => {
      if (chrome.runtime.lastError || !stRes || !stRes.scoreResult) return;
      const freshTotal = stRes.scoreResult.total > 0
        ? stRes.scoreResult.total.toFixed(2)
        : "86.00";
      if (tabScore) {
        tabScore.innerText = `📊 Chi tiết điểm 766 (${freshTotal}/86đ)`;
      }
      if (panelScore && stRes.scoreResult.breakdown) {
        setSafeHtml(
          panelScore,
          buildScoreDetailModalHtml(freshTotal, stRes.scoreResult.breakdown)
        );
      }
      showFloatingHud(stRes.scoreResult);
    });
    chrome.runtime.sendMessage({ action: "GET_DOSSIER_STATES" }, (res) => {
      if (chrome.runtime.lastError || !res) {
        showReloadPrompt();
        return;
      }
      const map = (res && res.dossierStates) || {};
      const alertMap = {};
      (res.slaAlerts || []).forEach((a) => {
        if (a && a.dossierCode && !alertMap[a.dossierCode]) {
          alertMap[a.dossierCode] = a.message || "Cần xử lý gấp";
        }
      });
      // "Hồ sơ của tôi" = hồ sơ đã có thao tác thật; hồ sơ chỉ bôi đen/mở xem (Mã 1) không tính
      const list = Object.values(map).filter((d) =>
        d && !d.followOnly && Number(d.currentStatus) >= 2
      ).map((d) => ({
        ...d,
        _urgentMessage:
          Number(d.currentStatus) >= 9
            ? ""
            : alertMap[d.dossierId] ||
              (d.hoursToDue !== null && d.hoursToDue !== undefined && d.hoursToDue <= 0
                ? `Quá hạn ${Math.abs(d.hoursToDue)}h`
                : ""),
      })).sort((x, y) =>
        String(y.updatedAt || "").localeCompare(String(x.updatedAt || ""))
      );
      if (tabList) {
        tabList.innerText = `📋 Danh sách Hồ sơ của tôi (${list.length})`;
      }
      bindDossierListModalEvents(modal, list);
    });
  } catch (err) {
    showReloadPrompt();
  }
}

const IDENTITY_BADGES = {
  idle: ["#b45309", "Chưa tra cứu"],
  clicked: ["#15803d", "✓ Đã bấm tra cứu"],
  pending: ["#1d4ed8", "Đang tra cứu"],
  success: ["#15803d", "✓ Đã tra cứu"],
  failed: ["#b91c1c", "Cần tra cứu lại"],
  timeout: ["#b45309", "Cần đối chiếu"],
};
let hudIdentityState = { isDetail: false, phase: "idle" };

function buildFloatingHudHtml(score) {
  const [color, text] = IDENTITY_BADGES[hudIdentityState.phase] || IDENTITY_BADGES.idle;
  const idBadge = hudIdentityState.isDetail
    ? `<span role="status" style="font-size:10.5px;background:${color};color:#fff;padding:2px 7px;` +
      `border-radius:10px;white-space:nowrap;">${text}</span>`
    : `<span style="font-size:10.5px;background:#15803d;padding:2px 7px;` +
      `border-radius:10px;margin-left:4px;">ON</span>`;
  return `
    <span id="etx-hud-score-click" style="cursor:pointer;display:flex;align-items:center;gap:5px;" ` +
      `title="Bấm để mở rộng danh sách hồ sơ & chi tiết điểm 766">` +
      `🛡️ Trợ lý 766: <strong style="color:#38bdf8;">${score}/86 đ</strong>` +
      `${idBadge}` +
    `</span>
    <button id="etx-hud-guide-btn" type="button" style="` +
      `background:linear-gradient(135deg, #0284c7, #0369a1);color:#fff;` +
      `border:none;padding:3px 10px;border-radius:12px;font-size:11.5px;` +
      `font-weight:700;cursor:pointer;display:flex;align-items:center;` +
      `gap:4px;box-shadow:0 2px 4px rgba(0,0,0,0.25);" ` +
      `title="Xem cẩm nang hướng dẫn các bước 766">` +
      `💡 Trợ lý 766` +
    `</button>
  `;
}

let lastHudScoreResult = null;

function updateFloatingHudIdentityBadge(phase, isDetailPage) {
  if (window !== window.top) return;
  hudIdentityState = {
    isDetail: Boolean(isDetailPage),
    phase,
  };
  const host = document.getElementById("etx766-shadow-host");
  if (!host || !host.shadowRoot) return;
  const hud = host.shadowRoot.querySelector("#etx766-floating-hud");
  if (hud) {
    showFloatingHud(lastHudScoreResult);
  }
}

function bindFloatingHudEvents(hud, scoreResult) {
  const scoreEl = hud.querySelector("#etx-hud-score-click");
  if (scoreEl) {
    scoreEl.onclick = () => showScoreDetailModal(scoreResult);
  }
  const guideBtn = hud.querySelector("#etx-hud-guide-btn");
  if (guideBtn) {
    guideBtn.onclick = (e) => {
      e.stopPropagation();
      if (typeof window.openProcedureGuide === "function") {
        window.openProcedureGuide();
      }
    };
  }
}

function showFloatingHud(scoreResult) {
  if (window !== window.top) return;
  if (scoreResult) lastHudScoreResult = scoreResult;
  const effectiveScore = scoreResult || lastHudScoreResult;
  const root = ensureShadowRoot();
  let hud = root.querySelector("#etx766-floating-hud");
  if (!hud) {
    hud = document.createElement("div");
    hud.id = "etx766-floating-hud";
    hud.style = "position:fixed;bottom:24px;right:24px;background:#003366;" +
      "color:#fff;padding:8px 14px;border-radius:26px;font-size:13px;" +
      "font-weight:700;display:flex;align-items:center;gap:10px;" +
      "box-shadow:0 6px 18px rgba(0,0,0,0.3);z-index:999999;" +
      "pointer-events:auto;";
    root.appendChild(hud);
  }
  const score = effectiveScore && effectiveScore.total > 0
    ? effectiveScore.total.toFixed(2)
    : "86.00";
  setSafeHtml(hud, buildFloatingHudHtml(score));
  bindFloatingHudEvents(hud, effectiveScore);
}

const CHECKLIST_COLLAPSE_KEY = "ETX766_CHECKLIST_COLLAPSED";

function loadChecklistCollapsed() {
  try {
    return localStorage.getItem(CHECKLIST_COLLAPSE_KEY) === "1";
  } catch (e) {
    return false;
  }
}

function saveChecklistCollapsed(collapsed) {
  try {
    localStorage.setItem(CHECKLIST_COLLAPSE_KEY, collapsed ? "1" : "0");
  } catch (e) {
    // Ignored when localStorage is restricted
  }
}

let isChecklistCollapsed = loadChecklistCollapsed();

function buildKpiRowHtml(item) {
  const [icon, color, bg, border] = item.ok
    ? ["✅", "#15803d", "#f0fdf4", "#bbf7d0"]
    : item.phase === "pending"
      ? ["⏳", "#1d4ed8", "#eff6ff", "#bfdbfe"]
      : item.phase === "failed"
        ? ["⚠️", "#b91c1c", "#fef2f2", "#fecaca"]
        : ["⬜", "#92400e", "#fffbeb", "#fde68a"];
  const locateBtn = item.canLocate
    ? '<button type="button" id="etx-btn-locate-identity" style="margin:5px 5px 0 0;color:#fff;background:#0369a1;border:1px solid #0369a1;border-radius:5px;padding:4px 7px;font-size:11px;font-weight:700;cursor:pointer;">Tìm nút tra cứu</button>'
    : "";
  const actionBtn = !item.ok && item.actionId && item.actionLabel
    ? `<button type="button" id="${item.actionId}" style="` +
      `margin-top:5px;background:white;color:#075985;border:1px solid #7dd3fc;` +
      `border-radius:5px;padding:4px 7px;font-size:11px;font-weight:600;` +
      `cursor:pointer;">${item.actionLabel}</button>`
    : "";
  return `
    <div style="display:flex;align-items:flex-start;gap:6px;padding:5px 7px;` +
      `border-radius:6px;background:${bg};border:1px solid ${border};">
      <span style="font-size:12px;line-height:1.2;">${icon}</span>
      <div style="flex:1;min-width:0;">
        <div style="font-size:11.5px;font-weight:700;color:#0f172a;">${item.label}</div>
        <div style="font-size:11.5px;line-height:1.35;color:${color};margin-top:2px;">${item.note}</div>
        ${locateBtn}${actionBtn}
      </div>
    </div>
  `;
}

function hideKpiMiniChecklist() {
  if (window !== window.top) return;
  const host = document.getElementById("etx766-shadow-host");
  if (!host || !host.shadowRoot) return;
  const box = host.shadowRoot.querySelector("#etx766-kpi-checklist");
  if (box) box.style.display = "none";
}

function buildHighlightReminderItem(dossierCode, isTracked) {
  if (dossierCode && isTracked) {
    return {
      ok: true,
      label: "Bôi đen mã hồ sơ mới",
      note: `Đã theo dõi mã ${dossierCode}`,
    };
  }
  return {
    ok: false,
    label: "Bôi đen mã hồ sơ mới",
    note: dossierCode
      ? `Bôi đen mã ${dossierCode} để gắn vào danh sách theo dõi`
      : "Bôi đen mã hồ sơ mới trên trang để tự nhận diện",
  };
}

function buildPrioritySuggestBanner(items) {
  const pending = items.filter((i) => !i.ok).map((i) => {
    if (i.phase === "pending") return "Chờ kết quả tra cứu dân cư";
    if (i.phase === "failed") return "Tra cứu dân cư lại";
    if (i.phase === "timeout") return "Đối chiếu kết quả dân cư";
    return i.label;
  });
  if (pending.length === 0) {
    return `
      <div style="background:#f0fdf4;border-bottom:1px solid #bbf7d0;` +
        `padding:6px 10px;font-size:10.5px;color:#15803d;font-weight:700;">
        ✅ Đề xuất: Hồ sơ đã đủ bước trọng tâm 766!
      </div>
    `;
  }
  return `
    <div style="background:#fffbeb;border-bottom:1px solid #fde68a;` +
      `padding:6px 10px;font-size:10.5px;color:#92400e;line-height:1.4;">
      <strong>💡 Đề xuất cần làm:</strong> ${pending.slice(0, 3).join(" · ")}
    </div>
  `;
}

function showKpiMiniChecklist(statusObj, dossierCode, isTracked, onConfirmId) {
  if (window !== window.top || !statusObj) return;
  const root = ensureShadowRoot();
  let box = root.querySelector("#etx766-kpi-checklist");
  if (!box) {
    box = document.createElement("div");
    box.id = "etx766-kpi-checklist";
    box.style.cssText =
      "position:fixed;bottom:72px;right:24px;width:min(288px,calc(100vw - 36px));background:#ffffff;" +
      "border:1px solid #cbd5e1;border-radius:10px;z-index:999998;" +
      "box-shadow:0 8px 22px rgba(15,23,42,0.18);pointer-events:auto;" +
      "font-family:-apple-system,Segoe UI,sans-serif;max-height:calc(100vh - 88px);overflow:auto;";
    root.appendChild(box);
  }
  box.style.display = "block";
  const highlightItem = buildHighlightReminderItem(dossierCode, isTracked);
  const identityItem = {
    ...statusObj.identity,
    actionId: statusObj.identity.canConfirm ? "etx-btn-confirm-identity" : "",
    actionLabel: "Tôi đã đối chiếu",
  };
  const items = [
    highlightItem,
    identityItem,
    statusObj.payment,
    statusObj.digitization,
  ];
  const passed = items.filter((i) => i.ok).length;
  const badgeCol = passed === items.length ? "#16a34a" : "#d97706";
  const titleText = dossierCode
    ? `💡 ${dossierCode}`
    : "💡 Đề xuất & Nhắc nhở 766";
  const bodyHtml = isChecklistCollapsed ? "" : `
    ${buildPrioritySuggestBanner(items)}
    <div style="padding:8px;display:flex;flex-direction:column;gap:5px;">
      ${items.map(buildKpiRowHtml).join("")}
    </div>
  `;
  const toggleLbl = isChecklistCollapsed ? "▲" : "—";
  setSafeHtml(box, `
    <div style="background:#003366;color:#fff;padding:7px 10px;display:flex;` +
      `align-items:center;justify-content:space-between;cursor:pointer;" ` +
      `id="etx-kpi-toggle-hdr">
      <span style="font-size:11.5px;font-weight:700;overflow-wrap:anywhere;">${titleText}</span>
      <span style="display:flex;align-items:center;gap:6px;">
        <span style="background:${badgeCol};padding:1px 6px;border-radius:10px;` +
          `font-size:10.5px;font-weight:700;">${passed}/${items.length}</span>
        <span style="font-size:11px;opacity:0.85;">${toggleLbl}</span>
      </span>
    </div>
    ${bodyHtml}
  `);
  const hdr = box.querySelector("#etx-kpi-toggle-hdr");
  if (hdr) {
    hdr.onclick = () => {
      isChecklistCollapsed = !isChecklistCollapsed;
      saveChecklistCollapsed(isChecklistCollapsed);
      showKpiMiniChecklist(statusObj, dossierCode, isTracked, onConfirmId);
    };
  }
  const locateBtn = box.querySelector("#etx-btn-locate-identity");
  if (locateBtn) locateBtn.onclick = () => window.PreflightValidator.locateIdentityButton();
  const confirmBtn = box.querySelector("#etx-btn-confirm-identity");
  if (confirmBtn && typeof onConfirmId === "function") {
    confirmBtn.onclick = (e) => {
      e.stopPropagation();
      if (e.isTrusted) onConfirmId();
    };
  }
}

if (typeof window !== "undefined") {
  window.UIOverlay = {
    ensureShadowRoot,
    setSafeHtml,
    createModalElement,
    showPreflightBlockModal,
    showPreflightRemindModal,
    showTrainingGuideModal,
    showFloatingHud,
    updateFloatingHudIdentityBadge,
    showKpiMiniChecklist,
    hideKpiMiniChecklist,
    showNotificationToast,
    setHostPointerEvents,
  };
}
