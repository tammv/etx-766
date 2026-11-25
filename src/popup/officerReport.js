// Officer Report Module - Handles preview and submission of 766 reports

function buildScoreBreakdownHtml(b) {
  return `
    <div style="margin-top:8px;padding:8px;background:#f8fafc;` +
      `border:1px solid #e2e8f0;border-radius:6px;font-size:11.5px;">
      <div>• 1. Số hóa hồ sơ: <strong>` +
        `${b.digitization || 0}/22 đ</strong></div>
      <div>• 2. Tiến độ giải quyết: <strong>` +
        `${b.progress || 0}/20 đ</strong></div>
      <div>• 3. DVC trực tuyến: <strong>` +
        `${b.online || 0}/10 đ</strong></div>
      <div>• 4. Thanh toán online: <strong>` +
        `${b.payment || 0}/10 đ</strong></div>
    </div>
  `;
}

function buildReportContentHtml(data) {
  const { name, ward, score, tier, b, nowStr } = data;
  return `
    <div style="color:#15803d;font-weight:700;font-size:12.5px;` +
      `margin-bottom:8px;display:flex;align-items:center;gap:6px;">
      <span>✅ BÁO CÁO 766 ĐÃ ĐƯỢC LẬP THÀNH CÔNG!</span>
    </div>
    <div style="font-size:12px;color:#1e293b;line-height:1.6;">
      <div><strong>Họ tên cán bộ:</strong> ${name}</div>
      <div><strong>Đơn vị công tác:</strong> ${ward}</div>
      <div><strong>Thời gian lập:</strong> ${nowStr}</div>
      <div><strong>Điểm đánh giá:</strong> ` +
        `<span style="color:#0284c7;font-weight:800;font-size:13.5px;">` +
        `${score}/86 đ</span> (${tier})</div>
      ${buildScoreBreakdownHtml(b)}
      <div style="margin-top:8px;color:#0369a1;` +
        `font-size:11px;font-style:italic;">
        ℹ️ Chế độ xem trước: Bản ghi sẵn sàng gửi lên máy chủ C12!
      </div>
    </div>
  `;
}

function renderOfficerReportPreview(box, data) {
  box.style.display = "block";
  box.innerHTML = buildReportContentHtml(data);
  box.scrollIntoView({ behavior: "smooth" });
}

function handleOfficerReportSubmit(nameInput, wardInput, previewBox) {
  const name = nameInput ? nameInput.value.trim() : "";
  const ward = wardInput ? wardInput.value.trim() : "";
  if (!name || !ward) {
    alert("Vui lòng nhập đầy đủ Họ tên và Phường/Xã cán bộ!");
    return;
  }
  chrome.storage.local.set({ ETX_766_OFFICER_INFO: { name, ward } });
  chrome.runtime.sendMessage({ action: "GET_STATS" }, (response) => {
    const sc = response && response.scoreResult;
    const score = (sc && sc.total) ? sc.total.toFixed(2) : "50.00";
    const tier = (sc && sc.tier) || "Đang đánh giá";
    const b = (sc && sc.breakdown) || {};
    const nowStr = new Date().toLocaleString("vi-VN");
    renderOfficerReportPreview(
      previewBox,
      { name, ward, score, tier, b, nowStr }
    );
  });
}

function setupOfficerReport() {
  const nameInput = document.getElementById("report-officer-name");
  const wardInput = document.getElementById("report-officer-ward");
  const btnSubmit = document.getElementById("btn-submit-report");
  const previewBox = document.getElementById("report-preview-box");
  if (!btnSubmit) return;

  chrome.storage.local.get("ETX_766_OFFICER_INFO", (res) => {
    if (res && res.ETX_766_OFFICER_INFO) {
      if (nameInput) nameInput.value = res.ETX_766_OFFICER_INFO.name || "";
      if (wardInput) wardInput.value = res.ETX_766_OFFICER_INFO.ward || "";
    }
  });

  btnSubmit.onclick = () => {
    handleOfficerReportSubmit(nameInput, wardInput, previewBox);
  };
}

if (typeof window !== "undefined") {
  window.OfficerReport = {
    setupOfficerReport,
    handleOfficerReportSubmit,
  };
}
