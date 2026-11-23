// Controller for Extension Popup Dashboard & Dynamic Workflow Management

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

let activeRecordingSession = null;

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

function renderScoreDiagnostics(stats, scoreResult) {
  if (window.ScoreDiagnostics) {
    const listEl = document.getElementById("diagnostic-deduction-list");
    const badgeEl = document.getElementById("lbl-points-lost-badge");
    window.ScoreDiagnostics.renderDiagnostics(
      listEl, badgeEl, stats, scoreResult
    );
  }
}

function loadDashboardStats() {
  chrome.runtime.sendMessage({ action: "GET_STATS" }, (response) => {
    if (!response || !response.stats) return;
    const { stats, scoreResult } = response;
    renderScoreCard(scoreResult);
    renderMetrics(stats, scoreResult);
    renderScoreBars(scoreResult);
    renderScoreDiagnostics(stats, scoreResult);
    renderWarnings(stats.warningDossiers || []);
    renderRecentDossiers(stats.recentDossiers || []);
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

function renderRecentDossiers(dossiers) {
  const container = document.getElementById("recent-dossier-list");
  if (!container) return;
  container.innerHTML = "";
  if (!dossiers || dossiers.length === 0) {
    container.innerHTML = `
      <div style="font-size:11.5px;color:#64748b;padding:4px 0;">
        Chưa có mã hồ sơ. Bôi đen mã HS khi ghi thao tác hoặc click trên trang!
      </div>`;
    return;
  }
  dossiers.forEach((d) => {
    const item = document.createElement("div");
    item.className = "warning-item";
    const isPay = d.type === "PAYMENT_SUCCESS";
    item.innerHTML = `
      <div style="display:flex;justify-content:space-between;">
        <strong style="color:${isPay ? "#0284c7" : "#003366"};font-size:11.5px;">
          📁 ${d.id}
        </strong>
        <span style="font-size:10px;color:#64748b;">${d.time || ""}</span>
      </div>
      <div style="font-size:11px;color:${isPay ? "#15803d" : "#475569"};">
        ${isPay ? "✔ Đã thanh toán online (+10đ)" : "✔ Ghi nhận thao tác"}
      </div>`;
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
  const stepsBox = document.getElementById("rec-live-steps-container");
  const manualBox = document.getElementById("rec-manual-step-box");

  checkActiveRecordingSession(btnStart, btnStop, msgEl, stepsBox, manualBox);

  btnStart.onclick = async () => {
    const code = document.getElementById("rec-proc-code").value.trim();
    const name = document.getElementById("rec-proc-name").value.trim() || `Thủ tục ${code}`;
    if (!code) {
      alert("Vui lòng nhập Mã TTHC trước khi bắt đầu!");
      return;
    }
    chrome.runtime.sendMessage({ action: "START_RECORDING", code, name }, async () => {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab) chrome.tabs.sendMessage(tab.id, { action: "START_RECORDING", code, name });

      activeRecordingSession = { procedureCode: code, procedureName: name, steps: [] };
      btnStart.style.display = "none";
      btnStop.style.display = "block";
      stepsBox.style.display = "block";
      manualBox.style.display = "block";
      msgEl.innerHTML = `<span style="color:#ef4444;font-size:11.5px;font-weight:600;">🔴 ĐANG GHI NHẬN: Click vào nút trên web hoặc thêm bước bên dưới!</span>`;
      renderLiveSteps([]);
    });
  };

  btnStop.onclick = async () => {
    finishRecordingFromPopup(btnStart, btnStop, msgEl, stepsBox, manualBox);
  };

  setupManualStepAdder();
}

function checkActiveRecordingSession(btnStart, btnStop, msgEl, stepsBox, manualBox) {
  chrome.runtime.sendMessage({ action: "GET_RECORDING_SESSION" }, (res) => {
    if (res && res.session && res.session.isActive) {
      activeRecordingSession = res.session;
      btnStart.style.display = "none";
      btnStop.style.display = "block";
      stepsBox.style.display = "block";
      manualBox.style.display = "block";
      document.getElementById("rec-proc-code").value = res.session.procedureCode || "";
      document.getElementById("rec-proc-name").value = res.session.procedureName || "";
      msgEl.innerHTML = `<span style="color:#ef4444;font-size:11.5px;font-weight:600;">🔴 ĐANG GHI NHẬN: Thanh công cụ đang mở trên trang web.</span>`;
      renderLiveSteps(res.session.steps || []);
    }
  });
}

function setupManualStepAdder() {
  const btnAdd = document.getElementById("btn-manual-add-step");
  if (!btnAdd) return;
  btnAdd.onclick = () => {
    const nameInput = document.getElementById("manual-step-name");
    const statusSelect = document.getElementById("manual-step-status");
    const actionName = nameInput.value.trim() || "Thao tác";
    const statusCode = parseInt(statusSelect.value, 10);

    const steps = (activeRecordingSession && activeRecordingSession.steps) || [];
    const newStep = {
      order: steps.length + 1,
      actionName: actionName,
      statusCode: statusCode,
      requiresScan: statusCode === 2,
      requiresSignedResult: statusCode === 10,
    };
    steps.push(newStep);
    if (!activeRecordingSession) {
      const code = document.getElementById("rec-proc-code").value.trim() || "TTHC_MOI";
      activeRecordingSession = { procedureCode: code, procedureName: code, steps: [] };
    }
    activeRecordingSession.steps = steps;
    chrome.storage.local.set({ ETX_766_RECORDING_SESSION: { ...activeRecordingSession, isActive: true } });
    renderLiveSteps(steps);
    nameInput.value = "";
  };
}

function renderLiveSteps(steps) {
  const countEl = document.getElementById("lbl-live-step-count");
  const listEl = document.getElementById("rec-live-step-list");
  if (countEl) countEl.innerText = steps.length;
  if (!listEl) return;
  if (steps.length === 0) {
    listEl.innerHTML = `<span style="color:#94a3b8;font-style:italic;">Chưa có bước nào. Hãy click nút trên web Một cửa hoặc nhập ở trên!</span>`;
    return;
  }
  listEl.innerHTML = steps.map((s) => `
    <div style="padding:2px 0;color:#334155;">
      <strong>Bước ${s.order}:</strong> "${s.actionName}" ➔ <span style="color:#0284c7;font-weight:bold;">Mã ${s.statusCode}</span>
    </div>
  `).join("");
}

function finishRecordingFromPopup(btnStart, btnStop, msgEl, stepsBox, manualBox) {
  const code = document.getElementById("rec-proc-code").value.trim() || (activeRecordingSession && activeRecordingSession.procedureCode) || "TTHC_1";
  const name = document.getElementById("rec-proc-name").value.trim() || (activeRecordingSession && activeRecordingSession.procedureName) || `Thủ tục ${code}`;
  const steps = (activeRecordingSession && activeRecordingSession.steps && activeRecordingSession.steps.length > 0)
    ? activeRecordingSession.steps
    : [
        { order: 1, actionName: "Tiếp nhận hồ sơ", statusCode: 2, requiresScan: true },
        { order: 2, actionName: "Trả kết quả", statusCode: 10, requiresSignedResult: true }
      ];

  const workflow = {
    procedureCode: code,
    procedureName: name,
    department: "Bộ phận Một cửa",
    targetDays: 5,
    steps: steps,
    recordedAt: new Date().toISOString(),
  };

  chrome.runtime.sendMessage({ action: "SAVE_WORKFLOW", workflow: workflow }, () => {
    downloadWorkflowJson(workflow);
    btnStart.style.display = "block";
    btnStop.style.display = "none";
    stepsBox.style.display = "none";
    manualBox.style.display = "none";
    msgEl.innerHTML = `<span style="color:#16a34a;font-size:11.5px;font-weight:600;">✅ Đã lưu thủ tục "${code}" (${steps.length} bước) & Tải xuống JSON!</span>`;
    loadWorkflowsList();
  });
}

function downloadWorkflowJson(workflow) {
  const jsonStr = JSON.stringify(workflow, null, 2);
  const blob = new Blob([jsonStr], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `kich-ban-thao-tac-${workflow.procedureCode || "766"}.json`;
  a.click();
  URL.revokeObjectURL(url);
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

function deleteWorkflow(code) {
  if (!confirm(`Bạn có chắc chắn muốn xóa thủ tục "${code}"?`)) return;
  chrome.runtime.sendMessage({ action: "DELETE_WORKFLOW", code }, (res) => {
    if (res && res.success) {
      loadWorkflowsList();
    }
  });
}

function loadWorkflowsList() {
  const container = document.getElementById("workflow-list");
  if (!container) return;
  chrome.runtime.sendMessage({ action: "GET_WORKFLOWS" }, (response) => {
    if (!response || !response.workflows) return;
    container.innerHTML = "";
    const list = Object.values(response.workflows);
    if (list.length === 0) {
      container.innerHTML = `<div style="font-size:11px;color:#64748b;padding:4px 0;">Chưa có kịch bản nào. Hãy bấm 'Nạp 03 Kịch bản mẫu', hoặc bấm 'Bắt đầu Ghi thao tác'!</div>`;
      return;
    }
    list.forEach((wf) => {
      const div = document.createElement("div");
      div.className = "workflow-summary-item";
      div.style = "display:flex;justify-content:space-between;align-items:center;padding:6px 8px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:4px;margin-bottom:4px;";
      div.innerHTML = `
        <div style="flex:1;overflow:hidden;padding-right:6px;">
          <strong style="color:#003366;font-size:11.5px;">${wf.procedureCode}</strong>
          <span style="color:#64748b;font-size:10.5px;margin-left:4px;">(${(wf.steps || []).length} bước)</span>
        </div>
        <div style="display:flex;gap:4px;">
          <button class="btn btn-primary btn-dl-wf" style="padding:2px 6px;font-size:10px;">Tải JSON</button>
          <button class="btn btn-danger-sm btn-del-wf" style="padding:2px 6px;font-size:10px;background:#fee2e2;color:#dc2626;border:1px solid #fca5a5;">🗑️ Xóa</button>
        </div>
      `;
      div.querySelector(".btn-dl-wf").onclick = () => downloadWorkflowJson(wf);
      div.querySelector(".btn-del-wf").onclick = () => deleteWorkflow(wf.procedureCode);
      container.appendChild(div);
    });
  });
}

function setupPdfWorkflowsLoader() {
  const btnLoad = document.getElementById("btn-load-pdf-samples");
  if (btnLoad) {
    btnLoad.onclick = () => {
      chrome.runtime.sendMessage({ action: "LOAD_PDF_WORKFLOWS" }, (res) => {
        if (res && res.success) {
          alert(`Đã nạp thành công ${res.count} kịch bản chuẩn Một cửa Bộ KH&CN!`);
          loadWorkflowsList();
        }
      });
    };
  }

  const btnRefresh = document.getElementById("btn-refresh-score");
  if (btnRefresh) {
    btnRefresh.onclick = () => {
      loadDashboardStats();
    };
  }
}

function renderOfficerPreview(box, data) {
  const { name, ward, score, tier, b, nowStr } = data;
  box.style.display = "block";
  box.innerHTML = `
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
      <div style="margin-top:8px;padding:8px;background:#f8fafc;` +
        `border:1px solid #e2e8f0;border-radius:6px;font-size:11.5px;">
        <div>• 1. Số hóa hồ sơ: <strong>${b.digitization || 0}/22 đ</strong></div>
        <div>• 2. Tiến độ giải quyết: <strong>${b.progress || 0}/20 đ</strong></div>
        <div>• 3. DVC trực tuyến: <strong>${b.online || 0}/10 đ</strong></div>
        <div>• 4. Thanh toán online: <strong>${b.payment || 0}/10 đ</strong></div>
      </div>
      <div style="margin-top:8px;color:#0369a1;font-size:11px;font-style:italic;">
        ℹ️ Chế độ xem trước: Bản ghi giám sát sẵn sàng gửi lên máy chủ C12!
      </div>
    </div>
  `;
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
    renderOfficerPreview(previewBox, { name, ward, score, tier, b, nowStr });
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

document.addEventListener("DOMContentLoaded", () => {
  initTabs();
  loadDashboardStats();
  renderGuideList();
  setupRecorderControls();
  setupExportImport();
  setupPdfWorkflowsLoader();
  loadWorkflowsList();
  setupOfficerReport();
});
