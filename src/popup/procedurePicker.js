// Searchable TTHC Catalog Picker for Da Nang Ward Officers

const STORAGE_CUSTOM_CATALOG = "ETX_766_CUSTOM_CATALOG";
let mergedProcedures = [];
let currentSelectedProcedure = null;

function formatMainFlow(flow) {
  const arr = Array.isArray(flow) && flow.length > 0
    ? flow
    : [1, 2, 4, 9, 10];
  return arr.map((code) => `Mã ${code}`).join(" ➔ ");
}

function normalizeVi(text) {
  return (text || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .trim();
}

function escapeHtml(text) {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function mergeCatalogLists(baseList, customList) {
  const byCode = new Map();
  (baseList || []).forEach((item) => {
    if (item && item.code) byCode.set(item.code, item);
  });
  (customList || []).forEach((item) => {
    if (item && item.code) byCode.set(item.code, item);
  });
  return Array.from(byCode.values());
}

function populateFieldFilter(selectEl, procedures) {
  if (!selectEl) return;
  const fields = Array.from(
    new Set(procedures.map((p) => p.field || "Khác"))
  );
  const currentVal = selectEl.value;
  selectEl.innerHTML =
    `<option value="">Tất cả lĩnh vực (${procedures.length})</option>` +
    fields
      .map((f) => `<option value="${escapeHtml(f)}">${escapeHtml(f)}</option>`)
      .join("");
  if (fields.includes(currentVal)) {
    selectEl.value = currentVal;
  }
}

function filterProcedures(query, fieldFilter) {
  const normQuery = normalizeVi(query);
  return mergedProcedures.filter((item) => {
    if (fieldFilter && (item.field || "Khác") !== fieldFilter) {
      return false;
    }
    if (!normQuery) return true;
    const haystack = normalizeVi(`${item.code} ${item.name} ${item.field}`);
    return haystack.includes(normQuery);
  });
}

function applySelectedProcedure(item, hintEl, resultsEl, searchEl) {
  currentSelectedProcedure = item;
  const codeEl = document.getElementById("rec-proc-code");
  const nameEl = document.getElementById("rec-proc-name");
  const swEl = document.getElementById("rec-software-id");
  const daysEl = document.getElementById("rec-working-days");
  const feeEl = document.getElementById("rec-has-fee");
  const docEl = document.getElementById("rec-result-doc");

  if (codeEl) codeEl.value = item.code || "";
  if (nameEl) nameEl.value = item.name || "";
  if (swEl && item.softwareId) swEl.value = item.softwareId;
  if (daysEl && item.workingDayLimit) daysEl.value = item.workingDayLimit;
  if (feeEl && item.hasFee !== undefined) feeEl.checked = !!item.hasFee;
  if (docEl && item.resultIsDocument !== undefined) {
    docEl.checked = item.resultIsDocument !== false;
  }
  if (window.FlowEditor && Array.isArray(item.mainFlow)) {
    window.FlowEditor.setMainFlow(item.mainFlow, false);
  }
  if (window.SoftwareButtons) {
    window.SoftwareButtons.renderSharedButtonsBox();
  }
  if (searchEl) searchEl.value = `${item.code} - ${item.name}`;
  if (resultsEl) resultsEl.style.display = "none";
  if (hintEl) {
    const feeLabel = item.hasFee ? "Có phí" : "Miễn phí";
    const days = item.workingDayLimit || 5;
    const flowStr = formatMainFlow(item.mainFlow);
    hintEl.innerHTML =
      `<div>✔ Đã chọn: <strong>${escapeHtml(item.code)}</strong> ` +
      `(${escapeHtml(item.field || "TTHC")} · ${days} ngày · ${feeLabel})</div>` +
      `<div class="proc-flow-line">Luồng chính: ${escapeHtml(flowStr)}</div>`;
    hintEl.style.display = "block";
  }
}

function buildResultItemHtml(item, idx) {
  const feeTag = item.hasFee ? "Có phí" : "Miễn phí";
  const days = item.workingDayLimit || 5;
  const flowShort = (item.mainFlow || [1, 2, 4, 9, 10]).join("➔");
  return `
    <div class="proc-result-item" data-idx="${idx}">
      <div class="proc-result-top">
        <span class="proc-code-badge">${escapeHtml(item.code)}</span>
        <span class="proc-field-badge">${escapeHtml(item.field || "Khác")}</span>
        <span class="proc-meta-txt">${days} ngày · ${feeTag}</span>
      </div>
      <div class="proc-result-name">${escapeHtml(item.name)}</div>
      <div class="proc-result-flow">Luồng chính: ${escapeHtml(flowShort)}</div>
    </div>
  `;
}

function renderSearchResults(resultsEl, items, onPick) {
  if (!resultsEl) return;
  if (items.length === 0) {
    resultsEl.innerHTML =
      `<div class="proc-empty">Không tìm thấy TTHC phù hợp. ` +
      `Bạn vẫn có thể nhập tay ở bên dưới.</div>`;
    resultsEl.style.display = "block";
    return;
  }
  resultsEl.innerHTML = items.map(buildResultItemHtml).join("");
  resultsEl.style.display = "block";
  resultsEl.querySelectorAll(".proc-result-item").forEach((el) => {
    el.onmousedown = (e) => {
      e.preventDefault();
      const idx = parseInt(el.dataset.idx, 10);
      if (items[idx]) onPick(items[idx]);
    };
  });
}

function parseCsvCatalog(csvText) {
  const lines = csvText.split(/\r?\n/).filter((l) => l.trim());
  const parsed = [];
  lines.forEach((line, idx) => {
    const cols = line.split(/[,;\t]/).map((c) => c.trim().replace(/^"|"$/g, ""));
    if (cols.length < 2) return;
    if (idx === 0 && normalizeVi(cols[0]).includes("ma")) return;
    parsed.push({
      code: cols[0],
      name: cols[1],
      field: cols[2] || "Khác",
      workingDayLimit: parseInt(cols[3], 10) || 5,
      hasFee: cols[4] ? normalizeVi(cols[4]) !== "khong" : true,
      resultIsDocument: true,
    });
  });
  return parsed;
}

function parseCatalogFileContent(text, filename) {
  if (filename.toLowerCase().endsWith(".json")) {
    const raw = JSON.parse(text);
    const list = Array.isArray(raw) ? raw : (raw.procedures || []);
    return list.filter((x) => x && x.code && x.name);
  }
  return parseCsvCatalog(text);
}

function bindCatalogImport(inputEl, fieldEl, hintEl) {
  if (!inputEl) return;
  inputEl.onchange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const items = parseCatalogFileContent(evt.target.result, file.name);
        if (items.length === 0) throw new Error("Không có dòng hợp lệ");
        chrome.storage.local.set({ [STORAGE_CUSTOM_CATALOG]: items }, () => {
          mergedProcedures = mergeCatalogLists(
            window.DANANG_WARD_PROCEDURES || [],
            items
          );
          populateFieldFilter(fieldEl, mergedProcedures);
          if (hintEl) {
            hintEl.innerText =
              `✔ Đã nạp thêm ${items.length} TTHC từ file ${file.name}!`;
            hintEl.style.display = "block";
          }
        });
      } catch (err) {
        alert(`Lỗi nạp danh mục: ${err.message}`);
      }
      inputEl.value = "";
    };
    reader.readAsText(file, "UTF-8");
  };
}

function initProcedurePicker() {
  const searchEl = document.getElementById("proc-search-input");
  const fieldEl = document.getElementById("proc-field-filter");
  const resultsEl = document.getElementById("proc-search-results");
  const hintEl = document.getElementById("proc-selected-hint");
  const importEl = document.getElementById("file-import-catalog");
  if (!searchEl || !resultsEl) return;

  const baseList = window.DANANG_WARD_PROCEDURES || [];
  mergedProcedures = mergeCatalogLists(baseList, []);
  populateFieldFilter(fieldEl, mergedProcedures);

  chrome.storage.local.get(STORAGE_CUSTOM_CATALOG, (data) => {
    const custom = data[STORAGE_CUSTOM_CATALOG] || [];
    if (custom.length > 0) {
      mergedProcedures = mergeCatalogLists(baseList, custom);
      populateFieldFilter(fieldEl, mergedProcedures);
    }
  });

  const refreshDropdown = () => {
    const filtered = filterProcedures(searchEl.value, fieldEl?.value || "");
    renderSearchResults(resultsEl, filtered, (item) => {
      applySelectedProcedure(item, hintEl, resultsEl, searchEl);
    });
  };

  searchEl.addEventListener("focus", refreshDropdown);
  searchEl.addEventListener("input", refreshDropdown);
  if (fieldEl) fieldEl.addEventListener("change", refreshDropdown);
  searchEl.addEventListener("blur", () => {
    setTimeout(() => {
      resultsEl.style.display = "none";
    }, 150);
  });

  bindCatalogImport(importEl, fieldEl, hintEl);
}

function getSelectedProcedure() {
  return currentSelectedProcedure;
}

if (typeof window !== "undefined") {
  window.ProcedurePicker = { initProcedurePicker, getSelectedProcedure };
}
