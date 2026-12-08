// Shared Button Pool per softwareId - 1-click scenario creation

let cachedButtonPools = {};

function getCurrentSoftwareId() {
  const el = document.getElementById("rec-software-id");
  return (el && el.value.trim()) || "danang-motcua";
}

function buildStepsFromPool(poolSteps, mainFlow) {
  const flowOrder = Array.isArray(mainFlow) && mainFlow.length > 0
    ? mainFlow
    : [1, 2, 4, 6, 9, 10];
  const branchCodes = [3, 5, 7, 8];
  const ordered = [];
  const used = new Set();

  flowOrder.forEach((code) => {
    poolSteps.forEach((step, idx) => {
      if (!used.has(idx) && Number(step.statusCode) === Number(code)) {
        used.add(idx);
        ordered.push({ ...step });
      }
    });
  });

  branchCodes.forEach((code) => {
    poolSteps.forEach((step, idx) => {
      if (!used.has(idx) && Number(step.statusCode) === code) {
        used.add(idx);
        ordered.push({ ...step });
      }
    });
  });

  const finalSteps = ordered.length > 0 ? ordered : poolSteps.map((s) => ({ ...s }));
  return finalSteps.map((s, idx) => ({ ...s, order: idx + 1 }));
}

function createQuickWorkflowFromPool(swId, poolSteps) {
  const code = document.getElementById("rec-proc-code")?.value.trim();
  if (!code) {
    alert("Vui lòng chọn hoặc nhập Mã TTHC trước khi tạo nhanh!");
    return;
  }
  const name = document.getElementById("rec-proc-name")?.value.trim() ||
    `Thủ tục ${code}`;
  const workingDayLimit = parseInt(
    document.getElementById("rec-working-days")?.value, 10
  ) || 5;
  const hasFee = document.getElementById("rec-has-fee")?.checked ?? true;
  const resultIsDocument = document.getElementById("rec-result-doc")?.checked ?? true;
  const mainFlow = window.FlowEditor
    ? window.FlowEditor.getMainFlow()
    : (hasFee ? [1, 2, 4, 6, 9, 10] : [1, 2, 4, 9, 10]);

  const steps = buildStepsFromPool(poolSteps, mainFlow);
  const workflow = {
    procedureCode: code,
    procedureName: name,
    softwareId: swId,
    department: "Bộ phận Một cửa",
    targetDays: workingDayLimit,
    workingDayLimit,
    hasFee,
    resultIsDocument,
    mainFlow,
    serviceUrl: "",
    urlPattern: "",
    steps,
    recordedAt: new Date().toISOString(),
  };

  chrome.runtime.sendMessage({ action: "SAVE_WORKFLOW", workflow }, () => {
    if (typeof downloadWorkflowJson === "function") {
      downloadWorkflowJson(workflow);
    }
    const msgEl = document.getElementById("rec-status-msg");
    if (msgEl) {
      msgEl.innerHTML =
        `<span style="color:#16a34a;font-size:11.5px;font-weight:600;">` +
        `⚡ Đã tạo nhanh "${code}" (${steps.length} nút từ bộ dùng chung ` +
        `"${swId}") & tải JSON!</span>`;
    }
    if (typeof loadWorkflowsList === "function") loadWorkflowsList();
  });
}

function renderSharedButtonsBox() {
  const box = document.getElementById("shared-buttons-box");
  if (!box) return;
  const swId = getCurrentSoftwareId();
  const pool = cachedButtonPools[swId] || [];

  if (pool.length === 0) {
    box.innerHTML =
      `<div class="shared-btn-empty">` +
      `💡 Chấm nút 1 lần cho phần mềm <strong>${swId}</strong> ` +
      `để tự động dùng chung cho mọi TTHC khác.</div>`;
    return;
  }

  const codes = Array.from(new Set(pool.map((s) => `M${s.statusCode}`)))
    .sort()
    .join(", ");
  box.innerHTML = `
    <div class="shared-btn-info">
      🧩 Bộ nút dùng chung <strong>${swId}</strong>:
      <span class="shared-btn-count">${pool.length} nút (${codes})</span>
    </div>
    <button type="button" id="btn-quick-create-shared" class="btn btn-quick-shared">
      ⚡ Tạo nhanh kịch bản bằng bộ nút dùng chung
    </button>
  `;
  const btn = box.querySelector("#btn-quick-create-shared");
  if (btn) {
    btn.onclick = () => createQuickWorkflowFromPool(swId, pool);
  }
}

function syncSoftwareDatalist(pools) {
  const listEl = document.getElementById("software-id-list");
  if (!listEl || !pools) return;
  const existing = new Set(
    Array.from(listEl.querySelectorAll("option")).map((o) => o.value)
  );
  Object.keys(pools).forEach((swId) => {
    if (swId && !existing.has(swId)) {
      const opt = document.createElement("option");
      opt.value = swId;
      opt.textContent = `${swId} (Phần mềm tự thêm)`;
      listEl.appendChild(opt);
      existing.add(swId);
    }
  });
}

function refreshSharedButtons() {
  chrome.runtime.sendMessage({ action: "GET_SOFTWARE_BUTTONS" }, (res) => {
    if (res && res.pools) {
      cachedButtonPools = res.pools;
      syncSoftwareDatalist(res.pools);
    }
    renderSharedButtonsBox();
  });
}

function initSharedButtons() {
  const swEl = document.getElementById("rec-software-id");
  if (swEl) {
    swEl.addEventListener("input", renderSharedButtonsBox);
    swEl.addEventListener("change", renderSharedButtonsBox);
  }
  refreshSharedButtons();
}

if (typeof window !== "undefined") {
  window.SoftwareButtons = {
    initSharedButtons,
    refreshSharedButtons,
    renderSharedButtonsBox,
  };
}
