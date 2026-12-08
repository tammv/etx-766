// Dossier Timeline, SLA Alerts & Offline Event Queue UI (Tab Dashboard)

function formatShortTime(isoStr) {
  if (!isoStr) return "--";
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return "--";
  return d.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
}

function renderSlaAlertsBox(alerts) {
  const box = document.getElementById("sla-alerts-list");
  if (!box) return;
  if (!alerts || alerts.length === 0) {
    box.innerHTML =
      `<div style="font-size:11px;color:#16a34a;padding:2px 0;">` +
      `✅ Không có hồ sơ vi phạm cảnh báo SLA (R6 / R4a / R4b).</div>`;
    return;
  }
  box.innerHTML = alerts.map((a) => {
    const bg = a.severity === "danger" ? "#fee2e2" : "#fef3c7";
    const fg = a.severity === "danger" ? "#991b1b" : "#92400e";
    return `
      <div style="background:${bg};color:${fg};padding:5px 7px;` +
        `border-radius:4px;font-size:11px;margin-bottom:4px;font-weight:600;">
        🚨 [${a.rule}] <strong>${a.dossierCode}</strong>: ${a.message}
      </div>`;
  }).join("");
}

function buildTimelineHtml(timeline) {
  if (!Array.isArray(timeline) || timeline.length === 0) {
    return `<div style="font-size:10.5px;color:#64748b;">Chưa có lịch sử.</div>`;
  }
  return timeline.map((step) => {
    const t = formatShortTime(step.timestamp);
    const who = step.assignee
      ? ` → <em>${step.assignee}</em>`
      : "";
    return `
      <div style="font-size:10.5px;color:#334155;padding:2px 0;` +
        `border-left:2px solid #93c5fd;padding-left:6px;margin-bottom:2px;">
        <strong>${t}</strong> · Mã ${step.fromStatus}→<strong>${step.toStatus}</strong>
        (${step.actionLabel || ""})${who}
        <span style="color:#64748b;">[${step.source}]</span>
      </div>`;
  }).join("");
}

function renderDossierTimelineCards(dossierStates) {
  const box = document.getElementById("dossier-timeline-list");
  if (!box) return;
  const items = Object.values(dossierStates || {});
  if (items.length === 0) {
    box.innerHTML =
      `<div style="font-size:11px;color:#64748b;padding:4px 0;">` +
      `Chưa có hồ sơ nào được ghi nhận mã.</div>`;
    return;
  }
  items.sort((a, b) =>
    String(b.updatedAt || "").localeCompare(String(a.updatedAt || ""))
  );
  box.innerHTML = items.slice(0, 8).map((d) => {
    const payLabel = d.paymentStatus === "paid"
      ? "💳 Đã TT QR"
      : (d.paymentStatus === "qr_pending" ? "⏳ Chờ quét QR" : "⚪ Chưa TT");
    const dueLabel = d.hoursToDue !== null && d.hoursToDue !== undefined
      ? (d.hoursToDue <= 0
          ? `⚠️ Quá hạn ${Math.abs(d.hoursToDue)}h`
          : `⏳ Còn ${d.hoursToDue}h`)
      : "";
    const holder = d.currentAssignee || "Cán bộ Một cửa";
    return `
      <details style="background:#ffffff;border:1px solid #cbd5e1;` +
        `border-radius:5px;padding:5px 7px;margin-bottom:5px;">
        <summary style="cursor:pointer;font-size:11px;color:#0f172a;">
          <strong style="color:#0369a1;">${d.dossierId}</strong>
          · <span style="font-weight:700;">Mã ${d.currentStatus}</span>
          ${d.locked ? "🔒" : ""}
          · Giữ ${d.heldHours || 0}h
        </summary>
        <div style="font-size:10.5px;color:#475569;margin:4px 0;">
          Đang giữ: <strong>${holder}</strong> | ${payLabel}
          ${dueLabel ? ` | <strong>${dueLabel}</strong>` : ""}
        </div>
        <div style="margin-top:4px;">${buildTimelineHtml(d.timeline)}</div>
      </details>`;
  }).join("");
}

function refreshDossierTimelinePanel() {
  chrome.runtime.sendMessage({ action: "GET_DOSSIER_STATES" }, (res) => {
    if (!res || !res.success) return;
    renderSlaAlertsBox(res.slaAlerts || []);
    renderDossierTimelineCards(res.dossierStates || {});
    const badge = document.getElementById("lbl-event-queue-count");
    if (badge) {
      badge.innerText = `Hàng đợi: ${res.queueCount || 0} sự kiện`;
    }
  });
}

function setupEventQueueSync() {
  const btn = document.getElementById("btn-sync-event-queue");
  const urlInput = document.getElementById("backend-sync-url");
  const msgEl = document.getElementById("sync-queue-msg");
  if (!btn) return;
  chrome.storage.local.get("ETX_766_CONFIG", (store) => {
    const url = store.ETX_766_CONFIG && store.ETX_766_CONFIG.backendSyncUrl;
    if (url && urlInput) urlInput.value = url;
  });
  btn.onclick = () => {
    const syncUrl = urlInput ? urlInput.value.trim() : "";
    chrome.runtime.sendMessage(
      { action: "FLUSH_EVENT_QUEUE", syncUrl },
      (res) => {
        if (!msgEl) return;
        if (res && res.skipped) {
          msgEl.innerHTML =
            `<span style="color:#92400e;font-size:10.5px;">` +
            `ℹ️ Chưa nhập URL Backend. Đang giữ ${res.remaining} sự kiện offline.</span>`;
        } else if (res && res.success) {
          msgEl.innerHTML =
            `<span style="color:#166534;font-size:10.5px;">` +
            `✅ Đã đồng bộ ${res.flushed} sự kiện lên Backend!</span>`;
        } else {
          msgEl.innerHTML =
            `<span style="color:#b91c1c;font-size:10.5px;">` +
            `⚠️ Lỗi đồng bộ (${(res && res.error) || "offline"}), giữ lại ${res ? res.remaining : 0} sự kiện để thử lại.</span>`;
        }
        refreshDossierTimelinePanel();
      }
    );
  };
}

function initDossierTimeline() {
  refreshDossierTimelinePanel();
  setupEventQueueSync();
}

if (typeof window !== "undefined") {
  window.DossierTimeline = {
    initDossierTimeline,
    refreshDossierTimelinePanel,
  };
}
