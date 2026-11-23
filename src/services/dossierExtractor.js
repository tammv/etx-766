// Dossier Extractor Service - Extracts Dossier IDs via selection and context

const DOSSIER_REGEX =
  /([A-Za-z0-9]{2,}\.[A-Za-z0-9.-]{5,35}|[0-9A-Za-z]{3,}-[0-9]{6}-[0-9]{3,})/i;

function cleanDossierText(raw) {
  if (!raw) return "";
  const match = raw.match(DOSSIER_REGEX);
  if (match) return match[1].trim();
  const trimmed = raw.trim();
  if (trimmed.length >= 6 && trimmed.length <= 40 && !trimmed.includes(" ")) {
    return trimmed;
  }
  return "";
}

function findHeaderDossierColIndex(table) {
  if (!table) return -1;
  const headers = table.querySelectorAll("thead th, tr:first-child th");
  for (let i = 0; i < headers.length; i++) {
    const txt = (headers[i].innerText || "").toLowerCase();
    if (txt.includes("mã hồ sơ") || txt.includes("mã hs") ||
        txt.includes("số hồ sơ")) {
      return i;
    }
  }
  return -1;
}

function extractFromRowByConfig(row, workflows) {
  if (!row || !workflows) return "";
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

function extractFromModalContext(element) {
  const modal = element.closest(".ant-modal, .modal, [role='dialog'], .drawer");
  if (!modal) return "";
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
  return cleanDossierText(modal.innerText);
}

function extractDossierCode(element, workflows) {
  if (!element) return "";
  const row = element.closest("tr, .ant-table-row, .el-table__row");
  if (row) {
    const fromCfg = extractFromRowByConfig(row, workflows);
    if (fromCfg) return fromCfg;
    const fromCells = extractFromRowCells(row);
    if (fromCells) return fromCells;
  }
  return extractFromModalContext(element);
}

function detectDossierFromSelection() {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed) return null;
  const rawText = sel.toString().trim();
  if (rawText.length < 5 || rawText.length > 45) return null;

  const node = sel.anchorNode;
  const targetEl = node && node.nodeType === 1
    ? node
    : (node ? node.parentElement : null);
  const cell = targetEl ? targetEl.closest("td, th") : null;
  const colIndex = cell ? cell.cellIndex : -1;
  const cleanCode = cleanDossierText(rawText) || rawText;

  return {
    code: cleanCode,
    colIndex,
    cellSelector: colIndex >= 0 ? `td:nth-child(${colIndex + 1})` : null,
  };
}

if (typeof window !== "undefined") {
  window.DossierExtractor = {
    cleanDossierText,
    extractDossierCode,
    detectDossierFromSelection,
  };
}
