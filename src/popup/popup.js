// Controller for Extension Popup Dashboard

const STATUS_GUIDE_DATA = [
  { code: 1, name: "Mới đăng ký", rule: "Kiểm tra đúng kênh nộp; lưu ý nộp sau 15h00 tính D0 hôm sau." },
  { code: 2, name: "Được tiếp nhận", rule: "🛑 CHẶN NẾU THIẾU FILE SCAN: 100% hồ sơ phải số hóa đầu vào." },
  { code: 3, name: "Không tiếp nhận", rule: "Phải nêu rõ lý do văn bản; ghi nhận completed_at khóa luồng." },
  { code: 4, name: "Đang xử lý", rule: "Đồng hồ tiến độ đang chạy. Cảnh báo đỏ trước hạn 24-48h." },
  { code: 5, name: "Yêu cầu bổ sung", rule: "🛑 CHỐT CHẶN BỔ SUNG LẦN 2: Chỉ được yêu cầu DUY NHẤT 01 LẦN!" },
  { code: 6, name: "Yêu cầu NVTC", rule: "Bắt buộc chọn thanh toán trực tuyến DVCQG (HinhThuc=2)." },
  { code: 7, name: "Yêu cầu rút", rule: "Cần đơn xin rút chính thức. Vẫn nằm trong mẫu số tính tỷ lệ." },
  { code: 8, name: "Từ chối xử lý", rule: "Cần văn bản ký số Lãnh đạo. Kích hoạt hoàn tiền NVTC nếu có." },
  { code: 9, name: "Đã xử lý xong", rule: "Mốc chốt giờ tiến độ. Chuyển Mã 9 ngay khi duyệt, không để qua đêm." },
  { code: 10, name: "Đã trả kết quả", rule: "🛑 CHẶN NẾU THIẾU KÝ SỐ: Bắt buộc đính kèm File PDF kết quả ký số." },
];

function initTabs() {
  const tabButtons = document.querySelectorAll(".tab-btn");
  tabButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      tabButtons.forEach((b) => b.classList.remove("active"));
      document.querySelectorAll(".tab-content").forEach((c) => c.classList.remove("active"));
      btn.classList.add("active");
      const targetId = btn.dataset.tab;
      const targetContent = document.getElementById(targetId);
      if (targetContent) targetContent.classList.add("active");
    });
  });
}

function loadDashboardStats() {
  chrome.runtime.sendMessage({ action: "GET_STATS" }, (response) => {
    if (!response || !response.stats) return;
    const stats = response.stats;

    const digPercent = stats.totalReceived > 0 
      ? Math.round((stats.digitizedReceived / stats.totalReceived) * 100) : 100;
    const payPercent = stats.totalReceived > 0 
      ? Math.round((stats.onlinePayments / stats.totalReceived) * 100) : 80;
    const onlinePercent = stats.totalReceived > 0 
      ? Math.round((stats.onlineDossiers / stats.totalReceived) * 100) : 90;

    document.getElementById("lbl-digitized").innerText = `${digPercent}%`;
    document.getElementById("lbl-payment").innerText = `${payPercent}%`;
    document.getElementById("lbl-online").innerText = `${onlinePercent}%`;

    renderWarnings(stats.warningDossiers || []);
  });
}

function renderWarnings(warnings) {
  const container = document.getElementById("warning-list");
  if (!container) return;
  container.innerHTML = "";

  if (warnings.length === 0) {
    container.innerHTML = `<div style="font-size:12px;color:#16a34a;">✅ Không có cảnh báo tồn đọng nào!</div>`;
    return;
  }

  warnings.forEach((w) => {
    const item = document.createElement("div");
    item.className = `warning-item ${w.level === "danger" ? "danger" : ""}`;
    item.innerHTML = `
      <div class="warning-dossier">${w.dossierId} (${w.procedureCode})</div>
      <div>${w.message}</div>
    `;
    container.appendChild(item);
  });
}

function renderGuideList() {
  const container = document.getElementById("guide-list");
  if (!container) return;
  container.innerHTML = "";

  STATUS_GUIDE_DATA.forEach((item) => {
    const div = document.createElement("div");
    div.className = "guide-item";
    div.innerHTML = `
      <div class="guide-code">Mã ${item.code}: ${item.name}</div>
      <div class="guide-rule">${item.rule}</div>
    `;
    container.appendChild(div);
  });
}

function setupRecorderControls() {
  const btnStart = document.getElementById("btn-start-record");
  const btnStop = document.getElementById("btn-stop-record");
  const msgEl = document.getElementById("rec-status-msg");

  btnStart.onclick = async () => {
    const code = document.getElementById("rec-proc-code").value.trim();
    const name = document.getElementById("rec-proc-name").value.trim();
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab) return;

    chrome.tabs.sendMessage(tab.id, { action: "START_RECORDING", code, name }, () => {
      btnStart.style.display = "none";
      btnStop.style.display = "block";
      msgEl.innerHTML = `<span style="color:#ef4444;font-size:11.5px;font-weight:600;">🔴 Đang ghi nhận... Click vào nút bấm trên web Một cửa để gắn nhãn.</span>`;
    });
  };

  btnStop.onclick = async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab) return;

    chrome.tabs.sendMessage(tab.id, { action: "STOP_RECORDING" }, (res) => {
      btnStart.style.display = "block";
      btnStop.style.display = "none";
      msgEl.innerHTML = `<span style="color:#16a34a;font-size:11.5px;font-weight:600;">✅ Đã lưu kịch bản thao tác thành công!</span>`;
    });
  };
}

document.addEventListener("DOMContentLoaded", () => {
  initTabs();
  loadDashboardStats();
  renderGuideList();
  setupRecorderControls();
});
