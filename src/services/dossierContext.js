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

function extractDueDate(pageText) {
  const lines = (pageText || "").split(/\r?\n/);
  const labelRe = /ngày hẹn trả|hạn trả|ngày trả kết quả|hạn giải quyết/i;
  for (let i = 0; i < lines.length; i++) {
    if (!labelRe.test(lines[i])) continue;
    const chunk = `${lines[i]} ${lines[i + 1] || ""}`;
    const parsed = parseVnDateToIso(chunk);
    if (parsed) return parsed;
  }
  return null;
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

function extractFeeAndPayment(pageText, wf) {
  const lower = (pageText || "").toLowerCase();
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
  let paymentStatus = hasFee ? "unpaid" : "not_applicable";
  if (hasFee) {
    if (lower.includes("thanh toán thành công") ||
        lower.includes("đã thanh toán")) {
      paymentStatus = "paid";
    } else if (lower.includes("thanh toán bằng mã qr") ||
        lower.includes("quét mã qr")) {
      paymentStatus = "qr_pending";
    }
  }
  return { hasFee, feeAmount, paymentStatus };
}

function extractDigitizedCount() {
  const links = Array.from(document.querySelectorAll("a, span, td"));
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
  const strictRe =
    /\b((?:[0-9]{3}\.[0-9]{2}\.[0-9]{2}\.)?[A-Z][0-9]{2}(?:\.[0-9A-Z]{2,4})?-[0-9]{6}-[0-9]{3,8})\b/i;
  for (const src of sources) {
    const m = src.match(strictRe);
    if (m && m[1]) return m[1];
  }
  return "";
}

function extractDossierContext(currentWorkflows) {
  const pageText = document.body ? (document.body.innerText || "") : "";
  const procedureCode = extractProcedureCode(pageText, currentWorkflows);
  const wf = (currentWorkflows && procedureCode)
    ? currentWorkflows[procedureCode]
    : null;
  const dueDate = extractDueDate(pageText);
  const assignee = extractAssignee();
  const { hasFee, feeAmount, paymentStatus } = extractFeeAndPayment(
    pageText,
    wf
  );
  const digitizedCount = extractDigitizedCount();
  const officerName = extractOfficerNameFromHeader();
  const csdlChecked = Boolean(
    window.PreflightValidator &&
      typeof window.PreflightValidator.detectIdentityLookupState === "function" &&
      window.PreflightValidator.detectIdentityLookupState().done
  );
  const digState =
    window.PreflightValidator &&
    typeof window.PreflightValidator.detectDigitizationState === "function"
      ? window.PreflightValidator.detectDigitizationState()
      : null;
  const hasSignedResult = Boolean(digState && digState.hasResultFile);
  const savedToRepo = Boolean(digState && digState.repoDone);
  return {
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
    savePendingReceive,
    consumePendingReceive,
    parseVnDateToIso,
  };
}
