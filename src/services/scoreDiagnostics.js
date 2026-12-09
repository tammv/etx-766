// Score Diagnostics Service - Analyzes 766 deductions and recommends actions

const MAX_SCORES = {
  DIGITIZATION: 22.0,
  PROGRESS: 20.0,
  ONLINE: 10.0,
  PAYMENT: 10.0,
  SATISFACTION: 18.0,
};

function getDigitizationDiagnostic(stats, score) {
  const lost = Math.round((MAX_SCORES.DIGITIZATION - score) * 100) / 100;
  if (lost <= 0) return null;
  return {
    group: "Số hóa hồ sơ (Tối đa 22đ)",
    lostPoints: lost,
    currentScore: score,
    maxScore: MAX_SCORES.DIGITIZATION,
    reason: "Thao tác tiếp nhận chưa scan đính kèm tệp giấy tờ đầu vào " +
      "(TepDinhKemId) hoặc chưa tải lên file PDF kết quả ký số điện tử " +
      "(GiayToId).",
    solution: "Bắt buộc bấm đính kèm tệp scan PDF khi tiếp nhận (Mã 2) " +
      "và tải file kết quả đã ký số điện tử của Lãnh đạo khi trả kết quả " +
      "(Mã 10).",
  };
}

function getProgressDiagnostic(stats, score) {
  const lost = Math.round((MAX_SCORES.PROGRESS - score) * 100) / 100;
  if (lost <= 0) return null;
  return {
    group: "Tiến độ giải quyết (Tối đa 20đ)",
    lostPoints: lost,
    currentScore: score,
    maxScore: MAX_SCORES.PROGRESS,
    reason: "Hồ sơ tiếp nhận sau 15h00 bị lùi hạn sang ngày làm việc tiếp " +
      "theo (D+1), hồ sơ giải quyết trễ hạn, hoặc bị vướng bẫy yêu cầu " +
      "bổ sung từ lần 2 (Mã 5).",
    solution: "Rà soát toàn bộ hồ sơ để chỉ yêu cầu bổ sung duy nhất 01 " +
      "lần (Mã 5); ưu tiên xử lý dứt điểm các hồ sơ tồn đọng trước " +
      "khung giờ chốt 16h30 hàng ngày.",
  };
}

function getOnlineDiagnostic(stats, score) {
  const lost = Math.round((MAX_SCORES.ONLINE - score) * 100) / 100;
  if (lost <= 0) return null;
  return {
    group: "Dịch vụ công trực tuyến (Tối đa 10đ)",
    lostPoints: lost,
    currentScore: score,
    maxScore: MAX_SCORES.ONLINE,
    reason: "Tỷ lệ tiếp nhận hồ sơ trực tuyến chưa đạt 100%; còn nhiều " +
      "thao tác nộp trực tiếp hồ sơ giấy tại quầy Một cửa.",
    solution: "Khuyến khích và hướng dẫn công dân nộp hồ sơ qua Cổng " +
      "DVC Quốc gia hoặc Cổng DVC Tỉnh/Bộ để tự động cộng đủ 10 điểm " +
      "trực tuyến.",
  };
}

function getPaymentDiagnostic(stats, score) {
  if (stats && stats.totalReceived > 0 && stats.feeRequiredCount === 0) {
    return null;
  }
  const lost = Math.round((MAX_SCORES.PAYMENT - score) * 100) / 100;
  if (lost <= 0) return null;
  return {
    group: "Thanh toán trực tuyến (Tối đa 10đ)",
    lostPoints: lost,
    currentScore: score,
    maxScore: MAX_SCORES.PAYMENT,
    reason: "Chưa kích hoạt hoặc chưa ghi nhận thao tác thanh toán phí, " +
      "lệ phí trực tuyến qua Cổng thanh toán (Mã 6).",
    solution: "Tại bước thu phí/lệ phí, chuyển trạng thái sang Mã 6 và " +
      "chọn thanh toán online (VNPAY / DVCQG / biên lai điện tử).",
  };
}

function getSatisfactionDiagnostic(stats, score) {
  const lost = Math.round((MAX_SCORES.SATISFACTION - score) * 100) / 100;
  if (lost <= 0) return null;
  return {
    group: "Mức độ hài lòng (Tối đa 18đ)",
    lostPoints: lost,
    currentScore: score,
    maxScore: MAX_SCORES.SATISFACTION,
    reason: "Chưa ghi nhận đủ lượt đánh giá khảo sát sự hài lòng hoặc có " +
      "phản ánh chậm trễ thủ tục.",
    solution: "Mời công dân quét mã QR đánh giá sự hài lòng ngay sau khi " +
      "nhận kết quả tại quầy.",
  };
}

function analyzeAllDeductions(stats, scoreResult) {
  const b = (scoreResult && scoreResult.breakdown) || {
    digitization: 0, progress: 0, online: 0, payment: 0, satisfaction: 0,
  };
  const list = [
    getDigitizationDiagnostic(stats, b.digitization || 0),
    getProgressDiagnostic(stats, b.progress || 0),
    getOnlineDiagnostic(stats, b.online || 0),
    getPaymentDiagnostic(stats, b.payment || 0),
    getSatisfactionDiagnostic(stats, b.satisfaction || 0),
  ].filter(Boolean);

  const totalLost = list.reduce((acc, cur) => acc + cur.lostPoints, 0);
  return {
    totalLost: Math.round(totalLost * 100) / 100,
    items: list,
    isInitial: (scoreResult.total || 0) === 0,
  };
}

function renderDeductionItemHtml(item) {
  return `
    <div style="background:#ffffff;border:1px solid #fed7aa;` +
      `border-radius:6px;padding:8px 10px;margin-bottom:8px;">
      <div style="display:flex;justify-content:space-between;` +
        `align-items:center;margin-bottom:4px;">
        <strong style="color:#c2410c;font-size:12px;">📌 ${item.group}</strong>
        <span style="color:#dc2626;font-weight:700;font-size:11.5px;">` +
          `- ${item.lostPoints} đ</span>
      </div>
      <div style="margin-bottom:4px;color:#7c2d12;">
        <strong>❌ Điều làm mất điểm:</strong> ${item.reason}
      </div>
      <div style="color:#15803d;background:#f0fdf4;padding:4px 8px;` +
        `border-radius:4px;border:1px solid #bbf7d0;">
        <strong>💡 Thao tác bổ sung:</strong> ${item.solution}
      </div>
    </div>
  `;
}

function renderInitialNoticeHtml() {
  return `
    <div style="background:#ffffff;border:1px solid #fed7aa;` +
      `border-radius:6px;padding:10px;color:#7c2d12;">
      <div style="font-weight:700;margin-bottom:4px;">` +
        `⚡ Chưa phát sinh dữ liệu trong ca làm việc hôm nay</div>
      <div>Để bảo toàn <strong>86/86 điểm chuẩn 766</strong>, ` +
        `cán bộ cần lưu ý bổ sung đầy đủ 03 thao tác cốt lõi:</div>
      <ul style="margin:6px 0 0;padding-left:18px;">
        <li>Đính kèm file scan giấy tờ đầu vào ở bước Tiếp nhận (Mã 2).</li>
        <li>Chỉ yêu cầu bổ sung duy nhất 01 lần nếu hồ sơ thiếu (Mã 5).</li>
        <li>Ký số điện tử và đính kèm file kết quả trước khi Trả (Mã 10).</li>
      </ul>
    </div>
  `;
}

function renderPerfectNoticeHtml() {
  return `
    <div style="background:#f0fdf4;border:1px solid #86efac;` +
      `border-radius:6px;padding:10px;color:#166534;">
      <div style="font-weight:700;display:flex;align-items:center;gap:4px;">` +
        `<span>✅ XUẤT SẮC: KHÔNG PHÁT HIỆN THẤT THOÁT ĐIỂM!</span></div>
      <div style="margin-top:4px;">` +
        `Toàn bộ quy trình và thao tác của cán bộ đã đáp ứng 100% ` +
        `chuẩn Bộ chỉ số 766 trên Cổng DVCQG/C12.</div>
    </div>
  `;
}

function renderDiagnostics(container, badgeEl, stats, scoreResult) {
  if (!container) return;
  const analysis = analyzeAllDeductions(stats || {}, scoreResult || {});
  if (badgeEl) {
    badgeEl.innerText = analysis.totalLost > 0
      ? `Mất -${analysis.totalLost.toFixed(2)} đ`
      : "0 đ";
  }

  if (analysis.isInitial) {
    container.innerHTML = renderInitialNoticeHtml();
    return;
  }
  if (analysis.items.length === 0) {
    container.innerHTML = renderPerfectNoticeHtml();
    return;
  }
  container.innerHTML = analysis.items.map(renderDeductionItemHtml).join("");
}

if (typeof window !== "undefined") {
  window.ScoreDiagnostics = {
    analyzeAllDeductions,
    renderDiagnostics,
  };
}
