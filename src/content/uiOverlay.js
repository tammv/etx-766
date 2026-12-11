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

function showScoreDetailModal(scoreResult) {
  const b = (scoreResult && scoreResult.breakdown) || {
    digitization: 0, progress: 0, online: 0, payment: 0, satisfaction: 18,
  };
  const total = scoreResult && scoreResult.total > 0
    ? scoreResult.total.toFixed(2)
    : "86.00";
  const contentHtml = buildScoreDetailModalHtml(total, b);
  const modal = createModalElement(
    "Bảng điểm Giám sát Tiền kiểm 766",
    contentHtml,
    [{ text: "Đóng", className: "etx766-btn-secondary", onClick: (c) => c() }]
  );
  attachRecordButtonHandler(modal);
}

function buildFloatingHudHtml(score) {
  return `
    <span id="etx-hud-score-click" style="cursor:pointer;" ` +
      `title="Xem chi tiết điểm 766 hôm nay">` +
      `🛡️ Trợ lý 766: <strong style="color:#38bdf8;">${score}/86 đ</strong> ` +
      `<span style="font-size:10.5px;background:#15803d;padding:2px 7px;` +
      `border-radius:10px;margin-left:4px;">ON</span>` +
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
  const score = scoreResult && scoreResult.total > 0
    ? scoreResult.total.toFixed(2)
    : "86.00";
  setSafeHtml(hud, buildFloatingHudHtml(score));
  bindFloatingHudEvents(hud, scoreResult);
}

let isChecklistCollapsed = false;

function buildKpiRowHtml(item) {
  const icon = item.ok ? "✅" : "⬜";
  const color = item.ok ? "#15803d" : "#b45309";
  const bg = item.ok ? "#f0fdf4" : "#fffbeb";
  const border = item.ok ? "#bbf7d0" : "#fde68a";
  return `
    <div style="display:flex;align-items:flex-start;gap:6px;padding:5px 7px;` +
      `border-radius:6px;background:${bg};border:1px solid ${border};">
      <span style="font-size:12px;line-height:1.2;">${icon}</span>
      <div style="flex:1;min-width:0;">
        <div style="font-size:11.5px;font-weight:700;color:#0f172a;">${item.label}</div>
        <div style="font-size:10.5px;color:${color};margin-top:1px;">${item.note}</div>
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

function showKpiMiniChecklist(statusObj, dossierCode) {
  if (window !== window.top || !statusObj) return;
  const root = ensureShadowRoot();
  let box = root.querySelector("#etx766-kpi-checklist");
  if (!box) {
    box = document.createElement("div");
    box.id = "etx766-kpi-checklist";
    box.style.cssText =
      "position:fixed;bottom:72px;right:24px;width:252px;background:#ffffff;" +
      "border:1px solid #cbd5e1;border-radius:10px;z-index:999998;" +
      "box-shadow:0 8px 22px rgba(15,23,42,0.18);pointer-events:auto;" +
      "font-family:-apple-system,Segoe UI,sans-serif;overflow:hidden;";
    root.appendChild(box);
  }
  box.style.display = "block";
  const items = [statusObj.identity, statusObj.payment, statusObj.digitization];
  const passed = items.filter((i) => i.ok).length;
  const badgeCol = passed === 3 ? "#16a34a" : "#d97706";
  const titleText = dossierCode
    ? `📋 ${dossierCode}`
    : "📋 3 Chỉ số 766";
  const bodyHtml = isChecklistCollapsed ? "" : `
    <div style="padding:8px;display:flex;flex-direction:column;gap:5px;">
      ${items.map(buildKpiRowHtml).join("")}
    </div>
  `;
  const toggleLbl = isChecklistCollapsed ? "▲" : "—";
  setSafeHtml(box, `
    <div style="background:#003366;color:#fff;padding:7px 10px;display:flex;` +
      `align-items:center;justify-content:space-between;cursor:pointer;" ` +
      `id="etx-kpi-toggle-hdr">
      <span style="font-size:11px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:170px;">${titleText}</span>
      <span style="display:flex;align-items:center;gap:6px;">
        <span style="background:${badgeCol};padding:1px 6px;border-radius:10px;` +
          `font-size:10.5px;font-weight:700;">${passed}/3</span>
        <span style="font-size:11px;opacity:0.85;">${toggleLbl}</span>
      </span>
    </div>
    ${bodyHtml}
  `);
  const hdr = box.querySelector("#etx-kpi-toggle-hdr");
  if (hdr) {
    hdr.onclick = () => {
      isChecklistCollapsed = !isChecklistCollapsed;
      showKpiMiniChecklist(statusObj, dossierCode);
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
    showKpiMiniChecklist,
    hideKpiMiniChecklist,
    showNotificationToast,
    setHostPointerEvents,
  };
}
