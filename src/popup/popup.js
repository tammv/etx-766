// Controller for Extension Popup Dashboard & Persistent Workflow Management

const STATUS_GUIDE_DATA = [
  { code: 1, name: "Mới đăng ký", rule: "Kiểm tra đúng kênh; nộp sau 15h00 tính D0 ngày hôm sau." },
  { code: 2, name: "Được tiếp nhận", rule: "🛑 CHẶN NẾU THIẾU FILE SCAN: 100% hồ sơ phải số hóa đầu vào." },
  { code: 3, name: "Không tiếp nhận", rule: "Nêu rõ lý do văn bản; ghi nhận completed_at khóa luồng." },
  { code: 4, name: "Đang xử lý", rule: "Đồng hồ tiến độ đang chạy. Cảnh báo đỏ trước hạn 24-48h." },
  { code: 5, name: "Yêu cầu bổ sung", rule: "🛑 CHỐT CHẶN BỔ SUNG LẦN 2: Chỉ được yêu cầu DUY NHẤT 01 LẦN!" },
  { code: 6, name: "Yêu cầu NVTC", rule: "Bắt buộc chọn thanh toán trực tuyến DVCQG (HinhThuc=2)." },
  { code: 7, name: "Yêu cầu rút", rule: "Cần đơn xin rút chính thức. Vẫn nằm trong mẫu số tính tỷ lệ." },
  { code: 8, name: "Từ chối xử lý", rule: "Cần văn bản ký số Lãnh đạo. Kích hoạt hoàn tiền NVTC nếu có." },
  { code: 9, name: "Đã xử lý xong", rule: "Chốt giờ tiến độ. Chuyển Mã 9 ngay khi duyệt, không để qua đêm." },
  { code: 10, name: "Đã trả kết quả", rule: "🛑 CHẶN NẾU THIẾU KÝ SỐ: Bắt buộc đính kèm File PDF kết quả ký số." },
];

function initTabs() {
  const tabButtons = document.querySelectorAll(".tab-btn");
  tabButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      tabButtons.forEach((b) => b.classList.remove("active"));
      document.querySelectorAll(".tab-content").forEach((c) => c.classList.remove("active"));
      btn.classList.add("active");
      const targetContent = document.getElementById(btn.dataset.tab);
      if (targetContent) targetContent.classList.add("active");
    });
  });
}

function loadDashboardStats() {
  chrome.runtime.sendMessage({ action: "GET_STATS" }, (response) => {
    if (!response || !response.stats) return;
    const { stats, scoreResult } = response;

    renderScoreCard(scoreResult);
    renderMetrics(stats, scoreResult);
    renderScoreBars(scoreResult);
    renderWarnings(stats.warningDossiers || []);
  });
}

function renderScoreCard(scoreResult) {
  if (!scoreResult) return;
  document.getElementById("lbl-score").innerText = scoreResult.total > 0 ? scoreResult.total.toFixed(2) : "--";
  const tierEl = document.getElementById("lbl-tier");
  tierEl.innerText = scoreResult.tier;
  tierEl.style.background = scoreResult.total >= 80 ? "rgba(74, 222, 128, 0.25)" : "rgba(255, 255, 255, 0.2)";
}

function renderMetrics(stats, scoreResult) {
  const rec = stats.totalReceived || 0;
  const comp = stats.totalCompleted || 0;
  const digP = rec > 0 ? Math.round(((stats.digitizedReceived || 0) / rec) * 100) : 0;
  const payP = rec > 0 ? Math.round(((stats.onlinePayments || 0) / rec) * 100) : 0;
  const onlP = rec > 0 ? Math.round(((stats.onlineDossiers || 0) / rec) * 100) : 0;
  const ontP = comp > 0 ? Math.round(((stats.onTimeCompleted || 0) / comp) * 100) : 0;

  document.getElementById("lbl-digitized").innerText = `${digP}%`;
  document.getElementById("lbl-payment").innerText = `${payP}%`;
  document.getElementById("lbl-online").innerText = `${onlP}%`;
  document.getElementById("lbl-ontime").innerText = `${ontP}%`;

  if (scoreResult && scoreResult.breakdown) {
    const b = scoreResult.breakdown;
    document.getElementById("lbl-score-dig").innerText = `${b.digitization}/22 đ`;
    document.getElementById("lbl-score-pay").innerText = `${b.payment}/10 đ`;
    document.getElementById("lbl-score-online").innerText = `${b.online}/10 đ`;
    document.getElementById("lbl-score-prog").innerText = `${b.progress}/20 đ`;
  }
}

function renderScoreBars(scoreResult) {
  if (!scoreResult || !scoreResult.breakdown) return;
  const b = scoreResult.breakdown;

  setBar("bar-dig", "bar-dig-val", b.digitization, 22.0);
  setBar("bar-prog", "bar-prog-val", b.progress, 20.0);
  setBar("bar-online", "bar-online-val", b.online, 10.0);
  setBar("bar-pay", "bar-pay-val", b.payment, 10.0);
  setBar("bar-sat", "bar-sat-val", b.satisfaction, 18.0);
}

function setBar(barId, valId, val, maxVal) {
  const percent = maxVal > 0 ? Math.min(100, Math.round((val / maxVal) * 100)) : 0;
  const barEl = document.getElementById(barId);
  const valEl = document.getElementById(valId);
  if (barEl) barEl.style.width = `${percent}%`;
  if (valEl) valEl.innerText = `${val}/${maxVal} đ (${percent}%)`;
}

function renderWarnings(warnings) {
  const container = document.getElementById("warning-list");
  if (!container) return;
  container.innerHTML = "";
  if (warnings.length === 0) {
    container.innerHTML = `<div style="font-size:12px;color:#16a34a;padding:8px 0;">✅ Hiện tại chưa phát sinh cảnh báo nào!</div>`;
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

  // Check persistent session on popup load
  chrome.runtime.sendMessage({ action: "GET_RECORDING_SESSION" }, (res) => {
    if (res && res.session && res.session.isActive) {
      btnStart.style.display = "none";
      btnStop.style.display = "block";
      document.getElementById("rec-proc-code").value = res.session.procedureCode || "";
      document.getElementById("rec-proc-name").value = res.session.procedureName || "";
      msgEl.innerHTML = `<span style="color:#ef4444;font-size:11.5px;font-weight:600;">🔴 ĐANG GHI NHẬN: Thanh công cụ đang mở trên trang web.</span>`;
    }
  });

  btnStart.onclick = async () => {
    const code = document.getElementById("rec-proc-code").value.trim();
    const name = document.getElementById("rec-proc-name").value.trim();
    if (!code) {
      alert("Vui lòng nhập Mã TTHC trước khi bắt đầu!");
      return;
    }
    chrome.runtime.sendMessage({ action: "START_RECORDING", code, name }, async () => {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab) {
        chrome.tabs.sendMessage(tab.id, { action: "START_RECORDING", code, name });
      }
      btnStart.style.display = "none";
      btnStop.style.display = "block";
      msgEl.innerHTML = `<span style="color:#ef4444;font-size:11.5px;font-weight:600;">🔴 Đã bật ghi nhận! Thanh công cụ đã mở dưới mép trang web.</span>`;
    });
  };

  btnStop.onclick = async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab) {
      chrome.tabs.sendMessage(tab.id, { action: "STOP_RECORDING" }, () => {
        btnStart.style.display = "block";
        btnStop.style.display = "none";
        msgEl.innerHTML = `<span style="color:#16a34a;font-size:11.5px;font-weight:600;">✅ Đã dừng và lưu kịch bản!</span>`;
        loadWorkflowsList();
      });
    }
  };
}

function setupExportImport() {
  const btnExport = document.getElementById("btn-export-json");
  const fileInput = document.getElementById("file-import-json");
  const btnReset = document.getElementById("btn-reset-data");
  const importMsg = document.getElementById("import-status-msg");

  btnExport.onclick = () => {
    chrome.runtime.sendMessage({ action: "EXPORT_WORKFLOWS" }, (response) => {
      if (!response || !response.jsonString) return;
      const blob = new Blob([response.jsonString], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `kich-ban-thao-tac-766-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    });
  };

  fileInput.onchange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target.result;
      chrome.runtime.sendMessage({ action: "IMPORT_WORKFLOWS", jsonString: content }, (res) => {
        if (res && res.success) {
          importMsg.innerHTML = `<span style="color:#16a34a;">✅ Nhập thành công ${res.importedCount} kịch bản!</span>`;
          loadWorkflowsList();
        } else {
          importMsg.innerHTML = `<span style="color:#ef4444;">❌ Lỗi nhập file: ${res.error}</span>`;
        }
      });
    };
    reader.readAsText(file);
  };

  if (btnReset) {
    btnReset.onclick = () => {
      if (confirm("Bạn có chắc chắn muốn đặt lại (xóa) toàn bộ kịch bản và dữ liệu thống kê?")) {
        chrome.runtime.sendMessage({ action: "RESET_DATA" }, () => {
          loadWorkflowsList();
          loadDashboardStats();
          alert("Đã đặt lại dữ liệu sạch thành công!");
        });
      }
    };
  }
}

function loadWorkflowsList() {
  const container = document.getElementById("workflow-list");
  if (!container) return;
  chrome.runtime.sendMessage({ action: "GET_WORKFLOWS" }, (response) => {
    if (!response || !response.workflows) return;
    container.innerHTML = "";
    const list = Object.values(response.workflows);
    if (list.length === 0) {
      container.innerHTML = `<div style="font-size:11px;color:#64748b;padding:4px 0;">Chưa có kịch bản nào. Hãy nhập mã TTHC và bấm 'Bắt đầu Ghi thao tác' hoặc nạp file JSON!</div>`;
      return;
    }
    list.forEach((wf) => {
      const div = document.createElement("div");
      div.className = "workflow-summary-item";
      div.innerHTML = `
        <strong>${wf.procedureCode}</strong>
        <span style="color:#64748b;">${(wf.steps || []).length} bước đã học</span>
      `;
      container.appendChild(div);
    });
  });
}

document.addEventListener("DOMContentLoaded", () => {
  initTabs();
  loadDashboardStats();
  renderGuideList();
  setupRecorderControls();
  setupExportImport();
  loadWorkflowsList();
});
