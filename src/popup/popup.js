// Controller for Extension Popup Dashboard & Dynamic Workflow Management

let activeRecordingSession = null;

function initTabs() {
  const tabButtons = document.querySelectorAll(".tab-btn");
  const contents = document.querySelectorAll(".tab-content");
  tabButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      tabButtons.forEach((b) => b.classList.remove("active"));
      contents.forEach((c) => c.classList.remove("active"));
      btn.classList.add("active");
      const target = document.getElementById(btn.dataset.tab);
      if (target) target.classList.add("active");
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

function setText(id, text) {
  const el = document.getElementById(id);
  if (el) el.innerText = text;
}

function renderScoreCard(scoreResult) {
  if (!scoreResult) return;
  const val = scoreResult.total > 0 ? scoreResult.total.toFixed(2) : "--";
  setText("lbl-score", val);
  const tierEl = document.getElementById("lbl-tier");
  if (tierEl) {
    tierEl.innerText = scoreResult.tier;
    tierEl.style.background = scoreResult.total >= 80
      ? "rgba(74, 222, 128, 0.25)"
      : "rgba(255, 255, 255, 0.2)";
  }
}

function renderMetrics(stats, scoreResult) {
  const rec = stats.totalReceived || 0;
  const comp = stats.totalCompleted || 0;
  const digP = rec > 0
    ? Math.round(((stats.digitizedReceived || 0) / rec) * 100) : 0;
  const payP = rec > 0
    ? Math.round(((stats.onlinePayments || 0) / rec) * 100) : 0;
  const onlP = rec > 0
    ? Math.round(((stats.onlineDossiers || 0) / rec) * 100) : 0;
  const ontP = comp > 0
    ? Math.round(((stats.onTimeCompleted || 0) / comp) * 100) : 0;

  setText("lbl-digitized", `${digP}%`);
  setText("lbl-payment", `${payP}%`);
  setText("lbl-online", `${onlP}%`);
  setText("lbl-ontime", `${ontP}%`);

  if (scoreResult && scoreResult.breakdown) {
    const b = scoreResult.breakdown;
    setText("lbl-score-dig", `${b.digitization}/22 đ`);
    setText("lbl-score-pay", `${b.payment}/10 đ`);
    setText("lbl-score-online", `${b.online}/10 đ`);
    setText("lbl-score-prog", `${b.progress}/20 đ`);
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
  const percent = maxVal > 0
    ? Math.min(100, Math.round((val / maxVal) * 100)) : 0;
  const barEl = document.getElementById(barId);
  const valEl = document.getElementById(valId);
  if (barEl) barEl.style.width = `${percent}%`;
  if (valEl) valEl.innerText = `${val}/${maxVal} đ (${percent}%)`;
}

function renderWarnings(warnings) {
  const container = document.getElementById("warning-list");
  if (!container) return;
  container.innerHTML = "";
  if (!warnings || warnings.length === 0) {
    container.innerHTML =
      `<div style="font-size:12px;color:#16a34a;padding:8px 0;">` +
      `✅ Hiện tại chưa phát sinh cảnh báo nào!</div>`;
    return;
  }
  warnings.forEach((w) => {
    const item = document.createElement("div");
    item.className = "warning-item danger";
    const id = w.id || w.dossierId || "HS-UNKNOWN";
    const reason = w.reason || w.message || "Đôn đốc trước 16h30";
    item.innerHTML =
      `<div class="warning-dossier">${id}</div>` +
      `<div>⚠️ ${reason}</div>`;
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
    const col = isPay ? "#0284c7" : "#003366";
    item.innerHTML = `
      <div style="display:flex;justify-content:space-between;">
        <strong style="color:${col};font-size:11.5px;">📁 ${d.id}</strong>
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
  const guideData = window.STATUS_GUIDE_DATA || [];
  guideData.forEach((item) => {
    const div = document.createElement("div");
    div.className = "guide-item";
    div.innerHTML =
      `<div class="guide-code">Mã ${item.code}: ${item.name}</div>` +
      `<div class="guide-rule">${item.rule}</div>`;
    container.appendChild(div);
  });
}

function updateRecordingControlsUI(bStart, bStop, sBox, mBox, msgEl) {
  bStart.style.display = "none";
  bStop.style.display = "block";
  sBox.style.display = "block";
  mBox.style.display = "block";
  msgEl.innerHTML =
    `<span style="color:#ef4444;font-size:11.5px;font-weight:600;">` +
    `🔴 ĐANG GHI NHẬN: Click vào nút trên web hoặc thêm bước!</span>`;
  renderLiveSteps([]);
}

async function handleStartRecordClick(bStart, bStop, msgEl, sBox, mBox) {
  const code = document.getElementById("rec-proc-code").value.trim();
  const name = document.getElementById("rec-proc-name").value.trim() ||
    `Thủ tục ${code}`;
  if (!code) {
    alert("Vui lòng nhập Mã TTHC trước khi bắt đầu!");
    return;
  }
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const tabUrl = tab ? tab.url : "";
  chrome.runtime.sendMessage({
    action: "START_RECORDING", code, name, serviceUrl: tabUrl,
  }, async () => {
    if (tab) {
      chrome.tabs.sendMessage(tab.id, {
        action: "START_RECORDING", code, name,
      });
    }
    activeRecordingSession = {
      procedureCode: code, procedureName: name, serviceUrl: tabUrl, steps: [],
    };
    updateRecordingControlsUI(bStart, bStop, sBox, mBox, msgEl);
  });
}

function setupRecorderControls() {
  const btnStart = document.getElementById("btn-start-record");
  const btnStop = document.getElementById("btn-stop-record");
  const msgEl = document.getElementById("rec-status-msg");
  const stepsBox = document.getElementById("rec-live-steps-container");
  const manualBox = document.getElementById("rec-manual-step-box");

  checkActiveRecordingSession(btnStart, btnStop, msgEl, stepsBox, manualBox);
  btnStart.onclick = () => {
    handleStartRecordClick(btnStart, btnStop, msgEl, stepsBox, manualBox);
  };
  btnStop.onclick = () => {
    finishRecordingFromPopup(btnStart, btnStop, msgEl, stepsBox, manualBox);
  };
  setupManualStepAdder();
}

function checkActiveRecordingSession(bStart, bStop, msgEl, sBox, mBox) {
  chrome.runtime.sendMessage({ action: "GET_RECORDING_SESSION" }, (res) => {
    if (res && res.session && res.session.isActive) {
      activeRecordingSession = res.session;
      bStart.style.display = "none";
      bStop.style.display = "block";
      sBox.style.display = "block";
      mBox.style.display = "block";
      document.getElementById("rec-proc-code").value =
        res.session.procedureCode || "";
      document.getElementById("rec-proc-name").value =
        res.session.procedureName || "";
      msgEl.innerHTML =
        `<span style="color:#ef4444;font-size:11.5px;font-weight:600;">` +
        `🔴 ĐANG GHI NHẬN: Thanh công cụ đang mở trên trang web.</span>`;
      renderLiveSteps(res.session.steps || []);
    }
  });
}

function appendManualStep(actionName, statusCode) {
  const steps = (activeRecordingSession &&
    activeRecordingSession.steps) || [];
  steps.push({
    order: steps.length + 1,
    actionName,
    statusCode,
    requiresScan: statusCode === 2,
    requiresSignedResult: statusCode === 10,
  });
  if (!activeRecordingSession) {
    const code = document.getElementById("rec-proc-code").value.trim() ||
      "TTHC_MOI";
    activeRecordingSession = {
      procedureCode: code, procedureName: code, steps: [],
    };
  }
  activeRecordingSession.steps = steps;
  chrome.storage.local.set({
    ETX_766_RECORDING_SESSION: { ...activeRecordingSession, isActive: true },
  });
  renderLiveSteps(steps);
}

function setupManualStepAdder() {
  const btnAdd = document.getElementById("btn-manual-add-step");
  if (!btnAdd) return;
  btnAdd.onclick = () => {
    const nameInput = document.getElementById("manual-step-name");
    const statusSelect = document.getElementById("manual-step-status");
    const actionName = nameInput.value.trim() || "Thao tác";
    const statusCode = parseInt(statusSelect.value, 10);
    appendManualStep(actionName, statusCode);
    nameInput.value = "";
  };
}

function renderLiveSteps(steps) {
  const countEl = document.getElementById("lbl-live-step-count");
  const listEl = document.getElementById("rec-live-step-list");
  if (countEl) countEl.innerText = steps.length;
  if (!listEl) return;
  if (steps.length === 0) {
    listEl.innerHTML =
      `<span style="color:#94a3b8;font-style:italic;">` +
      `Chưa có bước nào. Hãy click nút trên web Một cửa hoặc nhập!</span>`;
    return;
  }
  listEl.innerHTML = steps.map((s) => `
    <div style="padding:2px 0;color:#334155;">
      <strong>Bước ${s.order}:</strong> "${s.actionName}" ➔ ` +
      `<span style="color:#0284c7;font-weight:bold;">Mã ${s.statusCode}</span>
    </div>
  `).join("");
}

function buildRecordedWorkflow(code, name, steps) {
  const serviceUrl = (activeRecordingSession &&
    activeRecordingSession.serviceUrl) || "";
  return {
    procedureCode: code,
    procedureName: name,
    department: "Bộ phận Một cửa",
    targetDays: 5,
    serviceUrl: serviceUrl,
    urlPattern: serviceUrl ? serviceUrl.split("?")[0] : "",
    steps: steps,
    recordedAt: new Date().toISOString(),
  };
}

function finishRecordingFromPopup(bStart, bStop, msgEl, sBox, mBox) {
  const codeIn = document.getElementById("rec-proc-code").value.trim();
  const nameIn = document.getElementById("rec-proc-name").value.trim();
  const sess = activeRecordingSession;
  const code = codeIn || (sess && sess.procedureCode) || "TTHC_1";
  const name = nameIn || (sess && sess.procedureName) || `Thủ tục ${code}`;
  const recorded = (sess && sess.steps) || [];
  const defaultSteps = [
    { order: 1, actionName: "Tiếp nhận", statusCode: 2, requiresScan: true },
    {
      order: 2,
      actionName: "Trả kết quả",
      statusCode: 10,
      requiresSignedResult: true,
    },
  ];
  const steps = recorded.length > 0 ? recorded : defaultSteps;
  const workflow = buildRecordedWorkflow(code, name, steps);
  chrome.runtime.sendMessage({ action: "SAVE_WORKFLOW", workflow }, () => {
    downloadWorkflowJson(workflow);
    bStart.style.display = "block";
    bStop.style.display = "none";
    sBox.style.display = "none";
    mBox.style.display = "none";
    msgEl.innerHTML =
      `<span style="color:#16a34a;font-size:11.5px;font-weight:600;">` +
      `✅ Đã lưu "${code}" (${steps.length} bước) & Tải xuống JSON!</span>`;
    loadWorkflowsList();
  });
}

function downloadBlob(content, filename) {
  const blob = new Blob([content], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function downloadWorkflowJson(workflow) {
  const jsonStr = JSON.stringify(workflow, null, 2);
  downloadBlob(jsonStr, `kich-ban-${workflow.procedureCode || "766"}.json`);
}

function bindExportButton(btn) {
  if (!btn) return;
  btn.onclick = () => {
    chrome.runtime.sendMessage({ action: "EXPORT_WORKFLOWS" }, (res) => {
      if (!res || !res.jsonString) return;
      const d = new Date().toISOString().slice(0, 10);
      downloadBlob(res.jsonString, `kich-ban-766-${d}.json`);
    });
  };
}

function bindImportInput(input, importMsg) {
  if (!input) return;
  input.onchange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      chrome.runtime.sendMessage(
        { action: "IMPORT_WORKFLOWS", jsonString: evt.target.result },
        (res) => {
          const ok = res && res.success;
          importMsg.innerHTML = ok
            ? `<span style="color:#16a34a;">✅ Đã nhập ` +
              `${res.importedCount} kịch bản!</span>`
            : `<span style="color:#ef4444;">❌ Lỗi: ${res.error}</span>`;
          if (ok) loadWorkflowsList();
        }
      );
    };
    reader.readAsText(file);
  };
}

function bindResetButton(btn) {
  if (!btn) return;
  btn.onclick = () => {
    if (confirm("Đặt lại (xóa) toàn bộ kịch bản và dữ liệu?")) {
      chrome.runtime.sendMessage({ action: "RESET_DATA" }, () => {
        loadWorkflowsList();
        loadDashboardStats();
        alert("Đã đặt lại dữ liệu thành công!");
      });
    }
  };
}

function setupExportImport() {
  bindExportButton(document.getElementById("btn-export-json"));
  bindImportInput(
    document.getElementById("file-import-json"),
    document.getElementById("import-status-msg")
  );
  bindResetButton(document.getElementById("btn-reset-data"));
}

function deleteWorkflow(code) {
  if (!confirm(`Xóa thủ tục "${code}"?`)) return;
  chrome.runtime.sendMessage({ action: "DELETE_WORKFLOW", code }, (res) => {
    if (res && res.success) loadWorkflowsList();
  });
}

function renderWorkflowItem(wf) {
  const div = document.createElement("div");
  div.className = "workflow-summary-item";
  div.style = "display:flex;justify-content:space-between;align-items:center;" +
    "padding:6px 8px;background:#f8fafc;border:1px solid #e2e8f0;" +
    "border-radius:4px;margin-bottom:4px;";
  const count = (wf.steps || []).length;
  div.innerHTML = `
    <div style="flex:1;overflow:hidden;padding-right:6px;">
      <strong style="color:#003366;font-size:11.5px;">` +
        `${wf.procedureCode}</strong>
      <span style="color:#64748b;font-size:10.5px;margin-left:4px;">` +
        `(${count} bước)</span>
    </div>
    <div style="display:flex;gap:4px;">
      <button class="btn btn-primary btn-dl-wf" ` +
        `style="padding:2px 6px;font-size:10px;">Tải JSON</button>
      <button class="btn btn-danger-sm btn-del-wf" ` +
        `style="padding:2px 6px;font-size:10px;">🗑️ Xóa</button>
    </div>
  `;
  div.querySelector(".btn-dl-wf").onclick = () => downloadWorkflowJson(wf);
  div.querySelector(".btn-del-wf").onclick = () => {
    deleteWorkflow(wf.procedureCode);
  };
  return div;
}

function loadWorkflowsList() {
  const container = document.getElementById("workflow-list");
  if (!container) return;
  chrome.runtime.sendMessage({ action: "GET_WORKFLOWS" }, (response) => {
    if (!response || !response.workflows) return;
    container.innerHTML = "";
    const list = Object.values(response.workflows);
    if (list.length === 0) {
      container.innerHTML =
        `<div style="font-size:11px;color:#64748b;padding:4px 0;">` +
        `Chưa có kịch bản. Bấm 'Ghi thao tác' hoặc 'Nạp mẫu'!</div>`;
      return;
    }
    list.forEach((wf) => container.appendChild(renderWorkflowItem(wf)));
  });
}

function setupPdfWorkflowsLoader() {
  const btnLoad = document.getElementById("btn-load-pdf-samples");
  if (btnLoad) {
    btnLoad.onclick = () => {
      chrome.runtime.sendMessage({ action: "LOAD_PDF_WORKFLOWS" }, (res) => {
        if (res && res.success) {
          alert(`Đã nạp ${res.count} kịch bản chuẩn Một cửa Bộ KH&CN!`);
          loadWorkflowsList();
        }
      });
    };
  }
  const btnRefresh = document.getElementById("btn-refresh-score");
  if (btnRefresh) btnRefresh.onclick = loadDashboardStats;
}

document.addEventListener("DOMContentLoaded", () => {
  initTabs();
  loadDashboardStats();
  renderGuideList();
  setupRecorderControls();
  setupExportImport();
  setupPdfWorkflowsLoader();
  loadWorkflowsList();
  if (window.OfficerReport) {
    window.OfficerReport.setupOfficerReport();
  }
});
