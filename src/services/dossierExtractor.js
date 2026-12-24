// Dossier Extractor Service - Extracts Dossier IDs via selection and context

// Mã hồ sơ: ...H17.107-YYMMDD-NNNNNN. Phần số thứ tự bắt buộc 6–8 chữ số và không được dính thêm
// chữ số phía sau: bôi đen thiếu 1 số (vd "-15001") không còn tạo ra hồ sơ ảo.
const DOSSIER_REGEX = new RegExp(
  "\\b((?:[0-9]{3}\\.[0-9]{2}\\.[0-9]{2}\\.)?[A-Z][0-9]{2}(?:\\.[0-9A-Z]{2,4})?-[0-9]{6}-[0-9]{6,8})(?![0-9])",
  "i"
);
const GARBAGE_PATTERN = /[|@<>]|^(select|appbtp|default|button|null|undefined)$/i;

let learnedDossierColIndex = -1;
let lastActiveDossier = null;

function initLearnedIndex() {
  try {
    if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.id &&
        chrome.storage && chrome.storage.local) {
      chrome.storage.local.get("ETX_766_DOSSIER_COL_INDEX", (res) => {
        try {
          if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.id) {
            void chrome.runtime.lastError;
          }
          if (res && typeof res.ETX_766_DOSSIER_COL_INDEX === "number") {
            learnedDossierColIndex = res.ETX_766_DOSSIER_COL_INDEX;
          }
        } catch (e) {
          // Ignored
        }
      });
    }
  } catch (e) {
    // Extension context invalidated
  }
}

function cleanDossierText(raw) {
  if (!raw) return "";
  const str = String(raw).trim();
  if (!str || GARBAGE_PATTERN.test(str)) return "";
  const match = str.match(DOSSIER_REGEX);
  if (match && match[1]) return match[1].trim();
  return "";
}

function findHeaderDossierColIndex(table) {
  if (!table) return -1;
  const headers = table.querySelectorAll("thead th, tr:first-child th");
  for (let i = 0; i < headers.length; i++) {
    const txt = (headers[i].innerText || "").toLowerCase();
    if (txt.includes("mã hồ sơ") || txt.includes("mã số hồ sơ") ||
        txt.includes("mã hs") || txt.includes("số hồ sơ")) {
      return i;
    }
  }
  return -1;
}

function extractFromRowByConfig(row, workflows) {
  if (!row) return "";
  if (learnedDossierColIndex >= 0 && row.cells[learnedDossierColIndex]) {
    const fromLearned = cleanDossierText(
      row.cells[learnedDossierColIndex].innerText
    );
    if (fromLearned) return fromLearned;
  }
  if (!workflows) return "";
  for (const wf of Object.values(workflows)) {
    if (typeof wf.dossierColIndex === "number" && wf.dossierColIndex >= 0) {
      const cell = row.cells[wf.dossierColIndex];
      const code = cell ? cleanDossierText(cell.innerText) : "";
      if (code) return code;
    }
  }
  return "";
}

function extractFromRowCells(row) {
  if (!row || !row.cells) return "";
  const headerCol = findHeaderDossierColIndex(row.closest("table"));
  if (headerCol >= 0 && row.cells[headerCol]) {
    const byHeader = cleanDossierText(row.cells[headerCol].innerText);
    if (byHeader) return byHeader;
  }
  if (row.cells.length > 1) {
    const col1 = cleanDossierText(row.cells[1].innerText);
    if (col1) return col1;
  }
  for (let i = 0; i < row.cells.length; i++) {
    const match = cleanDossierText(row.cells[i].innerText);
    if (match) return match;
  }
  return "";
}

function extractDossierCodeFromRow(row, workflows) {
  if (!row) return "";
  const fromCfg = extractFromRowByConfig(row, workflows);
  if (fromCfg) return fromCfg;
  return extractFromRowCells(row);
}

function setLastActiveRow(row) {
  if (!row) return;
  const code = extractDossierCodeFromRow(row);
  if (code) {
    lastActiveDossier = { code, row, time: Date.now() };
  }
}

function getLastActiveDossier() {
  if (lastActiveDossier && Date.now() - lastActiveDossier.time < 30000) {
    return lastActiveDossier.code;
  }
  return "";
}

function clearLastActiveDossier() {
  lastActiveDossier = null;
}

function extractDossierCode(element, workflows) {
  return extractDossierCodeWithSource(element, workflows).code;
}

/**
 * Mã hồ sơ của thao tác + nguồn xác định:
 *  - "row": phần tử được bấm nằm trong đúng dòng hồ sơ (tin cậy);
 *  - "modal_field": ô/nhãn mã hồ sơ trong hộp thoại (tin cậy);
 *  - "dropdown_last" / "last_active" / "modal_text": đoán từ dòng vừa rê chuột hoặc chữ trong hộp thoại
 *    (KHÔNG tin cậy: dễ gán nhầm sang hồ sơ khác).
 */
function extractDossierCodeWithSource(element, workflows) {
  if (!element) {
    const last = getLastActiveDossier();
    return { code: last, source: last ? "last_active" : "" };
  }
  const row = element.closest("tr, .ant-table-row, .el-table__row");
  if (row) {
    const fromRow = extractDossierCodeFromRow(row, workflows);
    if (fromRow) {
      setLastActiveRow(row);
      return { code: fromRow, source: "row" };
    }
  }
  const isDropdown = element.closest(
    ".ant-dropdown, .el-dropdown-menu, [role='menu'], .dropdown-menu"
  );
  if (isDropdown) {
    const fromLast = getLastActiveDossier();
    if (fromLast) return { code: fromLast, source: "dropdown_last" };
  }
  const modal = element.closest(".ant-modal, .modal, [role='dialog'], .drawer");
  if (modal) {
    const field = extractFromModalField(modal);
    if (field) return { code: field, source: "modal_field" };
    const text = cleanDossierText(modal.innerText);
    if (text) return { code: text, source: "modal_text" };
  }
  const last = getLastActiveDossier();
  return { code: last, source: last ? "last_active" : "" };
}

function extractFromModalField(modal) {
  const inputEl = modal.querySelector(
    "input[name*='maHoSo'], input[name*='dossier'], input[id*='maHoSo']"
  );
  if (inputEl && inputEl.value) {
    const fromInput = cleanDossierText(inputEl.value);
    if (fromInput) return fromInput;
  }
  const codeSpan = modal.querySelector(".dossier-code, [class*='ma-ho-so']");
  if (codeSpan) {
    const fromSpan = cleanDossierText(codeSpan.innerText);
    if (fromSpan) return fromSpan;
  }
  return "";
}

/** Nguồn mã hồ sơ đủ tin cậy để ghi nhận thao tác cho hồ sơ chưa từng theo dõi. */
function isReliableDossierSource(source) {
  return ["row", "modal_field", "page", "checked"].includes(source);
}

function saveLearnedColIndex(colIndex) {
  learnedDossierColIndex = colIndex;
  try {
    if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.id &&
        chrome.storage && chrome.storage.local) {
      chrome.storage.local.set({ ETX_766_DOSSIER_COL_INDEX: colIndex });
    }
  } catch (e) {
    // Extension context invalidated
  }
}

function detectDossierFromSelection() {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed) return null;
  const rawText = sel.toString().trim();
  if (rawText.length < 2 || rawText.length > 60) return null;

  const node = sel.anchorNode;
  const targetEl = node && node.nodeType === 1
    ? node
    : (node ? node.parentElement : null);
  const cell = targetEl
    ? targetEl.closest("td, th, .ant-table-cell, .el-table__cell, [role='cell'], [role='gridcell']")
    : null;
  let colIndex = -1;
  if (cell) {
    if (typeof cell.cellIndex === "number" && cell.cellIndex >= 0) {
      colIndex = cell.cellIndex;
    } else if (cell.parentElement) {
      colIndex = Array.from(cell.parentElement.children).indexOf(cell);
    }
  }
  const cleanCode = cleanDossierText(rawText);
  if (!cleanCode) return null;

  if (colIndex >= 0 && learnedDossierColIndex < 0) {
    saveLearnedColIndex(colIndex);
  }
  const row = targetEl
    ? targetEl.closest("tr, .ant-table-row, .el-table__row")
    : null;
  return {
    code: cleanCode,
    colIndex,
    row,
    cellSelector: colIndex >= 0 ? `td:nth-child(${colIndex + 1})` : null,
    tagName: targetEl ? targetEl.tagName.toLowerCase() : "",
  };
}

function setupGlobalSelectionLearning(onLearned) {
  document.addEventListener("mouseup", () => {
    // Đọc vùng bôi đen sau khi trình duyệt cập nhật lựa chọn; không chạy trong lúc nhả chuột
    setTimeout(() => {
      try {
        const detected = detectDossierFromSelection();
        if (detected && detected.code && typeof onLearned === "function") {
          onLearned(detected);
        }
      } catch (e) {
        // Ignored
      }
    }, 0);
  }, { capture: true, passive: true });
}

initLearnedIndex();

if (typeof window !== "undefined") {
  window.DossierExtractor = {
    cleanDossierText,
    extractDossierCode,
    extractDossierCodeWithSource,
    isReliableDossierSource,
    extractDossierCodeFromRow,
    detectDossierFromSelection,
    setLastActiveRow,
    getLastActiveDossier,
    clearLastActiveDossier,
    saveLearnedColIndex,
    setupGlobalSelectionLearning,
  };
}
