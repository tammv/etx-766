// UI Overlay Manager utilizing Shadow DOM for non-intrusive rendering

let shadowContainer = null;
let shadowRoot = null;

function ensureShadowRoot() {
  if (shadowRoot) {
    return shadowRoot;
  }
  shadowContainer = document.createElement("div");
  shadowContainer.id = "etx766-shadow-host";
  document.body.appendChild(shadowContainer);
  shadowRoot = shadowContainer.attachShadow({ mode: "open" });
  injectShadowStyles(shadowRoot);
  return shadowRoot;
}

function injectShadowStyles(root) {
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = chrome.runtime.getURL("src/content/content.css");
  root.appendChild(link);
}

function createModalElement(title, contentHtml, buttons) {
  const root = ensureShadowRoot();
  const backdrop = document.createElement("div");
  backdrop.className = "etx766-overlay-backdrop";

  const card = document.createElement("div");
  card.className = "etx766-modal-card";
  card.innerHTML = `
    <div class="etx766-modal-header">
      <h3 style="margin:0;font-size:16px;">${title}</h3>
      <span class="etx766-close-btn" style="cursor:pointer;font-size:20px;">&times;</span>
    </div>
    <div class="etx766-modal-body">${contentHtml}</div>
    <div class="etx766-modal-footer"></div>
  `;

  card.querySelector(".etx766-close-btn").onclick = () => {
    backdrop.remove();
  };

  const footer = card.querySelector(".etx766-modal-footer");
  buttons.forEach((btn) => {
    const buttonEl = document.createElement("button");
    buttonEl.className = btn.className || "etx766-btn-secondary";
    buttonEl.innerText = btn.text;
    buttonEl.onclick = () => {
      btn.onClick(() => backdrop.remove());
    };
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
        <strong style="font-size:14px;">🛑 CẢNH BÁO BẪY TRỪ ĐIỂM 766</strong>
        <p style="margin:4px 0 0;">${message}</p>
      </div>
    </div>
    <div style="background:#f8fafc;padding:12px;border-radius:6px;font-size:12.5px;">
      <strong>Chi tiết tiền kiểm bắt buộc:</strong>
      <ul style="margin:6px 0 0;padding-left:18px;">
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
    <div style="margin-bottom:12px;">
      <h4 style="margin:0 0 4px;color:#003366;">${procedure.procedureName}</h4>
      <p style="margin:0;color:#64748b;font-size:12px;">Lĩnh vực: ${procedure.department || "Chưa cấu hình"}</p>
    </div>
    <div class="etx766-alert-box etx766-alert-success">
      <div>
        <strong>📌 Chuẩn thời gian xử lý: ${procedure.targetDays || 0} ngày làm việc</strong>
        <p style="margin:4px 0 0;">Số bước thao tác chuẩn: ${steps.length} bước.</p>
      </div>
    </div>
    <div style="margin-top:10px;">
      <strong>Checklist giấy tờ bắt buộc:</strong>
      <ul style="margin:6px 0;padding-left:18px;font-size:12.5px;">
        ${reqDocs.map((doc) => `<li>${doc}</li>`).join("")}
      </ul>
    </div>
    ${procedure.guideUrl ? `
    <div style="margin-top:14px;">
      <a href="${procedure.guideUrl}" target="_blank" style="color:#0066cc;font-weight:600;text-decoration:none;">
        👉 Mở Link tài liệu / video hướng dẫn
      </a>
    </div>` : ""}
  `;
  createModalElement(title, contentHtml, [
    {
      text: "Đóng",
      className: "etx766-btn-secondary",
      onClick: (close) => close(),
    },
  ]);
}

function showFloatingHud(scoreResult) {
  const root = ensureShadowRoot();
  let hud = root.querySelector("#etx766-floating-hud");
  if (!hud) {
    hud = document.createElement("div");
    hud.id = "etx766-floating-hud";
    hud.style = "position:fixed;bottom:20px;right:20px;background:#003366;color:#fff;padding:8px 14px;border-radius:24px;font-size:12px;font-weight:700;display:flex;align-items:center;gap:8px;box-shadow:0 4px 14px rgba(0,0,0,0.25);z-index:999999;cursor:pointer;";
    hud.title = "Click để xem chi tiết điểm 766 hôm nay";
    root.appendChild(hud);
  }
  const score = scoreResult && scoreResult.total > 0 ? scoreResult.total.toFixed(2) : "--";
  hud.innerHTML = `<span>🛡️ 766 Hôm nay: <strong style="color:#38bdf8;">${score}/86 đ</strong></span>`;
}

if (typeof window !== "undefined") {
  window.UIOverlay = {
    ensureShadowRoot,
    createModalElement,
    showPreflightBlockModal,
    showTrainingGuideModal,
    showFloatingHud,
  };
}
