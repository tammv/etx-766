// Officer Report Module - Handles preview and submission of 766 reports

function buildScoreBreakdownHtml(b) {
  return `
    <div style="margin-top:8px;padding:8px;background:#f8fafc;` +
      `border:1px solid #e2e8f0;border-radius:6px;font-size:11.5px;">
      <div>• 1. Số hóa hồ sơ: <strong>` +
        `${b.digitization || 0}/22 đ</strong></div>
      <div>• 2. Tiến độ giải quyết: <strong>` +
        `${b.progress || 0}/20 đ</strong></div>
      <div>• 3. DVC trực tuyến: <strong>` +
        `${b.online || 0}/10 đ</strong></div>
      <div>• 4. Thanh toán online: <strong>` +
        `${b.payment || 0}/10 đ</strong></div>
    </div>
  `;
}

function buildReportContentHtml(data) {
  const { name, ward, score, tier, b, nowStr } = data;
  return `
    <div style="color:#15803d;font-weight:700;font-size:12.5px;` +
      `margin-bottom:8px;display:flex;align-items:center;gap:6px;">
      <span>✅ BÁO CÁO 766 ĐÃ ĐƯỢC LẬP THÀNH CÔNG!</span>
    </div>
    <div style="font-size:12px;color:#1e293b;line-height:1.6;">
      <div><strong>Họ tên cán bộ:</strong> ${name}</div>
      <div><strong>Đơn vị công tác:</strong> ${ward}</div>
      <div><strong>Thời gian lập:</strong> ${nowStr}</div>
      <div><strong>Điểm đánh giá:</strong> ` +
        `<span style="color:#0284c7;font-weight:800;font-size:13.5px;">` +
        `${score}/86 đ</span> (${tier})</div>
      ${buildScoreBreakdownHtml(b)}
      <div style="margin-top:8px;color:#0369a1;` +
        `font-size:11px;font-style:italic;">
        ℹ️ Chế độ xem trước: Bản ghi sẵn sàng gửi lên máy chủ C12!
      </div>
    </div>
  `;
}

function renderOfficerReportPreview(box, data) {
  box.style.display = "block";
  box.innerHTML = buildReportContentHtml(data);
  box.scrollIntoView({ behavior: "smooth" });
}

function handleOfficerReportSubmit(nameInput, wardInput, previewBox) {
  const name = nameInput ? nameInput.value.trim() : "";
  const ward = wardInput ? wardInput.value.trim() : "";
  if (!name || !ward) {
    alert("Vui lòng nhập đầy đủ Họ tên và Phường/Xã cán bộ!");
    return;
  }
  chrome.storage.local.set({ ETX_766_OFFICER_INFO: { name, ward } });
  chrome.runtime.sendMessage({ action: "GET_STATS" }, (response) => {
    const sc = response && response.scoreResult;
    const score = (sc && sc.total) ? sc.total.toFixed(2) : "50.00";
    const tier = (sc && sc.tier) || "Đang đánh giá";
    const b = (sc && sc.breakdown) || {};
    const nowStr = new Date().toLocaleString("vi-VN");
    renderOfficerReportPreview(
      previewBox,
      { name, ward, score, tier, b, nowStr }
    );
  });
}

function todayVnDateKey() {
  return new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
}

function slugifyFilePart(text) {
  return String(text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase()
    .slice(0, 40);
}

function downloadDailyJson(payload) {
  const officerPart = slugifyFilePart(payload.officer && payload.officer.name) ||
    "can-bo";
  const filename = `du-lieu-ngay-766-${officerPart}-${payload.date}.json`;
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
  return filename;
}

function setExportDailyMsg(msgEl, color, text) {
  if (!msgEl) return;
  msgEl.innerHTML = "";
  const span = document.createElement("span");
  span.style.color = color;
  span.style.fontWeight = "600";
  span.textContent = text;
  msgEl.appendChild(span);
}

function handleExportDailyData(dateInput, msgEl) {
  const dateKey = (dateInput && dateInput.value) || todayVnDateKey();
  chrome.runtime.sendMessage(
    { action: "EXPORT_DAILY_OFFICER_DATA", date: dateKey },
    (res) => {
      if (chrome.runtime.lastError || !res || !res.success || !res.payload) {
        const err = (res && res.error) ||
          (chrome.runtime.lastError && chrome.runtime.lastError.message) ||
          "Không đọc được dữ liệu";
        setExportDailyMsg(msgEl, "#b91c1c", `⚠️ Lỗi xuất dữ liệu: ${err}`);
        return;
      }
      const p = res.payload;
      if (p.summary.totalEvents === 0) {
        setExportDailyMsg(
          msgEl,
          "#b45309",
          `ℹ️ Ngày ${p.date} chưa có thao tác hồ sơ nào để xuất.`
        );
        return;
      }
      const filename = downloadDailyJson(p);
      if (p.officer && p.officer.deviceLinked === false) {
        setExportDailyMsg(
          msgEl,
          "#b45309",
          `⚠️ Đã xuất ${p.summary.totalEvents} sự kiện / ` +
            `${p.summary.dossierCount} hồ sơ ➔ ${filename}. ` +
            "Máy CHƯA nhập mã kết nối nên file chưa gắn mã cán bộ/đơn vị: " +
            "khi nạp lên hệ thống cần chỉ định cán bộ, hoặc nhập mã kết nối rồi bấm Đồng bộ."
        );
        return;
      }
      const legacy = p.summary.flagsFromCurrentState > 0
        ? ` · ${p.summary.flagsFromCurrentState} mốc cũ lấy cờ theo hồ sơ hiện tại`
        : "";
      const pending = (p.summary.pendingNotSynced > 0
        ? ` (${p.summary.pendingNotSynced} chưa đồng bộ)`
        : "") + legacy;
      setExportDailyMsg(
        msgEl,
        "#166534",
        `✅ Đã xuất ${p.summary.totalEvents} sự kiện / ` +
          `${p.summary.dossierCount} hồ sơ${pending} ➔ ${filename}`
      );
    }
  );
}

function setupDailyExport() {
  const dateInput = document.getElementById("export-daily-date");
  const btn = document.getElementById("btn-export-daily-data");
  const msgEl = document.getElementById("export-daily-msg");
  if (!btn) return;
  if (dateInput) {
    dateInput.value = todayVnDateKey();
    dateInput.max = todayVnDateKey();
  }
  btn.onclick = () => handleExportDailyData(dateInput, msgEl);
}

function setupOfficerReport() {
  setupDailyExport();
  const nameInput = document.getElementById("report-officer-name");
  const wardInput = document.getElementById("report-officer-ward");
  const btnSubmit = document.getElementById("btn-submit-report");
  const previewBox = document.getElementById("report-preview-box");
  if (!btnSubmit) return;

  chrome.storage.local.get("ETX_766_OFFICER_INFO", (res) => {
    if (res && res.ETX_766_OFFICER_INFO) {
      if (nameInput) nameInput.value = res.ETX_766_OFFICER_INFO.name || "";
      if (wardInput) wardInput.value = res.ETX_766_OFFICER_INFO.ward || "";
    }
  });

  btnSubmit.onclick = () => {
    handleOfficerReportSubmit(nameInput, wardInput, previewBox);
  };
}

if (typeof window !== "undefined") {
  window.OfficerReport = {
    setupOfficerReport,
    handleOfficerReportSubmit,
    handleExportDailyData,
  };
}
