// Main Content Script with URL restriction and smart row tracking

let currentWorkflows = {};
let trackedDossierMap = {};
let pendingIdentityChecks = {};
let currentOfficerName = "";
let isServicePageActive = false;
let tableObserver = null;
const syncedCode9Set = new Set();
const claimedDetailSet = new Set();

function loadOfficerAndTrackedDossiers() {
  try {
    if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
      chrome.storage.local.get(
        ["ETX_766_DOSSIER_STATES", "ETX_766_OFFICER_INFO", "ETX_766_IDENTITY_CHECKS"],
        (res) => {
          trackedDossierMap = (res && res.ETX_766_DOSSIER_STATES) || {};
          pendingIdentityChecks = res?.ETX_766_IDENTITY_CHECKS || {};
          if (isServicePageActive) scheduleKpiRefresh();
          const info = (res && res.ETX_766_OFFICER_INFO) || {};
          const headerName =
            window.DossierContext &&
            typeof window.DossierContext.extractOfficerNameFromHeader === "function"
              ? window.DossierContext.extractOfficerNameFromHeader()
              : "";
          currentOfficerName = (info.name || headerName || "").trim();
        }
      );
    }
  } catch (e) {
    // Ignored
  }
}

function isDossierOwnedByOfficer(dossierId, rowText) {
  if (dossierId && trackedDossierMap[dossierId]) return true;
  const name = (currentOfficerName || "").trim().toLowerCase();
  if (name.length >= 4 && (rowText || "").toLowerCase().includes(name)) {
    return true;
  }
  return false;
}

function isMatchingServicePage(workflows) {
  if (!workflows || Object.keys(workflows).length === 0) {
    return false;
  }
  const href = window.location.href;
  const path = window.location.pathname;
  const host = window.location.hostname;

  for (const wf of Object.values(workflows)) {
    if (!wf) continue;
    if (wf.serviceUrl &&
        (href === wf.serviceUrl || href.startsWith(wf.serviceUrl))) {
      return true;
    }
    if (wf.urlPattern && href.startsWith(wf.urlPattern)) {
      return true;
    }
    if (wf.servicePath && path === wf.servicePath) {
      return true;
    }
    if (wf.guideUrl &&
        (href.includes(wf.guideUrl) || wf.guideUrl.includes(host))) {
      return true;
    }
  }

  const isGov =
    /motcua|dvc|hccd|bkhcn|dichvucong|moj\.gov\.vn|moc\.gov\.vn/i.test(host);
  const isDossierRoute =
    /danh-sach|ho-so|tiep-nhan|tra-ket-qua|motcua|application|thu-ly|thu-phi/i
      .test(path);
  return isGov && isDossierRoute;
}

function safeSendRuntimeMessage(payload, cb) {
  try {
    if (typeof chrome === "undefined" || !chrome.runtime || !chrome.runtime.id) {
      return;
    }
    chrome.runtime.sendMessage(payload, (res) => {
      try {
        if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.id) {
          void chrome.runtime.lastError;
        }
        if (cb) cb(res);
      } catch (e) {
        // Extension context invalidated
      }
    });
  } catch (e) {
    // Extension context invalidated
  }
}

async function initializeData() {
  window.IdentityLookup.configure({
    restore(code) {
      const record = trackedDossierMap[code];
      if (record?.csdlChecked && record.csdlSource) return record.csdlSource;
      return getPendingIdentitySource(pendingIdentityChecks[code]);
    },
    save(dossierId, csdlSource) {
      safeSendRuntimeMessage({ action: "CONFIRM_IDENTITY", data: { dossierId, csdlSource } }, (res) => {
        if (!res?.success) {
          window.UIOverlay.showNotificationToast("Chưa lưu được kết quả tra cứu. Vui lòng kiểm tra lại.");
        }
      });
    },
    refresh: () => setTimeout(refreshKpiMiniChecklist, 0),
  });
  loadOfficerAndTrackedDossiers();
  safeSendRuntimeMessage({ action: "GET_WORKFLOWS" }, (response) => {
    if (response && response.workflows) {
      currentWorkflows = response.workflows;
      evaluateAndActivateService();
    }
  });

  if (chrome && chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "local") return;
      if (changes.ETX_766_WORKFLOWS) {
        currentWorkflows = changes.ETX_766_WORKFLOWS.newValue || {};
        evaluateAndActivateService();
      }
      if (changes.ETX_766_DOSSIER_STATES) {
        trackedDossierMap = changes.ETX_766_DOSSIER_STATES.newValue || {};
      }
      if (changes.ETX_766_IDENTITY_CHECKS) {
        pendingIdentityChecks = changes.ETX_766_IDENTITY_CHECKS.newValue || {};
      }
      if (isServicePageActive && (changes.ETX_766_DOSSIER_STATES || changes.ETX_766_IDENTITY_CHECKS)) {
        scheduleKpiRefresh();
      }
      if (changes.ETX_766_OFFICER_INFO) {
        const info = changes.ETX_766_OFFICER_INFO.newValue || {};
        currentOfficerName = (info.name || currentOfficerName || "").trim();
      }
    });
  }

  setupGlobalActionInterception();
  setupSelectionLearningListener();
}

function evaluateAndActivateService() {
  const matches = isMatchingServicePage(currentWorkflows);
  if (matches && !isServicePageActive) {
    isServicePageActive = true;
    activateServiceMonitoring();
  } else if (!matches && isServicePageActive) {
    isServicePageActive = false;
    deactivateServiceMonitoring();
  }
}

let kpiRefreshTimer = null;
let lastDossierScopeKey = "";

function resetStateIfDossierChanged() {
  const pageCode = window.DossierContext.getIdentityScope().code;
  const scopeKey = `${window.location.pathname}${window.location.search}::${pageCode}`;
  if (scopeKey !== lastDossierScopeKey) {
    lastDossierScopeKey = scopeKey;
    if (
      window.PreflightValidator &&
      typeof window.PreflightValidator.resetSessionActionFlags === "function"
    ) {
      window.PreflightValidator.resetSessionActionFlags();
    }
    if (
      window.DossierExtractor &&
      typeof window.DossierExtractor.clearLastActiveDossier === "function"
    ) {
      window.DossierExtractor.clearLastActiveDossier();
    }
  }
  return pageCode;
}

function isDossierDetailScreen() {
  const txt = (document.body.innerText || "").toLowerCase();
  return txt.includes("thành phần hồ sơ") || txt.includes("kết quả xử lý") ||
    txt.includes("kiểm tra danh tính số") || txt.includes("thông tin thanh toán") ||
    txt.includes("thông tin hồ sơ chứng thực") ||
    txt.includes("thông tin chuyển xử lý") ||
    txt.includes("thụ lý hồ sơ") ||
    txt.includes("tập tin đính kèm") || txt.includes("tra cứu csdl dân cư") ||
    txt.includes("kiểm tra thông tin dân cư") || Boolean(window.IdentityLookup.findButton());
}

/**
 * Cán bộ bôi đen mã hồ sơ để "theo dõi": chỉ thêm vào danh sách theo dõi (Mã 1, không tính điểm,
 * không sinh sự kiện). Hồ sơ chỉ thành "đã tiếp nhận" khi cán bộ bấm Tiếp nhận thật.
 */
function claimOpenedDossierOnDetailPage(pageCode) {
  if (!pageCode || claimedDetailSet.has(pageCode)) return;
  claimedDetailSet.add(pageCode);
  const ctx = window.DossierContext
    ? window.DossierContext.extractDossierContext(currentWorkflows, pageCode)
    : {};
  safeSendRuntimeMessage({
    action: "CLAIM_OPENED_DOSSIER",
    data: {
      dossierId: pageCode,
      followOnly: true,
      ...ctx,
    },
  });
}

function refreshKpiMiniChecklist() {
  if (window !== window.top) return;
  const pageCode = resetStateIfDossierChanged();
  if (!isServicePageActive || !isDossierDetailScreen()) {
    if (window.UIOverlay && window.UIOverlay.hideKpiMiniChecklist) {
      window.UIOverlay.hideKpiMiniChecklist();
    }
    if (window.UIOverlay && window.UIOverlay.updateFloatingHudIdentityBadge) {
      window.UIOverlay.updateFloatingHudIdentityBadge("idle", false);
    }
    return;
  }
  if (!window.PreflightValidator || !window.UIOverlay ||
      !window.UIOverlay.showKpiMiniChecklist) {
    return;
  }
  const kpi = window.PreflightValidator.getThreeKpiChecklistStatus();
  const isTracked = Boolean(pageCode && trackedDossierMap[pageCode]);
  if (window.UIOverlay.updateFloatingHudIdentityBadge) {
    window.UIOverlay.updateFloatingHudIdentityBadge(
      kpi.identity.phase,
      true
    );
  }
  const onConfirmIdentity = () => {
    if (pageCode && window.confirm("Bạn đã đối chiếu kết quả tra cứu dân cư thành công cho hồ sơ " + pageCode + "?")) {
      if (!window.IdentityLookup.confirm(pageCode)) {
        window.UIOverlay.showNotificationToast("Hồ sơ hoặc kết quả đã thay đổi. Vui lòng kiểm tra lại.");
      }
    }
    refreshKpiMiniChecklist();
  };
  window.UIOverlay.showKpiMiniChecklist(
    kpi,
    pageCode,
    isTracked,
    onConfirmIdentity
  );
}

function scheduleKpiRefresh() {
  if (kpiRefreshTimer) clearTimeout(kpiRefreshTimer);
  kpiRefreshTimer = setTimeout(refreshKpiMiniChecklist, 400);
}

function activateServiceMonitoring() {
  safeSendRuntimeMessage({ action: "GET_STATS" }, (response) => {
    if (response && response.scoreResult && window.UIOverlay) {
      window.UIOverlay.showFloatingHud(response.scoreResult);
    }
  });
  cleanupRowGuideButtons();
  observePageTables();
  scanAllTableRows();
  scheduleKpiRefresh();
}

function deactivateServiceMonitoring() {
  window.IdentityLookup.reset();
  if (tableObserver) {
    tableObserver.disconnect();
    tableObserver = null;
  }
  if (tableScanTimer) {
    clearTimeout(tableScanTimer);
    tableScanTimer = null;
  }
}

function isDossierDataRow(row) {
  if (row.closest("thead")) return false;
  const cells = row.querySelectorAll("td");
  if (cells.length < 3) return false;

  const text = row.innerText.toLowerCase();
  if (text.includes("no data") || text.includes("không có dữ liệu")) {
    return false;
  }
  if (cells.length === 1 && cells[0].colSpan > 1) {
    return false;
  }
  return true;
}

function tryBindPendingReceive(dossierId, rowText) {
  if (!dossierId || !window.DossierContext) return;
  if (isWorkedDossier(trackedDossierMap[dossierId])) return;
  const pending = window.DossierContext.consumePendingReceive();
  if (!pending) return;
  const dueDate = pending.dueDate ||
    window.DossierContext.parseVnDateToIso(rowText);
  dispatchLoggedEvent({
    type: "RECEIVE_SUCCESS",
    statusCode: 2,
    source: "auto_list",
    isDigitized: (pending.digitizedCount || 0) > 0,
    // Hình thức nộp lấy từ trang lúc tiếp nhận (pending.isOnline); không còn gán cứng "trực tuyến"
    dossierId,
    ...pending,
    dueDate,
    note: "Tự động gắn mã hồ sơ mới sau Lưu & in phiếu hẹn",
  });
  if (window.UIOverlay) {
    window.UIOverlay.showNotificationToast(
      `🛡️ Trợ lý 766: Đã gắn mã hồ sơ mới ${dossierId} ➔ Mã 2`
    );
  }
}

function isFileOrModalTable(row) {
  if (!row) return true;
  if (row.closest(
    ".modal, .ant-modal, .el-dialog, [role='dialog'], .drawer, .ant-drawer"
  )) {
    return true;
  }
  const table = row.closest("table");
  if (!table) return false;
  if (/grdFile|grdHoSoKemTheo|grdFileBieuMau|grdFileXuLyThem/i
    .test(table.id || "")) {
    return true;
  }
  if (table.querySelector("input[type='file']")) return true;
  const hdrTxt = (table.querySelector("thead")?.textContent || "")
    .toLowerCase();
  if (/tệp đính kèm|tập tin đính kèm|tập tin|tên tệp|tên file|thành phần hồ sơ|file đính kèm/i
    .test(hdrTxt)) {
    return true;
  }
  return false;
}

function processTableRow(row) {
  if (row.dataset.etxProcessed) return;
  if (!isDossierDataRow(row)) return;
  row.dataset.etxProcessed = "true";

  if (isFileOrModalTable(row)) return;

  const dossierId = window.DossierExtractor
    ? window.DossierExtractor.extractDossierCodeFromRow(row, currentWorkflows)
    : "";
  if (dossierId) {
    row.dataset.etxDossierId = dossierId;
  }

  bindRowHoverAndClick(row);

  const rowText = row.innerText;
  checkCutoffTimeInRow(row, rowText, dossierId);
  checkDueTodayInRow(row, rowText, dossierId);
  checkReadyToReturnInRow(row, rowText, dossierId);
}

/** Hồ sơ cán bộ đã thao tác thật (không phải chỉ bôi đen để theo dõi / chỉ mở xem). */
function isWorkedDossier(rec) {
  return Boolean(rec && !rec.followOnly && Number(rec.currentStatus) >= 2);
}

function checkReadyToReturnInRow(row, rowText, dossierId) {
  if (!dossierId || syncedCode9Set.has(dossierId)) return;
  const existing = trackedDossierMap[dossierId];
  // Quét danh sách chỉ CẬP NHẬT hồ sơ cán bộ đã thao tác, không tự nhận hồ sơ mới / hồ sơ đồng nghiệp
  if (!isWorkedDossier(existing) || existing.currentStatus >= 9) return;
  const statusCell = findCellByHeaderOrLabel(
    row,
    /trạng thái|tình trạng|kết quả/i
  );
  const checkText = (statusCell ? statusCell.innerText : rowText) || "";
  const isCode9Text =
    /đã xử lý xong|chờ trả kết quả|chờ trả kq|đã ký duyệt|đã phê duyệt|đã ký số/i
      .test(checkText);
  const isReturnPage = /tra-ket-qua|chotraketqua/i.test(
    window.location.pathname + window.location.search
  );
  const isAlreadyReturned = /đã trả kết quả/i.test(checkText);
  if (isAlreadyReturned && existing.currentStatus < 10) {
    syncedCode9Set.add(dossierId);
    safeSendRuntimeMessage(
      {
        action: "LOG_EVENT",
        data: {
          type: "COMPLETE_SUCCESS",
          statusCode: 10,
          source: "auto_list",
          isOnTime: true,
          dossierId,
          note: "Tự động chốt Mã 10 từ danh sách Đã trả kết quả",
        },
      },
      (res) => {
        if (res && res.scoreResult && window.UIOverlay) {
          window.UIOverlay.showFloatingHud(res.scoreResult);
        }
      }
    );
    return;
  }
  if ((!isCode9Text && !isReturnPage) || isAlreadyReturned) return;

  syncedCode9Set.add(dossierId);
  safeSendRuntimeMessage(
    {
      action: "LOG_EVENT",
      data: {
        type: "COMPLETE_SUCCESS",
        statusCode: 9,
        source: "auto_list",
        isOnTime: true,
        dossierId,
        note: "Tự động quét danh sách chờ trả kết quả",
      },
    },
    (res) => {
      if (res && res.scoreResult && window.UIOverlay) {
        window.UIOverlay.showFloatingHud(res.scoreResult);
      }
      if (res && res.applied && statusCell &&
          !statusCell.querySelector(".etx766-code9-tag")) {
        const tag = document.createElement("span");
        tag.className = "etx766-code9-tag";
        tag.innerText = "✓ Mã 9 (Tự động)";
        tag.style = "background:#dcfce7;color:#166534;border:1px solid #86efac;" +
          "padding:1px 5px;border-radius:4px;font-size:10.5px;font-weight:700;" +
          "margin-left:4px;display:inline-block;";
        statusCell.appendChild(tag);
      }
    }
  );
}

function findCellByHeaderOrLabel(row, pattern) {
  const cells = Array.from(row.cells || []);
  for (let i = 0; i < cells.length - 1; i++) {
    const cell = cells[i];
    const txt = (cell.innerText || "").trim();
    const isLabelCell = cell.tagName === "TH" ||
      cell.classList.contains("title") ||
      (txt.length <= 35 && pattern.test(txt));
    if (isLabelCell && pattern.test(txt)) {
      const valCell = cells[i + 1];
      if (valCell && !pattern.test((valCell.innerText || "").trim())) {
        return valCell;
      }
    }
  }
  const table = row.closest("table");
  if (!table) return null;
  const headerRow = table.querySelector("thead tr");
  if (!headerRow) return null;
  const headers = Array.from(headerRow.querySelectorAll("th, td"));
  const colIdx = headers.findIndex((h) => pattern.test((h.innerText || "").trim()));
  if (colIdx >= 0 && cells[colIdx]) {
    return cells[colIdx];
  }
  return null;
}

function checkDueTodayInRow(row, text, dossierId) {
  if (row.querySelector(".etx766-due-today-tag")) return;
  const dueCell = findCellByHeaderOrLabel(
    row,
    /ngày hẹn trả|hạn trả|hạn giải quyết|hạn xử lý/i
  );
  if (!dueCell) return;

  const now = new Date();
  const dStr = String(now.getDate()).padStart(2, "0");
  const mStr = String(now.getMonth() + 1).padStart(2, "0");
  const yStr = String(now.getFullYear());
  const todayPattern = `${dStr}/${mStr}/${yStr}`;
  const cellText = (dueCell.innerText || "").trim();

  if (cellText.includes(todayPattern)) {
    const tag = document.createElement("span");
    tag.className = "etx766-due-today-tag";
    tag.innerText = "⏳ Hạn trả: HÔM NAY";
    tag.style = "background:#fef3c7;color:#b45309;border:1px solid #fcd34d;" +
      "padding:2px 6px;border-radius:4px;font-size:11px;font-weight:700;" +
      "margin-left:6px;display:inline-block;";
    tag.title = "Hồ sơ đến hạn hôm nay, cần hoàn thành và " +
      "chuyển Mã 9 trước 17h00 để không bị tính quá hạn!";
    dueCell.appendChild(tag);

    if (dossierId && isDossierOwnedByOfficer(dossierId, text)) {
      safeSendRuntimeMessage({
        action: "REGISTER_WARNING_DOSSIER",
        data: {
          id: dossierId,
          reason: "Hẹn trả hôm nay (cần chuyển Mã 9)",
          cutoffAfter15: false,
        },
      });
    }
  }
}

function bindRowHoverAndClick(row) {
  if (row.dataset.etxBound) return;
  row.dataset.etxBound = "true";
  const track = () => {
    if (window.DossierExtractor) {
      window.DossierExtractor.setLastActiveRow(row);
    }
  };
  row.addEventListener("click", track);
}

function checkCutoffTimeInRow(row, text, dossierId) {
  if (row.querySelector(".etx766-cutoff-tag")) return;
  const submitCell = findCellByHeaderOrLabel(
    row,
    /ngày nộp|ngày tiếp nhận|ngày nhận|thời gian nộp/i
  );
  if (!submitCell) return;

  const cellText = (submitCell.innerText || "").trim();
  const timeMatch = cellText.match(/(\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!timeMatch) return;
  const hour = parseInt(timeMatch[1], 10);
  if (hour < 15) return;

  const tag = document.createElement("span");
  tag.className = "etx766-cutoff-tag";
  tag.innerText = "⏰ Nộp sau 15h00 (D0 = Ngày sau)";
  tag.title = "Quy định 766: Hồ sơ nộp sau 15h00 tính hạn ngày kế tiếp";
  submitCell.appendChild(tag);

  if (dossierId && isDossierOwnedByOfficer(dossierId, text)) {
    safeSendRuntimeMessage({
      action: "REGISTER_WARNING_DOSSIER",
      data: {
        id: dossierId,
        reason: "Nộp sau 15h00 (D+1)",
        cutoffAfter15: true,
      },
    });
  }
}

function cleanupRowGuideButtons() {
  const elements = document.querySelectorAll(
    "tbody .etx766-badge-container, tbody .etx766-btn-guide"
  );
  elements.forEach((el) => el.remove());
}

function extractApprovalTimestampFromPage() {
  const txt = document.body ? (document.body.innerText || "") : "";
  const lines = txt.split(/\r?\n/);
  const kw = /phê duyệt|ký số|lãnh đạo|đã xử lý xong|hoàn tất/i;
  for (const line of lines) {
    if (!kw.test(line)) continue;
    const m = line.match(
      /(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2})(?::(\d{2}))?)?/
    );
    if (m) {
      const iso = `${m[3]}-${m[2]}-${m[1]}T${m[4] || "08"}:${m[5] || "00"}:00`;
      const d = new Date(iso);
      if (!Number.isNaN(d.getTime())) return d.toISOString();
    }
  }
  return null;
}

function handleActionSuccess(actionText, dossierId, statusCode, idSource) {
  const lower = actionText.toLowerCase();
  const pageCode = window.DossierContext.getIdentityScope().code;
  const resolvedId = dossierId || pageCode;
  // Thao tác hàng loạt trên danh sách: không đọc hạn/phí từ trang (đó là thông tin của hồ sơ khác)
  const ctx = window.DossierContext && idSource !== "checked"
    ? window.DossierContext.extractDossierContext(currentWorkflows, resolvedId)
    : {};
  const idMeta = {
    idSource: idSource || (resolvedId && resolvedId === pageCode ? "page" : ""),
  };
  const isFeeFree = ctx.hasFee === false ||
    ctx.paymentStatus === "not_applicable";
  const kpiFlags = {
    digitized: (ctx.digitizedCount || 0) > 0,
    hasSignedResult: Boolean(ctx.hasSignedResult),
    savedToRepo: Boolean(ctx.savedToRepo),
    paymentOnline: ctx.paymentStatus === "paid" ||
      ctx.paymentStatus === "qr_pending",
    feeExempt: isFeeFree,
    csdlChecked: Boolean(ctx.csdlChecked),
  };
  let eventType = null;
  if (statusCode === 2 || lower.includes("tiếp nhận")) {
    if (!resolvedId && window.DossierContext) {
      window.DossierContext.savePendingReceive({
        ...ctx,
        hasFee: !isFeeFree,
        actionLabel: actionText,
        kpiFlags,
      });
    }
    eventType = {
      type: "RECEIVE_SUCCESS",
      statusCode: 2,
      source: "auto_click",
      isDigitized: (ctx.digitizedCount || 0) > 0 || true,
      // isOnline lấy từ ctx (đọc nhãn "Hình thức nộp"); không đọc được thì để trống = giữ cách tính cũ
      hasFee: !isFeeFree,
      dossierId: resolvedId || null,
      actionLabel: actionText,
      kpiFlags,
      ...ctx,
      paymentStatus: isFeeFree ? "not_applicable" : ctx.paymentStatus,
    };
  } else if (statusCode === 4 || statusCode === 5) {
    eventType = {
      type: statusCode === 5 ? "SUPPLEMENT_REQUEST" : "PROCESSING_TRANSFER",
      statusCode,
      source: "auto_click",
      hasFee: !isFeeFree,
      dossierId: resolvedId || null,
      actionLabel: actionText,
      kpiFlags,
      ...ctx,
      paymentStatus: isFeeFree ? "not_applicable" : ctx.paymentStatus,
    };
  } else if (statusCode === 6 || lower.includes("thanh toán") ||
      lower.includes("xuất hóa đơn") || lower.includes("xuất biên lai")) {
    const isInvoicePaid = lower.includes("xuất hóa đơn") ||
      lower.includes("xuất biên lai") || ctx.paymentStatus === "paid";
    // Đang chọn thu tiền mặt / tại quầy: đã thu nhưng KHÔNG phải thanh toán trực tuyến
    const isOfflinePay = ctx.paymentChannel === "offline" && !lower.includes("qr");
    eventType = {
      type: "PAYMENT_SUCCESS",
      statusCode: 6,
      source: "auto_click",
      hasFee: true,
      dossierId: resolvedId || null,
      actionLabel: actionText,
      kpiFlags: { ...kpiFlags, paymentOnline: !isOfflinePay, feeExempt: false },
      ...ctx,
      paymentStatus: isOfflinePay ? "paid_offline" : (isInvoicePaid ? "paid" : "qr_pending"),
    };
  } else if (statusCode === 9 || statusCode === 10 ||
      lower.includes("trả kết quả") || lower.includes("kết thúc")) {
    const resolved = statusCode === 9 ? 9 : 10;
    eventType = {
      type: "COMPLETE_SUCCESS",
      statusCode: resolved,
      source: "auto_click",
      isOnTime: true,
      hasFee: !isFeeFree,
      dossierId: resolvedId || null,
      actionLabel: actionText,
      kpiFlags,
      ...ctx,
      paymentStatus: isFeeFree ? "not_applicable" : ctx.paymentStatus,
      inferredApprovalTime: resolved === 10
        ? extractApprovalTimestampFromPage()
        : null,
    };
  }
  dispatchLoggedEvent(eventType ? { ...eventType, ...idMeta } : null);
}

function dispatchLoggedEvent(eventType) {
  if (!eventType) return;
  safeSendRuntimeMessage(
    { action: "LOG_EVENT", data: eventType },
    (res) => {
      if (res && res.scoreResult && window.UIOverlay) {
        window.UIOverlay.showFloatingHud(res.scoreResult);
      }
      if (res && res.inferredCode9 && window.UIOverlay) {
        window.UIOverlay.showNotificationToast(
          "🛡️ Trợ lý 766: Đã tự bù mốc Mã 9 (Lãnh đạo duyệt) ➔ Chốt Mã 10"
        );
      }
    }
  );
}

function getDefaultGuideWorkflow(code) {
  return {
    procedureCode: code || "BKHCN_ONLINE",
    procedureName: "Quy trình Tiếp nhận hồ sơ trực tuyến (Chuẩn Bộ KH&CN)",
    department: "Bộ phận Một cửa",
    targetDays: 13,
    guideUrl: "https://motcua.mst.gov.vn",
    requiredDocuments: [
      "1. Đơn đăng ký (Mẫu số 12 NĐ 13/2022/NĐ-CP)",
      "2. Bản sao GCN ĐKKD / Quyết định thành lập",
      "3. Chứng từ nộp phí, lệ phí",
    ],
    steps: [
      { order: 1, actionName: "Menu [Hồ sơ chờ tiếp nhận]", statusCode: 1 },
      { order: 2, actionName: "Nút ba chấm -> [Tiếp nhận]", statusCode: 2 },
      { order: 3, actionName: "Bấm [Tra cứu thông tin]", statusCode: 2 },
      { order: 4, actionName: "Tab [Thành phần] -> Tải file", statusCode: 2 },
      { order: 5, actionName: "Tab [Lệ phí] -> Thu phí online", statusCode: 6 },
      { order: 6, actionName: "Nhấn nút [Lưu] & [Đồng ý]", statusCode: 2 },
      { order: 7, actionName: "Nhấn nút [Tiếp nhận]", statusCode: 2 },
      { order: 8, actionName: "Nhấn [In phiếu] -> Ký số phiếu", statusCode: 2 },
    ],
  };
}

function openProcedureGuide(code) {
  let workflow = (code && currentWorkflows[code])
    ? currentWorkflows[code] : null;
  if (!workflow) {
    const keys = Object.keys(currentWorkflows);
    if (keys.length > 0) workflow = currentWorkflows[keys[0]];
  }
  if (!workflow) {
    workflow = getDefaultGuideWorkflow(code);
  }
  if (window.UIOverlay) {
    window.UIOverlay.showTrainingGuideModal(workflow);
  }
}
window.openProcedureGuide = openProcedureGuide;

const GENERIC_NON_STATUS_TEXT = new RegExp(
  "^(thao tác|chọn|select|\\.\\.\\.|hủy|hủy bỏ|đóng|quay lại|tìm kiếm|" +
  "lọc|xóa|xem|tải về|tải xuống|chọn tệp|chọn file|đính kèm|tải lên|" +
  "lưu|lưu nháp|đồng ý|xác nhận|ok|có|không|tiếp|trước|sau|in)$",
  "i"
);
const GENERIC_CONTAINER_SELECTOR =
  /RadGrid|table|tbody|ant-table|el-table|grid/i;

function isSpecificSelector(selector) {
  if (!selector || GENERIC_CONTAINER_SELECTOR.test(selector)) return false;
  if (selector.includes(":has-text") || selector.includes(":contains")) {
    return false;
  }
  return /#[a-zA-Z0-9_-]+|\[(name|id|data-[a-z0-9-]+|aria-label)=/i
    .test(selector);
}

function isStepTextMatch(stepText, lower) {
  if (!stepText || stepText.length < 4 || stepText.length > 45) return false;
  if (GENERIC_NON_STATUS_TEXT.test(stepText)) return false;
  return lower.includes(stepText);
}

function matchWorkflowStep(step, lower, targetEl) {
  const stText = (step.targetText || "").toLowerCase().trim();
  const stName = (step.actionName || "").toLowerCase().trim();
  if (isStepTextMatch(stText, lower) || isStepTextMatch(stName, lower)) {
    return step.statusCode;
  }
  if (!targetEl || !isSpecificSelector(step.selector)) return null;
  try {
    if (!targetEl.matches(step.selector)) return null;
    if (stText && stText.length >= 4 &&
        !lower.includes(stText) && !stText.includes(lower)) {
      return null;
    }
    return step.statusCode;
  } catch (e) {
    return null;
  }
}

function matchActionToStatusCode(text, targetEl) {
  const lower = (text || "").toLowerCase().trim();
  // Tên bước đã học được so khớp theo chuỗi con. "Tra cứu thông tin thuế"
  // cũng chứa "Tra cứu thông tin", nhưng cả hai đều không chuyển trạng thái.
  if (/^tra\s+c(?:ứ|u)u(?:\s|$)/.test(lower)) return null;
  if (!lower || lower.length > 60 || GENERIC_NON_STATUS_TEXT.test(lower)) {
    return null;
  }
  for (const wf of Object.values(currentWorkflows)) {
    if (!wf || !wf.steps) continue;
    for (const step of wf.steps) {
      const matched = matchWorkflowStep(step, lower, targetEl);
      if (matched) return matched;
    }
  }
  const dict = window.ACTION_MAP_TO_STATUS || {};
  for (const [key, code] of Object.entries(dict)) {
    if (lower.includes(key.toLowerCase())) return code;
  }
  return null;
}

function isIgnoredFormControl(rawTarget) {
  if (!rawTarget || rawTarget.nodeType !== 1) return true;
  if (rawTarget.isContentEditable) return true;
  const tag = rawTarget.tagName;
  if (tag === "TEXTAREA" || tag === "SELECT" || tag === "OPTION") return true;
  if (tag === "INPUT") {
    const t = (rawTarget.type || "text").toLowerCase();
    if (t !== "button" && t !== "submit" && t !== "image") return true;
  }
  const lbl = rawTarget.closest ? rawTarget.closest("label") : null;
  if (lbl) {
    const nested = lbl.querySelector(
      "input:not([type='button']):not([type='submit']), select, textarea"
    );
    if (nested) return true;
    const forId = lbl.getAttribute("for");
    const linked = forId ? document.getElementById(forId) : null;
    if (linked && linked.tagName === "INPUT") {
      const lt = (linked.type || "text").toLowerCase();
      if (lt !== "button" && lt !== "submit") return true;
    }
  }
  return false;
}

function findClickedActionElement(raw) {
  return raw.closest(
    "button, a, [role='button'], [role='menuitem'], [role='tab'], " +
    ".ant-btn, .ant-dropdown-menu-item, .ant-tabs-tab, " +
    "input[type='button'], input[type='submit'], .btn"
  ) || raw;
}

function extractCheckedTableDossierCodes() {
  if (!window.DossierExtractor) return [];
  const boxes = document.querySelectorAll(
    "table tbody input[type='checkbox']:checked, " +
    ".ant-table-row input[type='checkbox']:checked"
  );
  const ids = new Set();
  boxes.forEach((box) => {
    const row = box.closest("tr, .ant-table-row, .el-table__row");
    if (!row || isFileOrModalTable(row)) return;
    const code = window.DossierExtractor.extractDossierCodeFromRow(
      row,
      currentWorkflows
    );
    if (code) ids.add(code);
  });
  return Array.from(ids);
}

/**
 * Xác định mã hồ sơ của một thao tác và mức tin cậy.
 * Thứ tự: dòng chứa nút bấm -> ô mã hồ sơ trong hộp thoại -> mã của trang chi tiết đang mở
 * -> (không tin cậy) dòng vừa rê chuột / chữ trong hộp thoại.
 * Nếu có mã trang chi tiết mà nguồn khác đoán ra mã KHÁC thì dùng mã trang (chống gán nhầm hồ sơ).
 */
function resolveActionDossier(target) {
  const ex = window.DossierExtractor;
  const found = ex && ex.extractDossierCodeWithSource
    ? ex.extractDossierCodeWithSource(target, currentWorkflows)
    : { code: "", source: "" };
  const pageCode = window.DossierContext.getIdentityScope().code;
  const reliable = ex && ex.isReliableDossierSource
    ? ex.isReliableDossierSource(found.source)
    : false;
  if (found.code && reliable) return found;
  if (pageCode && isDossierDetailScreen()) return { code: pageCode, source: "page" };
  return found;
}

function handleInterceptedAction(event, target, text, code) {
  const allowed = window.PreflightValidator.interceptActionClick(
    event, text, code, target
  );
  if (allowed) {
    const resolved = resolveActionDossier(target);
    // Thao tác hàng loạt trên danh sách (tích nhiều dòng rồi bấm 1 nút): áp dụng cho MỌI mã chuyển
    // trạng thái (trước đây chỉ Mã 4/10 -> "Xuất hóa đơn" hàng loạt làm các hồ sơ kẹt ở Mã 4).
    const checkedIds = resolved.source === "row" ? [] : extractCheckedTableDossierCodes();
    setTimeout(() => {
      try {
        if (checkedIds.length >= 2 || (!resolved.code && checkedIds.length === 1)) {
          checkedIds.forEach((cid) => handleActionSuccess(text, cid, code, "checked"));
          window.UIOverlay.showNotificationToast(
            `🛡️ Trợ lý 766: Đã ghi nhận Mã ${code} cho ${checkedIds.length} hồ sơ đã tích!`
          );
          return;
        }
        handleActionSuccess(text, resolved.code, code, resolved.source);
        const hsLabel = resolved.code ? ` [Mã HS: ${resolved.code}]` : "";
        window.UIOverlay.showNotificationToast(
          `🛡️ Trợ lý 766: Nhận diện "${text.slice(0, 18)}"${hsLabel} ➔ Mã ${code}`
        );
      } catch (e) {
        // Không bao giờ để lỗi của extension ảnh hưởng trang
      }
    }, 0);
  }
}

function setupGlobalActionInterception() {
  if (window.__ETX766_ACTION_INTERCEPT_BOUND__) return;
  window.__ETX766_ACTION_INTERCEPT_BOUND__ = true;
  document.addEventListener("click", (event) => {
    if (!isServicePageActive) return;
    // Chỉ xử lý click thật của người dùng; click do trang tự phát (script) bỏ qua.
    // Ngoại lệ: click extension bấm hộ sau khi cán bộ chọn "Vẫn tiếp tục" (vẫn phải ghi nhận).
    const isBypassReplay = window.PreflightValidator &&
      typeof window.PreflightValidator.isBypassing === "function" &&
      window.PreflightValidator.isBypassing();
    if (!event.isTrusted && !isBypassReplay) return;
    if (window.WorkflowRecorder && window.WorkflowRecorder.isRecording()) {
      return;
    }
    const path = event.composedPath ? event.composedPath() : [];
    if (path.some((n) => n.id === "etx766-shadow-host")) return;

    const rawTarget = (path && path[0]) || event.target;
    if (isIgnoredFormControl(rawTarget)) {
      return;
    }
    // Cả quy trình đã học cũng có thể gán nhầm nút tra cứu thành Tiếp nhận (Mã 2).
    if (event.isTrusted && window.IdentityLookup.begin(rawTarget)) return;
    const target = findClickedActionElement(rawTarget);
    const text = (target.innerText || target.textContent ||
      target.getAttribute("title") || target.getAttribute("aria-label") || "")
      .trim();
    if (!text || text.length < 2) return;

    if (window.PreflightValidator &&
        window.PreflightValidator.recordPositiveActionClick) {
      window.PreflightValidator.recordPositiveActionClick(text);
      scheduleKpiRefresh();
    }

    const code = matchActionToStatusCode(text, target);
    if (code) {
      handleInterceptedAction(event, target, text, code);
    }
  }, true);
}

function scanAllTableRows() {
  cleanupRowGuideButtons();
  const rows = document.querySelectorAll(
    "table tbody tr, .ant-table-row, .el-table__row"
  );
  rows.forEach((row) => processTableRow(row));
}

function rescanTableRows() {
  const rows = document.querySelectorAll(
    "table tbody tr, .ant-table-row, .el-table__row"
  );
  rows.forEach((row) => {
    delete row.dataset.etxProcessed;
    processTableRow(row);
  });
}

let tableScanTimer = null;

/** Chỉ thay đổi do chính extension (nhãn etx766-*, khung Shadow DOM) -> bỏ qua, tránh vòng quét vô tận. */
function isOwnMutation(m) {
  const nodes = [...m.addedNodes, ...m.removedNodes];
  if (m.type === "characterData") {
    return !DOSSIER_REGEX.test(m.target.data) && !DOSSIER_REGEX.test(m.oldValue || "");
  }
  if (nodes.length === 0) return true;
  return nodes.every((n) => n.nodeType === 1 && (
    n.id === "etx766-shadow-host" ||
    (typeof n.className === "string" && n.className.indexOf("etx766-") === 0)
  ));
}

function observePageTables() {
  if (tableObserver) return;
  tableObserver = new MutationObserver((mutations) => {
    if (!isServicePageActive) return;
    if (mutations.every(isOwnMutation)) return;
    // Gom các thay đổi liên tiếp, quét 1 lần lúc trang rảnh (không chặn thao tác/gõ phím)
    if (tableScanTimer) clearTimeout(tableScanTimer);
    tableScanTimer = setTimeout(() => {
      tableScanTimer = null;
      const run = () => {
        scanAllTableRows();
        scheduleKpiRefresh();
      };
      if (typeof window.requestIdleCallback === "function") {
        window.requestIdleCallback(run, { timeout: 1500 });
      } else {
        run();
      }
    }, 300);
  });
  tableObserver.observe(document.body, {
    childList: true, subtree: true, characterData: true, characterDataOldValue: true,
  });
}

function setupSelectionLearningListener() {
  if (!window.DossierExtractor) return;
  window.DossierExtractor.setupGlobalSelectionLearning((detected) => {
    // Chỉ trên trang Một cửa đang giám sát: không hiện thông báo khi bôi đen chữ ở web khác
    if (!isServicePageActive) return;
    if (!detected || !detected.code) return;
    const rec = trackedDossierMap[detected.code];
    if (rec) {
      const rowText = detected.row ? (detected.row.innerText || "") : "";
      const leaderDone =
        /đã xử lý xong|chờ trả kết quả|chờ trả kq|đã ký duyệt|đã phê duyệt|đã ký số/i
          .test(rowText);
      if (rec.currentStatus < 9 && leaderDone) {
        checkReadyToReturnInRow(detected.row, rowText, detected.code);
      }
      const payLbl = rec.paymentStatus === "not_applicable"
        ? "Miễn phí"
        : (rec.paymentStatus === "paid" ? "Đã TT" : "Chưa TT");
      if (window.UIOverlay) {
        window.UIOverlay.showNotificationToast(
          `📋 Hồ sơ ${detected.code}: đang ở Mã ${rec.currentStatus}` +
          ` · Số hóa: ${rec.digitizedCount || 0} file · Phí: ${payLbl}` +
          (leaderDone && rec.currentStatus < 9
            ? " · ✓ Đã duyệt, tự cập nhật Mã 9!"
            : "")
        );
      }
      return;
    }
    claimOpenedDossierOnDetailPage(detected.code);
    trackedDossierMap[detected.code] = {
      dossierId: detected.code,
      currentStatus: 1,
      followOnly: true,
      digitizedCount: 0,
      paymentStatus: "unpaid",
    };
    scheduleKpiRefresh();
    if (window.UIOverlay) {
      window.UIOverlay.showNotificationToast(
        `✅ Đã thêm ${detected.code} vào danh sách theo dõi. ` +
        "Trạng thái sẽ cập nhật khi bạn bấm Tiếp nhận / Chuyển xử lý."
      );
    }
  });
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.action === "START_RECORDING") {
    window.WorkflowRecorder.startRecording(msg.code, msg.name, msg);
    sendResponse({ success: true });
  } else if (msg.action === "STOP_RECORDING") {
    const res = window.WorkflowRecorder.stopRecording();
    sendResponse({ success: true, result: res });
  } else if (msg.action === "SYNC_RECORDED_STEPS") {
    if (window.WorkflowRecorder && window.WorkflowRecorder.setRecordedSteps) {
      window.WorkflowRecorder.setRecordedSteps(msg.steps);
    }
    sendResponse({ success: true });
  }
});

initializeData();
