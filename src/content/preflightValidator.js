// Pre-flight Validator - 3 core 766 KPIs:
// 1. Tra cuu du lieu dung chung (Danh tinh so / CSDL dan cu / Lay tu kho)
// 2. Thanh toan truc tuyen (Select/Radio check, phi 0d, quen tao lenh TTTT)
// 3. So hoa ho so (Scan dau vao, dung o Ket qua xu ly, nut Luu vao kho)

let isBypassingValidation = false;
let currentGuardMode = "soft";
const SESSION_MUTE_KEY = "ETX766_MUTED_RULES";

if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
  chrome.storage.local.get("ETX_766_GUARD_MODE", (res) => {
    if (res && (res.ETX_766_GUARD_MODE === "strict" ||
        res.ETX_766_GUARD_MODE === "soft")) {
      currentGuardMode = res.ETX_766_GUARD_MODE;
    }
  });
  if (chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes.ETX_766_GUARD_MODE) {
        currentGuardMode = changes.ETX_766_GUARD_MODE.newValue || "soft";
      }
    });
  }
}
const acknowledgedPerScope = new Set();
const sessionActionFlags = {
  identityChecked: false,
  savedToRepo: false,
  paymentCreated: false,
};

function resetSessionActionFlags() {
  sessionActionFlags.identityChecked = false;
  sessionActionFlags.savedToRepo = false;
  sessionActionFlags.paymentCreated = false;
}

function loadMutedRules() {
  try {
    const raw = sessionStorage.getItem(SESSION_MUTE_KEY);
    return new Set(raw ? JSON.parse(raw) : []);
  } catch (e) {
    return new Set();
  }
}

function saveMutedRule(ruleId) {
  try {
    const set = loadMutedRules();
    set.add(ruleId);
    sessionStorage.setItem(SESSION_MUTE_KEY, JSON.stringify(Array.from(set)));
  } catch (e) {
    // Ignored when sessionStorage is restricted
  }
}

function getRuleScopeKey(ruleId, targetEl) {
  const dossierId = window.DossierExtractor &&
    typeof window.DossierExtractor.extractDossierCode === "function"
    ? window.DossierExtractor.extractDossierCode(targetEl, {})
    : "";
  const pageKey = dossierId || (window.location.pathname + window.location.search);
  return `${ruleId}::${pageKey}`;
}

function isRuleAcknowledged(ruleId, targetEl) {
  if (loadMutedRules().has(ruleId)) return true;
  return acknowledgedPerScope.has(getRuleScopeKey(ruleId, targetEl));
}

function wrapProceedWithAck(ruleId, targetEl, proceedFn) {
  return (opts) => {
    acknowledgedPerScope.add(getRuleScopeKey(ruleId, targetEl));
    if (opts && opts.muteForSession) {
      saveMutedRule(ruleId);
    }
    if (typeof proceedFn === "function") proceedFn();
  };
}

const IDENTITY_CHECKED_PREFIX = "ETX766_ID_CHECKED::";

function getIdentityStorageKey(dossierCode) {
  const code = dossierCode ||
    (window.DossierContext &&
      typeof window.DossierContext.extractDossierCodeFromPage === "function"
      ? window.DossierContext.extractDossierCodeFromPage()
      : "") ||
    (window.location.pathname + window.location.search);
  return `${IDENTITY_CHECKED_PREFIX}${code}`;
}

function isIdentityPersisted(dossierCode) {
  try {
    return sessionStorage.getItem(getIdentityStorageKey(dossierCode)) === "1";
  } catch (e) {
    return false;
  }
}

function markIdentityChecked(dossierCode) {
  sessionActionFlags.identityChecked = true;
  try {
    sessionStorage.setItem(getIdentityStorageKey(dossierCode), "1");
  } catch (e) {
    // Ignored when sessionStorage is restricted
  }
}

function recordPositiveActionClick(actionText) {
  const lower = (actionText || "").toLowerCase();
  if (lower.includes("danh tính số") || lower.includes("csdlqg") ||
      lower.includes("tra cứu dân cư") || lower.includes("lấy giấy tờ từ kho") ||
      lower.includes("khai thác csdl") || lower.includes("lấy dữ liệu") ||
      lower.includes("tra cứu thông tin") ||
      lower.includes("tra cứu giấy tờ vneid") ||
      lower.includes("tra cứu vneid") ||
      lower.includes("vneid") ||
      lower.includes("tra cứu dữ liệu")) {
    markIdentityChecked();
  }
  if (lower.includes("lưu vào kho") || lower.includes("lưu file vào kết quả")) {
    sessionActionFlags.savedToRepo = true;
  }
  if (lower.includes("thêm yêu cầu thanh toán") ||
      lower.includes("yêu cầu thanh toán") || lower.includes("thu phí") ||
      lower.includes("thanh toán bằng mã qr") ||
      lower.includes("tiếp tục thanh toán") ||
      lower.includes("xuất hóa đơn") ||
      lower.includes("xuất biên lai")) {
    sessionActionFlags.paymentCreated = true;
  }
}

function executeBypassedClick(el) {
  if (!el) return;
  isBypassingValidation = true;
  try {
    const anchor = el.closest ? el.closest("a") : null;
    const elToClick = (anchor && anchor.isConnected) ? anchor : el;
    if (typeof elToClick.click === "function") {
      elToClick.click();
    } else {
      elToClick.dispatchEvent(new MouseEvent("click", {
        bubbles: true, cancelable: true, view: window,
      }));
    }
  } catch (err) {
    // Ignored
  } finally {
    setTimeout(() => { isBypassingValidation = false; }, 350);
  }
}

/**
 * Viền vàng 4 giây để nhắc. opts.scroll=false: KHÔNG cuộn trang
 * (dùng cho lời nhắc khi cán bộ vẫn đang bấm tiếp, tránh trang tự nhảy).
 */
function pulseHighlight(el, opts) {
  if (!el) return;
  const shouldScroll = !opts || opts.scroll !== false;
  try {
    if (shouldScroll) el.scrollIntoView({ behavior: "smooth", block: "center" });
    const oldOutline = el.style.outline;
    const oldBoxShadow = el.style.boxShadow;
    el.style.outline = "3px solid #f59e0b";
    el.style.boxShadow = "0 0 15px rgba(245, 158, 11, 0.85)";
    setTimeout(() => {
      el.style.outline = oldOutline;
      el.style.boxShadow = oldBoxShadow;
    }, 4000);
  } catch (e) {
    // Ignored
  }
}

function findButtonByKeywords(keywords) {
  const els = Array.from(
    document.querySelectorAll("button, a, [role='button'], [role='tab']")
  );
  return els.find((el) => {
    // textContent (không ép trình duyệt tính lại bố cục như innerText) để click không bị chậm
    const t = (el.textContent || "").toLowerCase().replace(/\s+/g, " ").trim();
    if (!t || t.length > 80 || !keywords.some((k) => t.includes(k))) return false;
    return el.offsetParent !== null;
  }) || null;
}

// ─── DOM DETECTORS FOR 3 CORE KPIs ───────────────────────────

function detectIdentityLookupState() {
  const bodyTxt = (document.body.innerText || "").toLowerCase();
  const hasVerifiedText = bodyTxt.includes("đã xác nhận danh tính") ||
    bodyTxt.includes("danh tính hợp lệ") ||
    bodyTxt.includes("đã tra cứu csdl");
  const btnIdentity = findButtonByKeywords([
    "kiểm tra danh tính số", "tra cứu csdl", "xác thực danh tính",
    "tra cứu thông tin", "tra cứu giấy tờ vneid", "tra cứu vneid",
    "tra cứu dữ liệu khai thác",
  ]);
  const btnKho = findButtonByKeywords(["lấy giấy tờ từ kho", "lấy từ kho"]);
  const done = sessionActionFlags.identityChecked ||
    isIdentityPersisted() ||
    hasVerifiedText;
  return { done, btnIdentity, btnKho };
}

function detectSelectedPaymentMethod() {
  let selectedCash = false;
  let selectedOnline = false;
  let cashControl = null;

  document.querySelectorAll("select").forEach((sel) => {
    if (sel.offsetParent === null) return;
    const opt = sel.options[sel.selectedIndex];
    const txt = ((opt && opt.text) || "").toLowerCase();
    if (txt.includes("tiền mặt") || txt.includes("trực tiếp")) {
      selectedCash = true;
      cashControl = sel;
    }
    if (txt.includes("trực tuyến") || txt.includes("online") ||
        txt.includes("dvcqg") || txt.includes("cổng quốc gia")) {
      selectedOnline = true;
    }
  });

  document.querySelectorAll("input[type='radio']:checked").forEach((rad) => {
    const lbl = (rad.closest("label")?.innerText ||
      document.querySelector(`label[for="${rad.id}"]`)?.innerText || "")
      .toLowerCase();
    if (lbl.includes("tiền mặt") || lbl.includes("trực tiếp")) {
      selectedCash = true;
      cashControl = rad.closest("label") || rad;
    }
    if (lbl.includes("trực tuyến") || lbl.includes("online") ||
        lbl.includes("dvcqg")) {
      selectedOnline = true;
    }
  });

  return { selectedCash, selectedOnline, cashControl };
}

function detectPaymentStatusState() {
  const bodyTxt = (document.body.innerText || "").toLowerCase();
  const method = detectSelectedPaymentMethod();
  const isPaid = bodyTxt.includes("đã thanh toán") ||
    bodyTxt.includes("tt cổng quốc gia");
  const isUnpaid = bodyTxt.includes("chưa thanh toán");
  const hasFeeUi = bodyTxt.includes("lệ phí") || bodyTxt.includes("thu phí") ||
    !!findButtonByKeywords(["thêm yêu cầu thanh toán", "lệ phí"]);
  const done = isPaid || (sessionActionFlags.paymentCreated && !method.selectedCash) ||
    (method.selectedOnline && !isUnpaid);
  return { done, isPaid, isUnpaid, hasFeeUi, ...method };
}

const RESULT_HEADING_TEXTS = ["kết quả xử lý", "kết quả giải quyết", "file kết quả"];

/**
 * Tìm tiêu đề ô kết quả bằng cách duyệt các nút chữ 1 lần.
 * (Cách cũ đọc innerText của MỌI div/span trên trang -> rất chậm ở trang lớn, làm trễ cú click.)
 */
function findResultHeadingElement() {
  if (!document.body || typeof document.createTreeWalker !== "function") return null;
  const walker = document.createTreeWalker(document.body, 4 /* NodeFilter.SHOW_TEXT */);
  let node = walker.nextNode();
  while (node) {
    const raw = node.nodeValue || "";
    if (raw.length <= 40) {
      const t = raw.trim().toLowerCase().replace(/\s*:$/, "");
      if (RESULT_HEADING_TEXTS.includes(t) && node.parentElement) {
        return node.parentElement;
      }
    }
    node = walker.nextNode();
  }
  return null;
}

function findResultSectionContainer() {
  const heading = findResultHeadingElement();
  if (!heading) return null;
  return heading.closest(".card, .box, .panel, section, table, .ant-card") ||
    heading.parentElement?.parentElement || heading.parentElement;
}

function detectDigitizationState() {
  const rows = document.querySelectorAll(
    "table tbody tr, .file-item, [class*='tep-dinh-kem']"
  );
  let missingInput = false;
  let hasInputFile = false;
  rows.forEach((row) => {
    const t = (row.innerText || "").toLowerCase();
    const hasFile = t.includes(".pdf") || t.includes(".doc") || t.includes(".png");
    if (hasFile) hasInputFile = true;
    if (t.includes("chọn tệp") && !hasFile) missingInput = true;
  });

  const resultBox = findResultSectionContainer();
  let hasResultFile = false;
  if (resultBox) {
    const rTxt = (resultBox.innerText || "").toLowerCase();
    hasResultFile = rTxt.includes(".pdf") || rTxt.includes(".doc");
  } else {
    const bodyTxt = (document.body.innerText || "").toLowerCase();
    hasResultFile = bodyTxt.includes("-kq.pdf") || bodyTxt.includes("kết quả ký số");
  }

  const repoCheckbox = document.querySelector(
    "input[type='checkbox'][id*='kho'], input[type='checkbox'][name*='kho']"
  );
  const repoBtn = findButtonByKeywords(["lưu vào kho"]);
  const repoDone = sessionActionFlags.savedToRepo ||
    (repoCheckbox ? repoCheckbox.checked : !repoBtn);

  return {
    missingInput,
    hasInputFile,
    hasResultFile,
    repoDone,
    repoCheckbox,
    repoBtn,
    resultBox,
  };
}

function getThreeKpiChecklistStatus() {
  const idState = detectIdentityLookupState();
  const payState = detectPaymentStatusState();
  const digState = detectDigitizationState();

  // Ký số kết quả chỉ là lời nhắc, không làm chỉ số "Số hóa" thành chưa đạt
  const digDone = !digState.missingInput && digState.repoDone;
  const digNote = digState.missingInput
    ? "Thiếu scan đầu vào"
    : (!digState.repoDone
      ? "Chưa bấm Lưu vào kho"
      : (!digState.hasResultFile
        ? "Đủ scan & Lưu kho · nhắc kiểm tra ký số KQ"
        : "Đủ file & Lưu kho"));

  const payDone = !payState.hasFeeUi || payState.done;
  const payNote = !payState.hasFeeUi
    ? "Không phát sinh phí"
    : (payState.selectedCash
      ? "Đang chọn Tiền mặt — đổi sang QR!"
      : (payState.isPaid
        ? "Đã thanh toán online"
        : (payState.isUnpaid
          ? "Chưa thanh toán — tạo lệnh QR (Mã 6)"
          : "Nhắc kiểm tra tab Lệ phí / Thanh toán QR")));

  return {
    identity: {
      ok: idState.done,
      label: "Kiểm tra thông tin dân cư",
      note: idState.done
        ? "Đã tra cứu CSDL dân cư / Kho"
        : "Nhắc bấm 'Kiểm tra danh tính số' / CSDL dân cư",
    },
    payment: {
      ok: payDone,
      label: "Thanh toán hồ sơ (QR)",
      note: payNote,
    },
    digitization: {
      ok: digDone,
      label: "Số hóa hồ sơ",
      note: digNote,
    },
  };
}

// ─── STEP VALIDATORS ─────────────────────────────────────────

function validateReceptionStep(actionEl, proceedFn) {
  const idState = detectIdentityLookupState();
  if (!idState.done && idState.btnIdentity &&
      !isRuleAcknowledged("R1_IDENTITY", actionEl)) {
    pulseHighlight(idState.btnIdentity);
    window.UIOverlay.showPreflightRemindModal(
      "🪪 CHỈ SỐ 1: CHƯA TRA CỨU DỮ LIỆU / DANH TÍNH SỐ",
      "Chưa bấm 'Kiểm tra danh tính số' (CSDLQG về dân cư)! Bỏ qua bước này sẽ mất 2–4 điểm Tra cứu & Tái sử dụng dữ liệu.",
      [
        "Bấm nút 'Kiểm tra danh tính số' (đang được viền vàng trên màn hình) để khai thác CSDLQG về dân cư.",
        "Nếu công dân đã có giấy tờ trong kho, bấm thêm 'Lấy giấy tờ từ kho'.",
        "Nếu hệ thống CSDL dân cư đang bảo trì, bạn có thể bấm 'Vẫn tiếp tục'.",
      ],
      wrapProceedWithAck("R1_IDENTITY", actionEl, proceedFn)
    );
    return false;
  }

  const digState = detectDigitizationState();
  if (digState.missingInput && !isRuleAcknowledged("R2_SCAN", actionEl)) {
    window.UIOverlay.showPreflightRemindModal(
      "📁 CHỈ SỐ 3: THIẾU TỆP SỐ HÓA ĐẦU VÀO (MÃ 2)",
      "Phát hiện thành phần giấy tờ chưa đính kèm file scan! Cổng DVCQG sẽ trừ điểm Số hóa hồ sơ.",
      [
        "Hồ sơ ở Mã 2 cần đính kèm đủ tệp scan thành phần hồ sơ.",
        "Tải tệp PDF/ảnh hoặc lấy từ kho dữ liệu trước khi bấm Tiếp nhận.",
      ],
      wrapProceedWithAck("R2_SCAN", actionEl, proceedFn)
    );
    return false;
  }

  if (!idState.done && idState.btnKho &&
      !isRuleAcknowledged("R1A_REPO", actionEl)) {
    pulseHighlight(idState.btnKho);
    window.UIOverlay.showPreflightRemindModal(
      "🏛️ CHỈ SỐ 1: GỢI Ý LẤY GIẤY TỜ TỪ KHO DỮ LIỆU",
      "Hồ sơ chưa khai thác từ Kho dữ liệu cá nhân công dân. Hãy kiểm tra nút 'Lấy giấy tờ từ kho' để cộng điểm tái sử dụng.",
      [
        "Bấm nút 'Lấy giấy tờ từ kho' (đang viền vàng) nếu công dân đã có hồ sơ số hóa.",
        "Nếu công dân nộp lần đầu chưa có kho, bấm 'Vẫn tiếp tục'.",
      ],
      wrapProceedWithAck("R1A_REPO", actionEl, proceedFn)
    );
    return false;
  }
  return true;
}

function validatePaymentStep(actionEl, proceedFn) {
  const feeInputs = document.querySelectorAll(
    "input[name*='phi'], input[id*='phi'], input[class*='fee'], " +
    "input[name*='price'], input[id*='price']"
  );
  let emptyFeeInput = null;
  feeInputs.forEach((inp) => {
    if (inp.offsetParent !== null && inp.value.trim() === "") {
      emptyFeeInput = inp;
    }
  });
  if (emptyFeeInput && !isRuleAcknowledged("R2A_FEE_EMPTY", actionEl)) {
    pulseHighlight(emptyFeeInput);
    window.UIOverlay.showPreflightRemindModal(
      "💰 CHỈ SỐ 2: Ô PHÍ/LỆ PHÍ ĐANG ĐỂ TRỐNG",
      "Quy định 766: Hồ sơ thuộc thủ tục có phí nếu được miễn BẮT BUỘC nhập số 0, không để trống!",
      [
        "Nhập đúng số tiền phí hoặc nhập 0 nếu thuộc diện miễn giảm.",
        "Để trống sẽ khiến hệ thống tính là chưa khai báo nghĩa vụ tài chính.",
      ],
      wrapProceedWithAck("R2A_FEE_EMPTY", actionEl, proceedFn)
    );
    return false;
  }

  const payState = detectPaymentStatusState();
  if (payState.selectedCash && !isRuleAcknowledged("R2B_CASH", actionEl)) {
    if (payState.cashControl) pulseHighlight(payState.cashControl);
    window.UIOverlay.showPreflightRemindModal(
      "💳 CHỈ SỐ 2: ĐANG CHỌN THANH TOÁN TIỀN MẶT / TRỰC TIẾP",
      "Hồ sơ đang chọn 'Tiền mặt/Trực tiếp' thay vì 'Thanh toán trực tuyến qua Cổng DVCQG' — sẽ bị 0 điểm Thanh toán trực tuyến (mất tới 10đ)!",
      [
        "Đổi ô hình thức thanh toán (đang viền vàng) sang 'Thanh toán trực tuyến / Cổng DVCQG'.",
        "Chỉ bấm 'Vẫn tiếp tục' nếu công dân thuộc trường hợp bất khả kháng không thể thanh toán online.",
      ],
      wrapProceedWithAck("R2B_CASH", actionEl, proceedFn)
    );
    return false;
  }
  return true;
}

const SIGNED_REMINDER_TEXT =
  "✍️ Nhắc 766: Kiểm tra kết quả đã ký số & có tệp PDF ở ô 'Kết quả xử lý' (nếu đã ký thì bỏ qua).";

/** Nhắc ký số kết quả (toast + viền ô kết quả), không bao giờ chặn thao tác. */
function remindSignedResult(digState) {
  const st = digState || detectDigitizationState();
  if (st.hasResultFile) return false;
  if (st.resultBox) pulseHighlight(st.resultBox, { scroll: false });
  if (window.UIOverlay && window.UIOverlay.showNotificationToast) {
    window.UIOverlay.showNotificationToast(SIGNED_REMINDER_TEXT);
  }
  return true;
}

function validateCompletionStep(actionEl, proceedFn) {
  const payState = detectPaymentStatusState();
  if (payState.hasFeeUi && (payState.isUnpaid || payState.selectedCash) &&
      !isRuleAcknowledged("R2C_UNPAID", actionEl)) {
    const tabFee = findButtonByKeywords(["thêm yêu cầu thanh toán", "lệ phí"]);
    if (tabFee) pulseHighlight(tabFee);
    window.UIOverlay.showPreflightRemindModal(
      "💳 CHỈ SỐ 2: HỒ SƠ CÓ PHÍ CHƯA THANH TOÁN TRỰC TUYẾN",
      "Phát hiện hồ sơ vẫn ở trạng thái 'Chưa thanh toán' hoặc chọn tiền mặt! Cần kiểm tra tab Lệ phí / đối soát gạch nợ trước khi trả kết quả.",
      [
        "Mở tab 'Lệ phí' hoặc nút '+ Thêm yêu cầu thanh toán' để tạo lệnh TTTT qua Cổng DVCQG.",
        "Nếu công dân đã chuyển khoản, kiểm tra đối soát gạch nợ trước khi kết thúc hồ sơ.",
      ],
      wrapProceedWithAck("R2C_UNPAID", actionEl, proceedFn)
    );
    return false;
  }

  const digState = detectDigitizationState();
  // Ký số: CHỈ NHẮC, không chặn. Qua bước tiếp nhận/duyệt thường đã có ký số,
  // trang có thể không hiện tệp ở ô kết quả nên dễ báo nhầm.
  remindSignedResult(digState);

  // Lưu vào kho: đã qua tiếp nhận -> chỉ nhắc (viền nút), không chặn, không trừ điểm
  if (!digState.repoDone) {
    pulseHighlight(digState.repoCheckbox || digState.repoBtn, { scroll: false });
  }
  return true;
}

function validateSupplementStep(actionEl, proceedFn) {
  const pageText = (document.body.innerText || "").toLowerCase();
  const alreadySupp = pageText.includes("yêu cầu bổ sung") ||
    pageText.includes("bổ sung lần 1") ||
    pageText.includes("lần bổ sung: 1");

  if (alreadySupp && !isRuleAcknowledged("R4B_SUPP_2", actionEl)) {
    window.UIOverlay.showPreflightRemindModal(
      "🛑 BẪY CHÍ MẠNG: BỔ SUNG LẦN 2 (MÃ 5)",
      "Hồ sơ đã có yêu cầu bổ sung trước đó. Bổ sung từ 02 lần trở lên sẽ BỊ TRỪ 100% ĐIỂM TIẾN ĐỘ!",
      [
        "Quy định 766 chỉ cho phép yêu cầu bổ sung DUY NHẤT 01 LẦN.",
        "Vui lòng rà soát kỹ trước khi tiếp tục.",
      ],
      wrapProceedWithAck("R4B_SUPP_2", actionEl, proceedFn)
    );
    return false;
  }
  return true;
}

function isNavTabClick(target, text) {
  if (target && target.closest(
    "[role='tab'], [role='navigation'], nav, aside, " +
    ".ant-tabs-tab, .ant-menu-item, .sidebar, .side-menu, " +
    ".left-menu, .el-menu, .nav-item, .menu-item"
  )) {
    return true;
  }
  const lower = text.toLowerCase().trim();
  return lower.startsWith("chờ ") || lower.startsWith("đã trả") ||
    lower.startsWith("hồ sơ ") || lower.includes("danh sách") ||
    lower.includes("tra cứu") || lower.includes("thống kê");
}

function checkStepValidity(statusCode, norm, target, proceedFn) {
  const isReception = statusCode === 2 || norm === "tiếp nhận" ||
    norm === "tiếp nhận hồ sơ";
  if (isReception) return validateReceptionStep(target, proceedFn);
  if (statusCode === 5 || norm.includes("bổ sung")) {
    return validateSupplementStep(target, proceedFn);
  }
  if (statusCode === 6 || norm.includes("thu phí") || norm.includes("lệ phí") ||
      norm.includes("nvtc") || norm.includes("thanh toán")) {
    return validatePaymentStep(target, proceedFn);
  }
  if (statusCode === 9 || statusCode === 10 || norm.includes("trả kết quả") ||
      norm.includes("kết thúc") || norm.includes("hoàn thành") ||
      norm.includes("xử lý xong")) {
    return validateCompletionStep(target, proceedFn);
  }
  return true;
}

/**
 * Điểm ước tính của hồ sơ đang mở.
 * opts.pastReception = true khi cán bộ đang CHUYỂN TRẠNG THÁI sau bước tiếp nhận
 * (chuyển xử lý / trình ký / xử lý xong / trả KQ): scan đầu vào đã làm ở Mã 2 và kết quả
 * thường đã ký số -> cộng đủ 22đ Số hóa, các mục số hóa chỉ còn là lời nhắc, không trừ điểm.
 */
function evaluateCurrentDossierScore(hasFeeFlag, opts) {
  const pastReception = Boolean(opts && opts.pastReception);
  const idState = detectIdentityLookupState();
  const payState = detectPaymentStatusState();
  const digState = detectDigitizationState();
  const bodyTxt = (document.body.innerText || "").toLowerCase();
  const isFeeFree =
    hasFeeFlag === false ||
    (!payState.hasFeeUi &&
      (bodyTxt.includes("không thu phí") || bodyTxt.includes("miễn phí")));

  const missingSteps = [];
  const reminders = [];
  // Mục số hóa: trước/tại tiếp nhận -> bước còn thiếu (trừ điểm);
  // đã qua tiếp nhận -> chỉ nhắc, giữ đủ điểm.
  const flagDig = (text, short) => {
    if (pastReception) {
      reminders.push(short);
      return false;
    }
    missingSteps.push(text);
    return true;
  };

  let inputDigScore = 11;
  if ((digState.missingInput || !digState.hasInputFile) &&
      flagDig("Đính kèm file scan thành phần hồ sơ đầu vào (+11đ)",
        "Kiểm tra tệp scan đầu vào")) {
    inputDigScore = 0;
  }
  // Ký số kết quả: luôn chỉ nhắc, không trừ điểm
  if (!digState.hasResultFile) {
    reminders.push("Kiểm tra kết quả đã ký số / có tệp PDF kết quả");
  }
  let resultDigScore = 11;
  if (!digState.repoDone &&
      flagDig("Bấm 'Lưu vào kho' dữ liệu điện tử công dân (+5.5đ)",
        "Kiểm tra đã 'Lưu vào kho'")) {
    resultDigScore = 5.5;
  }
  let paymentScore = 10;
  if (!isFeeFree && !payState.done) {
    paymentScore = 0;
    missingSteps.push("Tạo lệnh Thanh toán trực tuyến QR / DVCQG Mã 6 (+10đ)");
  }
  if (!idState.done && (idState.btnIdentity || idState.btnKho)) {
    missingSteps.push("Bấm 'Kiểm tra danh tính số / Tra cứu CSDL dân cư'");
  }
  const total = Math.round(
    (6 + 18 + 10 + 20 + inputDigScore + resultDigScore + paymentScore) * 100
  ) / 100;
  return {
    total,
    maxScore: 86,
    isFeeFree,
    hasSignedResult: digState.hasResultFile,
    savedToRepo: digState.repoDone,
    missingSteps,
    reminders,
  };
}

function isTransferOrCompleteAction(statusCode, norm) {
  return (
    statusCode === 4 ||
    statusCode === 9 ||
    statusCode === 10 ||
    norm.includes("chuyển lãnh đạo") ||
    norm.includes("chuyển xử lý") ||
    norm.includes("trình ký") ||
    norm.includes("trả kết quả") ||
    norm.includes("kết thúc") ||
    norm.includes("hoàn thành")
  );
}

function buildScoreToastMessage(actionName, evalRes) {
  const prefix = `📊 Hồ sơ đang đạt ${evalRes.total}/86 đ trước khi "${actionName.slice(0, 22)}"`;
  const remind = (evalRes.reminders || []).length > 0
    ? ` · ✍️ Nhắc: ${evalRes.reminders.slice(0, 2).join(" | ")}`
    : "";
  if (evalRes.missingSteps.length === 0) {
    return `✅ ${prefix} — Đạt chuẩn, sẵn sàng chuyển/hoàn thành!${remind}`;
  }
  return `⚠️ ${prefix} · Cần bổ sung: ${evalRes.missingSteps.slice(0, 2).join(" | ")}${remind}`;
}

function buildSoftWarnHint(statusCode, norm, actionName) {
  if (isTransferOrCompleteAction(statusCode, norm)) {
    const evalRes = evaluateCurrentDossierScore(undefined, { pastReception: true });
    return buildScoreToastMessage(actionName || norm, evalRes);
  }
  if (statusCode === 2 || norm.includes("tiếp nhận")) {
    return "⚠️ Nhắc nhẹ 766: Kiểm tra đã scan/đính kèm file giấy tờ đầu vào & tra cứu CSDL dân cư.";
  }
  if (statusCode === 5 || norm.includes("bổ sung")) {
    return "⚠️ Nhắc nhẹ 766: Chỉ nên yêu cầu bổ sung tối đa 01 lần để tránh mất điểm tiến độ.";
  }
  if (statusCode === 6 || norm.includes("thanh toán") || norm.includes("thu phí")) {
    return "⚠️ Nhắc nhẹ 766: Ưu tiên tạo mã QR Thanh toán trực tuyến (tránh chọn Tiền mặt).";
  }
  return "";
}

function isFileOrUploadTrigger(target, norm) {
  if (!target) return false;
  if (target.tagName === "INPUT" && target.type === "file") return true;
  if (target.querySelector && target.querySelector("input[type='file']")) {
    return true;
  }
  const lbl = target.closest ? target.closest("label") : null;
  if (lbl) {
    if (lbl.querySelector("input[type='file']")) return true;
    const forId = lbl.getAttribute("for");
    if (forId) {
      const inp = document.getElementById(forId);
      if (inp && inp.type === "file") return true;
    }
  }
  return /chọn tệp|chọn file|tập tin|tải tệp|tải lên|tải mẫu|đính kèm|upload|browse|lời chứng|ký số|rebind/i
    .test(norm || "");
}

function interceptActionClick(event, actionName, statusCode, resolvedTarget) {
  recordPositiveActionClick(actionName);
  if (isBypassingValidation) return true;
  const norm = actionName.toLowerCase().trim();
  const target = resolvedTarget || event.target;
  if (isNavTabClick(target, norm) || isFileOrUploadTrigger(target, norm)) {
    return true;
  }

  if (currentGuardMode === "soft") {
    // Chế độ nhắc nhẹ: KHÔNG chặn, và tính lời nhắc SAU khi trang xử lý xong cú click
    // (không làm trễ thao tác của cán bộ).
    setTimeout(() => {
      try {
        const hint = buildSoftWarnHint(statusCode, norm, actionName);
        if (hint && window.UIOverlay && window.UIOverlay.showNotificationToast) {
          window.UIOverlay.showNotificationToast(hint);
        }
      } catch (e) {
        // Ignored
      }
    }, 0);
    return true;
  }

  if (isTransferOrCompleteAction(statusCode, norm) &&
      !isRuleAcknowledged("SCORE_PRE_TRANSFER", target)) {
    const evalRes = evaluateCurrentDossierScore(undefined, { pastReception: true });
    if (evalRes.missingSteps.length > 0 && window.UIOverlay &&
        window.UIOverlay.showPreflightRemindModal) {
      window.UIOverlay.showPreflightRemindModal(
        `📊 Điểm hồ sơ hiện tại: ${evalRes.total}/86 đ`,
        `Hồ sơ còn thiếu ${Math.round((86 - evalRes.total) * 100) / 100} điểm trước khi "${actionName}". Bạn nên hoàn thiện các bước sau:`,
        evalRes.missingSteps,
        wrapProceedWithAck("SCORE_PRE_TRANSFER", target, () => executeBypassedClick(target))
      );
      event.preventDefault();
      event.stopPropagation();
      return false;
    }
  }

  const proceedFn = () => executeBypassedClick(target);
  const valid = checkStepValidity(statusCode, norm, target, proceedFn);
  if (!valid) {
    event.preventDefault();
    event.stopPropagation();
    return false;
  }
  return true;
}

if (typeof window !== "undefined") {
  window.PreflightValidator = {
    validateReceptionStep,
    validateSupplementStep,
    validatePaymentStep,
    validateCompletionStep,
    interceptActionClick,
    recordPositiveActionClick,
    getThreeKpiChecklistStatus,
    detectIdentityLookupState,
    detectDigitizationState,
    detectSelectedPaymentMethod,
    evaluateCurrentDossierScore,
    resetSessionActionFlags,
    markIdentityChecked,
    isBypassing: () => isBypassingValidation,
  };
}
