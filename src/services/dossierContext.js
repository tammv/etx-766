// Dossier Binding & Context Extraction Service (Part 2 - 766 Tracking)

const PENDING_RECEIVE_KEY = "ETX766_PENDING_RECEIVE";
const PENDING_TTL_MS = 90000;

function parseVnDateToIso(dateStr) {
  if (!dateStr) return null;
  const m = dateStr.match(
    /(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2})(?::(\d{2}))?)?/
  );
  if (!m) return null;
  const iso = `${m[3]}-${m[2]}-${m[1]}T${m[4] || "17"}:${m[5] || "30"}:00`;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function extractProcedureCode(pageText, currentWorkflows) {
  const codeMatch = (pageText || "").match(/\b([1-3]\.\d{6})\b/);
  if (codeMatch) return codeMatch[1];
  const lower = (pageText || "").toLowerCase();
  if (lower.includes("chứng thực chữ ký người dịch") ||
      lower.includes("chữ ký người dịch") ||
      lower.includes("cộng tác viên dịch thuật")) {
    return "2.000992";
  }
  if (lower.includes("chứng thực chữ ký") ||
      lower.includes("chứng thực điểm chỉ")) {
    return "2.000884";
  }
  if (lower.includes("chứng thực bản sao") ||
      lower.includes("thông tin hồ sơ chứng thực")) {
    return "2.000815";
  }
  const href = window.location.href || "";
  for (const wf of Object.values(currentWorkflows || {})) {
    if (wf && wf.urlPattern && href.startsWith(wf.urlPattern)) {
      return wf.procedureCode || "";
    }
  }
  return "";
}

// Vùng chi tiết hồ sơ: ưu tiên hộp thoại đang mở, rồi khung nội dung chính. Không đọc toàn trang
// (toàn trang còn có danh sách hồ sơ khác, menu, bộ lọc -> lấy nhầm hạn/phí/mã TTHC của hồ sơ khác).
const DETAIL_SCOPE_SELECTORS = [
  ".ant-modal-wrap:not([style*='display: none']) .ant-modal-content",
  ".el-dialog__wrapper:not([style*='display: none']) .el-dialog",
  "[role='dialog']",
  ".modal.show .modal-content",
  ".ant-drawer-open .ant-drawer-content",
];

function isVisibleEl(el) {
  if (!el) return false;
  const rect = typeof el.getBoundingClientRect === "function" ? el.getBoundingClientRect() : null;
  return !rect || rect.width > 0 || rect.height > 0;
}

/** Phần tử bao vùng chi tiết hồ sơ đang mở (hoặc null nếu không xác định được). */
function findDossierDetailScope() {
  for (const sel of DETAIL_SCOPE_SELECTORS) {
    const list = Array.from(document.querySelectorAll(sel)).filter(isVisibleEl);
    // Hộp thoại mở sau cùng nằm trên cùng
    if (list.length) return list[list.length - 1];
  }
  return null;
}

/** Chữ của vùng chi tiết hồ sơ; không có vùng riêng thì dùng toàn trang (trang chi tiết độc lập). */
function getDetailScopeText() {
  const scope = findDossierDetailScope();
  if (scope) return scope.innerText || "";
  return document.body ? (document.body.innerText || "") : "";
}

/**
 * Hạn trả: chỉ nhận ngày đi liền sau nhãn hạn (cùng dòng hoặc dòng kế), bỏ ngày sớm hơn ngày nhận
 * trong mã hồ sơ (vd hồ sơ nhận 23/12 mà đọc ra hạn 22/12 là đọc nhầm sang hồ sơ khác).
 */
function extractDueDate(pageText, dossierCode) {
  const lines = (pageText || "").split(/\r?\n/);
  const labelRe = /ngày hẹn trả|hạn trả|ngày trả kết quả|hạn giải quyết|hạn xử lý/i;
  const receivedKey = receivedDateKeyFromCode(dossierCode);
  for (let i = 0; i < lines.length; i++) {
    const m = labelRe.exec(lines[i]);
    if (!m) continue;
    const afterLabel = lines[i].slice(m.index + m[0].length);
    const parsed = parseVnDateToIso(afterLabel) ||
      (afterLabel.trim().replace(/[:\-\s]/g, "") === "" ? parseVnDateToIso(lines[i + 1] || "") : null);
    if (!parsed) continue;
    if (receivedKey && isoToVnDateKey(parsed) < receivedKey) continue;
    return parsed;
  }
  return null;
}

/** "H17.107-261223-150001" -> "2026-12-23" (ngày tiếp nhận nằm trong mã hồ sơ). */
function receivedDateKeyFromCode(code) {
  const m = String(code || "").match(/-(\d{2})(\d{2})(\d{2})-\d{6,8}$/);
  if (!m) return "";
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return "";
  return `20${m[1]}-${m[2]}-${m[3]}`;
}

function isoToVnDateKey(iso) {
  const ms = Date.parse(iso || "");
  if (!Number.isFinite(ms)) return "";
  return new Date(ms + 7 * 3600 * 1000).toISOString().slice(0, 10);
}

function extractAssignee() {
  const checked = Array.from(
    document.querySelectorAll("input[type='checkbox']:checked")
  );
  for (const box of checked) {
    const labelText = (box.closest("label, li, tr, div")?.innerText || "")
      .trim();
    if (labelText && /lãnh đạo|phó giám đốc|giám đốc|văn phòng|ubnd/i
      .test(labelText)) {
      return labelText.split(/\r?\n/)[0].slice(0, 80);
    }
  }
  const selects = Array.from(document.querySelectorAll("select"));
  for (const sel of selects) {
    const ctx = (sel.closest("div, tr")?.innerText || "").toLowerCase();
    if (!ctx.includes("người nhận") && !ctx.includes("người xử lý")) continue;
    const opt = sel.options[sel.selectedIndex];
    if (opt && opt.text && !/chọn/i.test(opt.text)) {
      return opt.text.trim().slice(0, 80);
    }
  }
  return "";
}

function detectFeeFreeFromPage(pageText, feeAmount) {
  if (feeAmount > 0) return false;
  const lower = (pageText || "").toLowerCase();
  return (
    lower.includes("không thu phí") ||
    lower.includes("miễn phí") ||
    lower.includes("không phát sinh phí") ||
    /(?:lệ phí|phí giải quyết|tổng tiền)\s*[:\-]?\s*0\s*(?:đ|vnđ|đồng)?\b/i
      .test(lower)
  );
}

/**
 * Trạng thái thanh toán đọc từ vùng chi tiết hồ sơ.
 * - Chỉ nhận cụm từ ở dạng giá trị ("Trạng thái thanh toán: Đã thanh toán", "Thanh toán thành công"),
 *   bỏ qua chữ "Đã thanh toán" đứng một mình là tên tab / bộ lọc / tiêu đề cột.
 * - "Chưa thanh toán" thắng "Đã thanh toán" khi cả hai cùng xuất hiện (thường là danh sách lựa chọn).
 */
function detectPaymentStatusFromText(text) {
  const lines = String(text || "").split(/\r?\n/).map((l) => l.trim().toLowerCase());
  let paid = false;
  let unpaid = false;
  let qr = false;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (!l) continue;
    const next = lines[i + 1] || "";
    const isLabel = /trạng thái thanh toán|tình trạng thanh toán|tình trạng nộp phí|trạng thái nộp phí/.test(l);
    const valueText = isLabel ? `${l} ${next}` : l;
    if (/chưa thanh toán|chưa nộp phí|chưa nộp lệ phí/.test(valueText) && (isLabel || l.length <= 40)) {
      unpaid = true;
    }
    if (/thanh toán thành công|giao dịch thành công/.test(l)) paid = true;
    if (isLabel && /đã thanh toán|đã nộp/.test(valueText)) paid = true;
    if (/thanh toán bằng mã qr|quét mã qr/.test(l)) qr = true;
  }
  if (unpaid) return "unpaid";
  if (paid) return "paid";
  if (qr) return "qr_pending";
  return "unpaid";
}

/**
 * Hình thức nộp hồ sơ đọc từ vùng chi tiết: true = trực tuyến, false = trực tiếp / bưu chính,
 * undefined = không đọc được (giữ cách tính cũ, không trừ điểm).
 */
function detectSubmissionChannelFromText(text) {
  const lines = String(text || "").split(/\r?\n/).map((l) => l.trim().toLowerCase());
  const labelRe = /hình thức nộp|kênh nộp|hình thức tiếp nhận|kênh tiếp nhận|nguồn hồ sơ|hình thức gửi hồ sơ/;
  for (let i = 0; i < lines.length; i++) {
    // "Hình thức nộp phí / lệ phí / thanh toán" là hình thức trả tiền, không phải kênh nộp hồ sơ
    if (/nộp (?:lệ )?phí|nộp tiền|thanh toán/.test(lines[i])) continue;
    const m = labelRe.exec(lines[i]);
    if (!m) continue;
    let value = lines[i].slice(m.index + m[0].length)
      .replace(/^\s*(?:hồ sơ)?[\s:\-–]*/, "").trim();
    if (!value) value = (lines[i + 1] || "").trim();
    if (!value || value.length > 80) continue;
    if (/trực tuyến|online|dịch vụ công|dvcqg|cổng quốc gia|qua mạng/.test(value)) return true;
    if (/trực tiếp|tại quầy|bưu chính|bưu điện/.test(value)) return false;
  }
  return undefined;
}

/**
 * Số hóa đầu vào (SHHS): true = có tệp scan thành phần hồ sơ, false = còn ô "Chọn tệp" trống và
 * không có tệp nào, undefined = không xác định (giữ cách tính cũ).
 */
function detectInputScanState(digState) {
  if (!digState) return undefined;
  if (digState.hasInputFile) return true;
  if (digState.missingInput) return false;
  return undefined;
}

/**
 * Kết quả điện tử (KQĐT): true = thấy tệp kết quả, false = tìm thấy ô "Kết quả xử lý" nhưng không có
 * tệp, undefined = không thấy ô kết quả (không kết luận được, không trừ điểm).
 */
function detectResultFileState(digState) {
  if (!digState) return undefined;
  if (digState.hasResultFile) return true;
  if (digState.resultBox) return false;
  return undefined;
}

/** Hình thức thu phí đang chọn: "offline" (tiền mặt/tại quầy), "online", hoặc "" (không rõ). */
function detectPaymentChannel() {
  const pv = typeof window !== "undefined" ? window.PreflightValidator : null;
  if (!pv || typeof pv.detectSelectedPaymentMethod !== "function") return "";
  try {
    const m = pv.detectSelectedPaymentMethod() || {};
    if (m.selectedCash && !m.selectedOnline) return "offline";
    if (m.selectedOnline && !m.selectedCash) return "online";
  } catch (e) {
    // DOM không đọc được
  }
  return "";
}

function extractFeeAndPayment(pageText, wf) {
  let feeAmount = 0;
  const feeMatch = (pageText || "").match(
    /(?:tổng tiền|số tiền phải thanh toán|số tiền|thành tiền)[^\d]{0,20}([\d.,]{3,12})/i
  );
  if (feeMatch) {
    const digits = feeMatch[1].replace(/[^\d]/g, "");
    feeAmount = parseInt(digits, 10) || 0;
  }
  const hasFee =
    wf && wf.hasFee === false
      ? false
      : !detectFeeFreeFromPage(pageText, feeAmount);
  const paymentStatus = hasFee ? detectPaymentStatusFromText(pageText) : "not_applicable";
  return { hasFee, feeAmount, paymentStatus };
}

function extractDigitizedCount() {
  // Chỉ đếm tệp trong vùng chi tiết hồ sơ đang mở (toàn trang có tệp của hồ sơ khác / biểu mẫu)
  const scope = findDossierDetailScope() || document;
  const links = Array.from(scope.querySelectorAll("a, span, td"));
  const files = new Set();
  for (const el of links) {
    const txt = (el.innerText || "").trim();
    if (txt.length > 4 && txt.length < 160 && /\.(pdf|docx?|png|jpe?g)$/i
      .test(txt)) {
      files.add(txt.toLowerCase());
    }
  }
  return files.size;
}

function extractOfficerNameFromHeader() {
  const txt = document.body ? (document.body.innerText || "") : "";
  const m = txt.match(/([A-ZÀ-Ỹ][a-zà-ỹ]+(?:\s+[A-ZÀ-Ỹ][a-zà-ỹ]+){1,4})\s*-\s*ĐV:/);
  return m ? m[1].trim() : "";
}

function extractDossierCodeFromPage() {
  const sources = [
    window.location.href || "",
    document.title || "",
    document.body ? (document.body.innerText || "").slice(0, 8000) : "",
  ];
  // Số thứ tự hồ sơ 6–8 chữ số, không dính thêm chữ số (khớp DOSSIER_REGEX của dossierExtractor)
  const strictRe =
    /\b((?:[0-9]{3}\.[0-9]{2}\.[0-9]{2}\.)?[A-Z][0-9]{2}(?:\.[0-9A-Z]{2,4})?-[0-9]{6}-[0-9]{6,8})(?![0-9])/i;
  for (const src of sources) {
    const m = src.match(strictRe);
    if (m && m[1]) return m[1];
  }
  return "";
}

// Không lấy mã đầu tiên trong danh sách hoặc mã vừa mở để gắn kết quả tra cứu.
// Hộp thoại hồ sơ có thể nằm trên danh sách, hộp thoại tra cứu có thể nằm trên hồ sơ.
function getIdentityScope() {
  const dialog = findDossierDetailScope();
  const codesIn = (str) => Array.from(new Set(
    String(str || "").match(new RegExp(DOSSIER_REGEX.source, "gi")) || []
  ));
  const codeFields = (root) => Array.from(root?.querySelectorAll?.(
    "input[name*='mahoso' i],input[id*='mahoso' i],input[name*='dossierCode' i]"
  ) || []).filter(isVisibleEl).map((el) => el.value).join(" ");
  if (dialog) {
    const codes = codesIn((dialog.innerText || "") + " " + codeFields(dialog));
    if (codes.length) return { root: dialog, code: codes.length === 1 ? codes[0] : "" };
  }
  const root = document.body;
  const bodyCodes = codesIn((root?.innerText || "") + " " + codeFields(root));
  const urlCodes = codesIn(window.location.href);
  const codes = new Set([...bodyCodes, ...urlCodes]);
  if (!codes.size) codesIn(document.title).forEach((code) => codes.add(code));
  return { root, code: codes.size === 1 ? [...codes][0] : "" };
}

function extractDossierContext(currentWorkflows, dossierCode) {
  // Đọc trong vùng chi tiết hồ sơ (hộp thoại đang mở) thay vì toàn trang
  const pageText = getDetailScopeText();
  const procedureCode = extractProcedureCode(pageText, currentWorkflows);
  const wf = (currentWorkflows && procedureCode)
    ? currentWorkflows[procedureCode]
    : null;
  const dueDate = extractDueDate(pageText, dossierCode || extractDossierCodeFromPage());
  const assignee = extractAssignee();
  const { hasFee, feeAmount, paymentStatus } = extractFeeAndPayment(
    pageText,
    wf
  );
  const digitizedCount = extractDigitizedCount();
  const officerName = extractOfficerNameFromHeader();
  const identity = window.PreflightValidator?.detectIdentityLookupState?.();
  const csdlChecked = Boolean(identity?.done && identity.code && identity.code === dossierCode);
  const digState =
    window.PreflightValidator &&
    typeof window.PreflightValidator.detectDigitizationState === "function"
      ? window.PreflightValidator.detectDigitizationState()
      : null;
  const hasSignedResult = Boolean(digState && digState.hasResultFile);
  const savedToRepo = Boolean(digState && digState.repoDone);
  // Trường mới (undefined = không đọc được -> máy tính điểm giữ cách cũ cho hồ sơ đó)
  const isOnline = detectSubmissionChannelFromText(pageText);
  const hasInputScan = detectInputScanState(digState);
  const hasResultFile = detectResultFileState(digState);
  const paymentChannel = detectPaymentChannel();
  return {
    isOnline,
    hasInputScan,
    hasResultFile,
    paymentChannel,
    dueDateSource: dueDate ? "page" : "",
    procedureCode,
    softwareId: (wf && wf.softwareId) || "btp-hotich",
    workingDayLimit: (wf && wf.workingDayLimit) || 1,
    hasFee,
    dueDate,
    assignee,
    feeAmount,
    paymentStatus,
    digitizedCount,
    hasSignedResult,
    savedToRepo,
    csdlChecked,
    csdlSource: csdlChecked ? identity.source : "",
    officerName,
  };
}

function savePendingReceive(contextData) {
  try {
    sessionStorage.setItem(PENDING_RECEIVE_KEY, JSON.stringify({
      savedAt: Date.now(),
      context: contextData || {},
    }));
  } catch (e) {
    // sessionStorage unavailable
  }
}

function consumePendingReceive() {
  try {
    const raw = sessionStorage.getItem(PENDING_RECEIVE_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(PENDING_RECEIVE_KEY);
    const parsed = JSON.parse(raw);
    if (!parsed || (Date.now() - parsed.savedAt) > PENDING_TTL_MS) {
      return null;
    }
    return parsed.context || {};
  } catch (e) {
    return null;
  }
}

if (typeof window !== "undefined") {
  window.DossierContext = {
    extractDossierContext,
    extractDossierCodeFromPage,
    getIdentityScope,
    extractDueDate,
    detectPaymentStatusFromText,
    detectSubmissionChannelFromText,
    detectInputScanState,
    detectResultFileState,
    receivedDateKeyFromCode,
    findDossierDetailScope,
    savePendingReceive,
    consumePendingReceive,
    parseVnDateToIso,
  };
}
