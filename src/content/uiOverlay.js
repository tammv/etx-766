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
    root.removeChild(backdrop);
  };

  const footer = card.querySelector(".etx766-modal-footer");
  buttons.forEach((btn) => {
    const buttonEl = document.createElement("button");
    buttonEl.className = btn.className || "etx766-btn-secondary";
    buttonEl.innerText = btn.text;
    buttonEl.onclick = () => {
      btn.onClick(() => root.removeChild(backdrop));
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
      <strong>Chi tiết tiền kiểm:</strong>
      <ul style="margin:6px 0 0;padding-left:18px;">
        ${details.map((d) => `<li>${d}</li>`).join("")}
      </ul>
    </div>
  `;
  createModalElement(title, contentHtml, [
    {
      text: "Đã hiểu - Để tôi sửa",
      className: "etx766-btn-primary",
      onClick: (close) => close(),
    },
  ]);
}

function showTrainingGuideModal(procedure) {
  const title = `Hướng dẫn TTHC: ${procedure.procedureCode}`;
  const reqDocs = procedure.requiredDocuments || [];
  const contentHtml = `
    <div style="margin-bottom:12px;">
      <h4 style="margin:0 0 4px;color:#003366;">${procedure.procedureName}</h4>
      <p style="margin:0;color:#64748b;font-size:12px;">Lĩnh vực: ${procedure.department}</p>
    </div>
    <div class="etx766-alert-box etx766-alert-success">
      <div>
        <strong>📌 Hướng dẫn thao tác chuẩn 10 trạng thái:</strong>
        <p style="margin:4px 0 0;">Thời hạn giải quyết chuẩn: ${procedure.targetDays} ngày làm việc.</p>
      </div>
    </div>
    <div style="margin-top:10px;">
      <strong>Thành phần giấy tờ bắt buộc:</strong>
      <ul style="margin:6px 0;padding-left:18px;font-size:13px;">
        ${reqDocs.map((doc) => `<li>${doc}</li>`).join("")}
      </ul>
    </div>
    <div style="margin-top:14px;">
      <a href="${procedure.guideUrl}" target="_blank" style="color:#0066cc;font-weight:600;text-decoration:none;">
        👉 Mở 1 link tài liệu / video hướng dẫn chi tiết
      </a>
    </div>
  `;
  createModalElement(title, contentHtml, [
    {
      text: "Đóng",
      className: "etx766-btn-secondary",
      onClick: (close) => close(),
    },
  ]);
}

if (typeof window !== "undefined") {
  window.UIOverlay = {
    ensureShadowRoot,
    createModalElement,
    showPreflightBlockModal,
    showTrainingGuideModal,
  };
}
