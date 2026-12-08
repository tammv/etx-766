// Interactive Main Flow Customizer (supports upfront vs post-processing fees)

const MAIN_FLOW_PRESETS = {
  "1,2,4,9,10": "Tiêu chuẩn (Miễn phí): 1 ➔ 2 ➔ 4 ➔ 9 ➔ 10",
  "1,2,9,10": "Trả ngay (Miễn phí): 1 ➔ 2 ➔ 9 ➔ 10",
  "1,2,6,4,9,10": "Thu phí TRƯỚC xử lý: 1 ➔ 2 ➔ 6 ➔ 4 ➔ 9 ➔ 10",
  "1,2,4,6,9,10": "Thu phí SAU xử lý: 1 ➔ 2 ➔ 4 ➔ 6 ➔ 9 ➔ 10",
  "1,2,6,9,10": "Trả ngay + Thu phí: 1 ➔ 2 ➔ 6 ➔ 9 ➔ 10",
};

const FLOW_CODE_SHORT = {
  1: "Mới ĐK",
  2: "Tiếp nhận",
  3: "K.tiếp nhận",
  4: "Đang XL",
  5: "Bổ sung",
  6: "Thu phí",
  7: "Rút HS",
  8: "Từ chối",
  9: "XL xong",
  10: "Trả KQ",
};

let currentMainFlow = [1, 2, 4, 6, 9, 10];

function getMainFlow() {
  return [...currentMainFlow];
}

function syncPresetSelect(presetEl) {
  if (!presetEl) return;
  const key = currentMainFlow.join(",");
  presetEl.value = MAIN_FLOW_PRESETS[key] ? key : "custom";
}

function syncFeeCheckboxFromFlow() {
  const feeEl = document.getElementById("rec-has-fee");
  if (!feeEl) return;
  feeEl.checked = currentMainFlow.includes(6);
}

function buildChipHtml(code, idx, total) {
  const label = FLOW_CODE_SHORT[code] || "";
  const isFee = code === 6;
  const canLeft = idx > 0;
  const canRight = idx < total - 1;
  const cls = isFee ? "flow-chip flow-chip-fee" : "flow-chip";
  return `
    <span class="${cls}" title="Mã ${code}: ${label}">
      ${canLeft ? `<button type="button" class="flow-mv-l" data-idx="${idx}" title="Chuyển sang trái">◀</button>` : ""}
      <span class="flow-chip-txt">M${code}</span>
      ${canRight ? `<button type="button" class="flow-mv-r" data-idx="${idx}" title="Chuyển sang phải">▶</button>` : ""}
      <button type="button" class="flow-del" data-idx="${idx}" title="Xóa mã này">×</button>
    </span>
    ${canRight ? `<span class="flow-arrow">➔</span>` : ""}
  `;
}

function bindChipEvents(chipsEl, presetEl) {
  chipsEl.querySelectorAll(".flow-mv-l").forEach((btn) => {
    btn.onclick = () => {
      const i = parseInt(btn.dataset.idx, 10);
      if (i > 0) {
        [currentMainFlow[i - 1], currentMainFlow[i]] =
          [currentMainFlow[i], currentMainFlow[i - 1]];
        renderFlowChips(chipsEl, presetEl);
      }
    };
  });
  chipsEl.querySelectorAll(".flow-mv-r").forEach((btn) => {
    btn.onclick = () => {
      const i = parseInt(btn.dataset.idx, 10);
      if (i < currentMainFlow.length - 1) {
        [currentMainFlow[i + 1], currentMainFlow[i]] =
          [currentMainFlow[i], currentMainFlow[i + 1]];
        renderFlowChips(chipsEl, presetEl);
      }
    };
  });
  chipsEl.querySelectorAll(".flow-del").forEach((btn) => {
    btn.onclick = () => {
      const i = parseInt(btn.dataset.idx, 10);
      if (currentMainFlow.length <= 1) return;
      currentMainFlow.splice(i, 1);
      syncFeeCheckboxFromFlow();
      renderFlowChips(chipsEl, presetEl);
    };
  });
}

function renderFlowChips(chipsEl, presetEl) {
  if (!chipsEl) return;
  const total = currentMainFlow.length;
  chipsEl.innerHTML = currentMainFlow
    .map((c, idx) => buildChipHtml(c, idx, total))
    .join("");
  bindChipEvents(chipsEl, presetEl);
  syncPresetSelect(presetEl);
}

function setMainFlow(flowArr, syncFee = false) {
  if (!Array.isArray(flowArr) || flowArr.length === 0) return;
  currentMainFlow = flowArr.map((n) => parseInt(n, 10)).filter((n) => n >= 1 && n <= 10);
  if (currentMainFlow.length === 0) currentMainFlow = [1, 2, 4, 9, 10];
  if (syncFee) syncFeeCheckboxFromFlow();
  const chipsEl = document.getElementById("flow-chips-container");
  const presetEl = document.getElementById("flow-preset-select");
  renderFlowChips(chipsEl, presetEl);
}

function handleFeeCheckboxToggle(isChecked) {
  const has6 = currentMainFlow.includes(6);
  if (isChecked && !has6) {
    const idx9 = currentMainFlow.indexOf(9);
    const pos = idx9 >= 0 ? idx9 : currentMainFlow.length;
    currentMainFlow.splice(pos, 0, 6);
  } else if (!isChecked && has6) {
    currentMainFlow = currentMainFlow.filter((c) => c !== 6);
  }
  const chipsEl = document.getElementById("flow-chips-container");
  const presetEl = document.getElementById("flow-preset-select");
  renderFlowChips(chipsEl, presetEl);
}

function populatePresetOptions(presetEl) {
  if (!presetEl) return;
  const opts = Object.entries(MAIN_FLOW_PRESETS)
    .map(([val, lbl]) => `<option value="${val}">${lbl}</option>`)
    .join("");
  presetEl.innerHTML = opts + `<option value="custom">✏️ Tùy chỉnh tự do</option>`;
}

function bindFlowToggle() {
  const toggleBtn = document.getElementById("btn-toggle-flow-custom");
  const panel = document.getElementById("flow-advanced-panel");
  if (!toggleBtn || !panel) return;
  toggleBtn.onclick = () => {
    const isOpen = panel.style.display !== "none";
    panel.style.display = isOpen ? "none" : "block";
    toggleBtn.innerText = isOpen ? "✏️ Tùy chỉnh thứ tự" : "▲ Thu gọn";
  };
}

function initFlowEditor() {
  const presetEl = document.getElementById("flow-preset-select");
  const chipsEl = document.getElementById("flow-chips-container");
  const addSel = document.getElementById("flow-add-code");
  const addBtn = document.getElementById("btn-flow-add-code");
  const feeEl = document.getElementById("rec-has-fee");
  if (!presetEl || !chipsEl) return;

  populatePresetOptions(presetEl);
  renderFlowChips(chipsEl, presetEl);
  bindFlowToggle();

  presetEl.onchange = () => {
    if (presetEl.value === "custom") {
      const panel = document.getElementById("flow-advanced-panel");
      const toggleBtn = document.getElementById("btn-toggle-flow-custom");
      if (panel) panel.style.display = "block";
      if (toggleBtn) toggleBtn.innerText = "▲ Thu gọn";
      return;
    }
    const nums = presetEl.value.split(",").map((n) => parseInt(n, 10));
    setMainFlow(nums, true);
  };

  if (addBtn && addSel) {
    addBtn.onclick = () => {
      const code = parseInt(addSel.value, 10);
      if (code >= 1 && code <= 10) {
        currentMainFlow.push(code);
        syncFeeCheckboxFromFlow();
        renderFlowChips(chipsEl, presetEl);
      }
    };
  }

  if (feeEl) {
    feeEl.addEventListener("change", () => {
      handleFeeCheckboxToggle(feeEl.checked);
    });
  }
}

if (typeof window !== "undefined") {
  window.FlowEditor = { initFlowEditor, getMainFlow, setMainFlow };
}
