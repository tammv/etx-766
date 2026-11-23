// Pre-flight Validator - Validates 10-state conditions before submitting

function validateReceptionStep(actionEl) {
  // Checks if attachments exist before transitioning to Status 2
  const attachmentRows = document.querySelectorAll(
    "table tbody tr, .file-item, [class*='tep-dinh-kem']"
  );
  let hasMissingAttachment = false;
  if (attachmentRows.length > 0) {
    attachmentRows.forEach((row) => {
      const text = row.innerText.toLowerCase();
      if (text.includes("chọn tệp") && !text.includes(".pdf") && !text.includes(".doc")) {
        hasMissingAttachment = true;
      }
    });
  }

  if (hasMissingAttachment) {
    window.UIOverlay.showPreflightBlockModal(
      "Tiền kiểm Mã 2: Thiếu tệp số hóa đầu vào",
      "Phát hiện thành phần giấy tờ chưa scan đính kèm tệp! Cổng DVCQG/C12 sẽ trừ điểm Chỉ số 13 (Số hóa).",
      [
        "Hồ sơ ở Mã 2 bắt buộc phải có TepDinhKemId NOT NULL.",
        "Vui lòng scan và đính kèm đầy đủ giấy tờ trước khi bấm Tiếp nhận.",
      ]
    );
    return false;
  }
  return true;
}

function validateSupplementStep(actionEl) {
  // Checks if dossier has already been supplemented once (Status 5 trap)
  const pageText = document.body.innerText.toLowerCase();
  const alreadySupp = pageText.includes("yêu cầu bổ sung") || pageText.includes("bổ sung lần 1");

  if (alreadySupp) {
    window.UIOverlay.showPreflightBlockModal(
      "🛑 BẪY CHÍ MẠNG: BỔ SUNG LẦN 2 (MÃ 5)",
      "Hồ sơ này đã từng có yêu cầu bổ sung trước đó. Bổ sung từ 02 lần trở lên sẽ bị trừ 100% điểm tiến độ Chỉ số 766!",
      [
        "Quy định 766 chỉ cho phép hướng dẫn bổ sung DUY NHẤT 01 LẦN.",
        "Vui lòng kiểm tra lại toàn bộ giấy tờ hoặc liên hệ công dân trực tiếp.",
      ]
    );
    return false;
  }
  return true;
}

function validateCompletionStep(actionEl) {
  // Checks if signed PDF result is uploaded before transitioning to Status 10
  const pageText = document.body.innerText.toLowerCase();
  const hasSignedResult = pageText.includes("kết quả") && (pageText.includes(".pdf") || pageText.includes("ký số"));

  if (!hasSignedResult) {
    window.UIOverlay.showPreflightBlockModal(
      "Tiền kiểm Mã 10: Thiếu kết quả điện tử ký số",
      "Chưa phát hiện file PDF Kết quả xử lý có chữ ký số Lãnh đạo! Bạn sẽ mất trắng điểm Chỉ số 12 & 15.",
      [
        "Quy chuẩn Mã 10 bắt buộc phải có file kết quả điện tử ký số (GiayToId).",
        "Đính kèm file kết quả ký số trước khi hoàn thành việc trả kết quả cho công dân.",
      ]
    );
    return false;
  }
  return true;
}

function isNavTabClick(target, text) {
  if (target && target.closest("[role='tab'], .ant-tabs-tab, .ant-menu-item")) {
    return true;
  }
  const lower = text.toLowerCase().trim();
  return lower.startsWith("chờ ") || lower.includes("danh sách");
}

function interceptActionClick(event, actionName, statusCode) {
  const norm = actionName.toLowerCase().trim();
  const target = event.target;

  if (isNavTabClick(target, norm)) {
    return true;
  }

  const isReception = statusCode === 2 || norm === "tiếp nhận" ||
    norm === "tiếp nhận hồ sơ";
  if (isReception) {
    if (!validateReceptionStep(target)) {
      event.preventDefault();
      event.stopPropagation();
      return false;
    }
  } else if (statusCode === 5 || norm.includes("bổ sung")) {
    if (!validateSupplementStep(target)) {
      event.preventDefault();
      event.stopPropagation();
      return false;
    }
  } else if (statusCode === 10 || norm.includes("trả kết quả") ||
             norm.includes("kết thúc")) {
    if (!validateCompletionStep(target)) {
      event.preventDefault();
      event.stopPropagation();
      return false;
    }
  }
  return true;
}

if (typeof window !== "undefined") {
  window.PreflightValidator = {
    validateReceptionStep,
    validateSupplementStep,
    validateCompletionStep,
    interceptActionClick,
  };
}
