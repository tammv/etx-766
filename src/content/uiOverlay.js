// UI Overlay Manager utilizing Shadow DOM with inlined styles

let shadowContainer = null;
let shadowRoot = null;

const INLINE_STYLES = `
  .etx766-overlay-backdrop {
    position: fixed; top: 0; left: 0; width: 100vw; height: 100vh;
    background: rgba(15, 23, 42, 0.65); backdrop-filter: blur(2px);
    z-index: 2147483647; display: flex; align-items: center; justify-content: center;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    pointer-events: auto !important;
  }
  .etx766-modal-card {
    background: #ffffff; border-radius: 12px; width: 500px; max-width: 92vw;
    box-shadow: 0 20px 30px rgba(0, 0, 0, 0.4); overflow: hidden;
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
  @keyframes etx766FadeIn { from { opacity: 0; transform: scale(0.95); } to { opacity: 1; transform: scale(1); } }
  .etx766-modal-header {
    padding: 14px 18px; background: #003366; color: #ffffff;
    display: flex; align-items: center; justify-content: space-between;
  }
  .etx766-modal-body {
    padding: 18px; font-size: 13px; color: #1e293b; line-height: 1.5;
    max-height: 70vh; overflow-y: auto;
  }
  .etx766-modal-footer {
    padding: 12px 18px; background: #f8fafc; border-top: 1px solid #e2e8f0;
    display: flex; justify-content: flex-end; gap: 8px;
  }
  .etx766-btn-primary { background: #0066cc; color: #fff; border: none; padding: 7px 14px; border-radius: 6px; cursor: pointer; font-weight: 600; }
  .etx766-btn-danger { background: #dc2626; color: #fff; border: none; padding: 7px 14px; border-radius: 6px; cursor: pointer; font-weight: 600; }
  .etx766-btn-secondary { background: #e2e8f0; color: #334155; border: none; padding: 7px 14px; border-radius: 6px; cursor: pointer; font-weight: 500; }
  .etx766-alert-box { padding: 12px; border-radius: 8px; margin-bottom: 10px; font-size: 12.5px; }
  .etx766-alert-danger { background: #fef2f2; border: 1px solid #fecaca; color: #991b1b; }
  .etx766-alert-success { background: #f0fdf4; border: 1px solid #bbf7d0; color: #166534; }
  .etx766-recorder-dock {
    position: fixed; bottom: 20px; left: 50%; transform: translateX(-50%);
    background: #0f172a; color: #fff; padding: 10px 18px; border-radius: 30px;
    box-shadow: 0 10px 25px rgba(0,0,0,0.4); z-index: 2147483646;
    display: flex; align-items: center; gap: 12px; font-size: 12.5px;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    pointer-events: auto !important;
  }
  .etx766-toast {
    position: fixed; top: 20px; right: 20px; z-index: 2147483647;
    background: #0f172a; color: #38bdf8; border: 1px solid #0284c7;
    padding: 9px 16px; border-radius: 20px; font-size: 12.5px; font-weight: 600;
    box-shadow: 0 8px 24px rgba(0,0,0,0.3); pointer-events: auto !important;
    animation: etx766FadeIn 0.25s ease-out;
  }
`;

function setHostPointerEvents(enabled) {
  if (shadowContainer) {
    shadowContainer.style.pointerEvents = enabled ? "auto" : "none";
    if (enabled) {
      shadowContainer.style.width = "100vw";
      shadowContainer.style.height = "100vh";
    } else {
      shadowContainer.style.width = "0";
      shadowContainer.style.height = "0";
    }
  }
}

function ensureShadowRoot() {
  if (shadowRoot) return shadowRoot;
  shadowContainer = document.createElement("div");
  shadowContainer.id = "etx766-shadow-host";
  shadowContainer.style = "position:fixed;top:0;left:0;width:0;height:0;" +
    "z-index:2147483647;pointer-events:none;";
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

function createModalElement(title, contentHtml, buttons) {
  const root = ensureShadowRoot();
  setHostPointerEvents(true);
  const backdrop = document.createElement("div");
  backdrop.className = "etx766-overlay-backdrop";

  const card = document.createElement("div");
  card.className = "etx766-modal-card";
  card.innerHTML = `
    <div class="etx766-modal-header">
      <h3 style="margin:0;font-size:15px;">${title}</h3>
      <span class="etx766-close-btn" style="cursor:pointer;font-size:20px;line-height:1;">&times;</span>
    </div>
    <div class="etx766-modal-body">${contentHtml}</div>
    <div class="etx766-modal-footer"></div>
  `;

  const closeModal = () => {
    backdrop.remove();
    setHostPointerEvents(false);
  };

  card.querySelector(".etx766-close-btn").onclick = closeModal;

  const footer = card.querySelector(".etx766-modal-footer");
  buttons.forEach((btn) => {
    const buttonEl = document.createElement("button");
    buttonEl.className = btn.className || "etx766-btn-secondary";
    buttonEl.innerText = btn.text;
    buttonEl.onclick = () => btn.onClick(closeModal);
    footer.appendChild(buttonEl);
  });

  backdrop.appendChild(card);
  root.appendChild(backdrop);
  return backdrop;
}

function showPreflightBlockModal(title, message, details) {
  const contentHtml = `
    <div class="etx766-alert-box etx766-alert-danger">
      <div>
        <strong style="font-size:13.5px;">🛑 CẢNH BÁO TIỀN KIỂM 766</strong>
        <p style="margin:4px 0 0;">${message}</p>
      </div>
    </div>
    <div style="background:#f8fafc;padding:10px;border-radius:6px;font-size:12px;">
      <strong>Yêu cầu cần khắc phục:</strong>
      <ul style="margin:4px 0 0;padding-left:16px;">
        ${details.map((d) => `<li>${d}</li>`).join("")}
      </ul>
    </div>
  `;
  createModalElement(title, contentHtml, [
    {
      text: "Đã hiểu - Để tôi bổ sung ngay",
      className: "etx766-btn-primary",
      onClick: (close) => close(),
    },
  ]);
}

function showTrainingGuideModal(procedure) {
  const title = `Hướng dẫn TTHC: ${procedure.procedureCode || "Nghiệp vụ"}`;
  const reqDocs = procedure.requiredDocuments || [];
  const steps = procedure.steps || [];
  const contentHtml = `
    <div style="margin-bottom:10px;">
      <h4 style="margin:0 0 4px;color:#003366;">${procedure.procedureName}</h4>
      <p style="margin:0;color:#64748b;font-size:11.5px;">Lĩnh vực: ${procedure.department || "Chưa cấu hình"}</p>
    </div>
    <div class="etx766-alert-box etx766-alert-success">
      <div>
        <strong>📌 Chuẩn thời gian: ${procedure.targetDays || 0} ngày làm việc</strong>
        <p style="margin:2px 0 0;">Quy trình gồm ${steps.length} bước đã học.</p>
      </div>
    </div>
    <div style="margin-top:8px;">
      <strong>Thành phần giấy tờ bắt buộc:</strong>
      <ul style="margin:4px 0;padding-left:16px;font-size:12px;">
        ${reqDocs.map((doc) => `<li>${doc}</li>`).join("")}
      </ul>
    </div>
    ${procedure.guideUrl ? `
    <div style="margin-top:10px;">
      <a href="${procedure.guideUrl}" target="_blank" style="color:#0066cc;font-weight:600;text-decoration:none;">
        👉 Mở Link tài liệu / video hướng dẫn
      </a>
    </div>` : ""}
  `;
  createModalElement(title, contentHtml, [
    { text: "Đóng", className: "etx766-btn-secondary", onClick: (close) => close() },
  ]);
}

function showNotificationToast(message) {
  const root = ensureShadowRoot();
  const existing = root.querySelector(".etx766-toast");
  if (existing) existing.remove();

  const toast = document.createElement("div");
  toast.className = "etx766-toast";
  toast.innerText = message;
  root.appendChild(toast);

  setTimeout(() => {
    if (toast.parentNode) toast.remove();
  }, 3200);
}

function showScoreDetailModal(scoreResult) {
  const b = (scoreResult && scoreResult.breakdown) || {
    digitization: 0,
    progress: 0,
    online: 0,
    payment: 0,
    satisfaction: 18,
  };
  const total = scoreResult && scoreResult.total > 0
    ? scoreResult.total.toFixed(2)
    : "86.00";

  const contentHtml = `
    <div style="background:#003366;color:#fff;padding:12px;border-radius:8px;margin-bottom:12px;text-align:center;">
      <div style="font-size:11px;opacity:0.8;">TỔNG ĐIỂM BỘ CHỈ SỐ 766 HÔM NAY</div>
      <div style="font-size:24px;font-weight:800;color:#38bdf8;margin:2px 0;">${total}/86.00 đ</div>
      <span style="background:rgba(255,255,255,0.2);padding:2px 8px;border-radius:10px;font-size:11px;">🟢 Đang tự động giám sát tiền kiểm</span>
    </div>
    <div style="font-size:12px;display:flex;flex-direction:column;gap:6px;">
      <div style="display:flex;justify-content:space-between;background:#f8fafc;padding:6px 8px;border-radius:4px;">
        <span>1. Số hóa hồ sơ:</span><strong>${b.digitization}/22 đ</strong>
      </div>
      <div style="display:flex;justify-content:space-between;background:#f8fafc;padding:6px 8px;border-radius:4px;">
        <span>2. Tiến độ giải quyết:</span><strong>${b.progress}/20 đ</strong>
      </div>
      <div style="display:flex;justify-content:space-between;background:#f8fafc;padding:6px 8px;border-radius:4px;">
        <span>3. DVC trực tuyến:</span><strong>${b.online}/10 đ</strong>
      </div>
      <div style="display:flex;justify-content:space-between;background:#f8fafc;padding:6px 8px;border-radius:4px;">
        <span>4. Thanh toán trực tuyến:</span><strong>${b.payment}/10 đ</strong>
      </div>
      <div style="display:flex;justify-content:space-between;background:#f8fafc;padding:6px 8px;border-radius:4px;">
        <span>5. Mức độ hài lòng:</span><strong>${b.satisfaction}/18 đ</strong>
      </div>
    </div>
    <div style="margin-top:10px;padding:8px;background:#f1f5f9;border-radius:6px;text-align:center;">
      <button id="etx-btn-start-record-page" style="background:#dc2626;color:#fff;border:none;padding:6px 12px;border-radius:6px;cursor:pointer;font-weight:700;font-size:11.5px;">
        🔴 Bắt đầu Ghi & Gán mã Thao tác trên trang này
      </button>
    </div>
  `;

  const modal = createModalElement("Bảng điểm Giám sát Tiền kiểm 766", contentHtml, [
    { text: "Đóng", className: "etx766-btn-secondary", onClick: (close) => close() },
  ]);

  const recBtn = modal.querySelector("#etx-btn-start-record-page");
  if (recBtn) {
    recBtn.onclick = () => {
      modal.remove();
      const code = prompt("Nhập mã TTHC cần ghi nhận:", "TTHC_01");
      if (code) {
        window.WorkflowRecorder.startRecording(code.trim(), `Thủ tục ${code.trim()}`);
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
    hud.style = "position:fixed;bottom:20px;right:20px;background:#003366;" +
      "color:#fff;padding:8px 14px;border-radius:24px;font-size:12px;" +
      "font-weight:700;display:flex;align-items:center;gap:8px;" +
      "box-shadow:0 4px 14px rgba(0,0,0,0.25);z-index:999999;cursor:pointer;" +
      "pointer-events:auto;";
    hud.title = "Bấm để xem chi tiết điểm 766 hôm nay";
    root.appendChild(hud);
  }
  const score = scoreResult && scoreResult.total > 0
    ? scoreResult.total.toFixed(2)
    : "86.00";
  hud.innerHTML = `<span>🛡️ Trợ lý 766: <strong style="color:#38bdf8;">${score}/86 đ</strong> <span style="font-size:10px;background:#15803d;padding:2px 6px;border-radius:10px;margin-left:4px;">ON</span></span>`;
  hud.onclick = () => showScoreDetailModal(scoreResult);
}

if (typeof window !== "undefined") {
  window.UIOverlay = {
    ensureShadowRoot,
    createModalElement,
    showPreflightBlockModal,
    showTrainingGuideModal,
    showFloatingHud,
    showNotificationToast,
    setHostPointerEvents,
  };
}
