// Dossier Timeline, SLA Alerts & Offline Event Queue UI (Tab Dashboard)

function formatShortTime(isoStr) {
  if (!isoStr) return "--";
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return "--";
  return d.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
}

const FRIENDLY_SOURCE = {
  auto_click: "Tự ghi nhận",
  auto_list: "Tự quét danh sách",
  auto_inferred: "Tự cập nhật",
  manual_officer: "Cán bộ tự nhập",
};

function renderSlaAlertsBox(alerts) {
  const box = document.getElementById("sla-alerts-list");
  if (!box) return;
  if (!alerts || alerts.length === 0) {
    box.innerHTML =
      `<div style="font-size:11px;color:#16a34a;padding:2px 0;">` +
      `✅ Tất cả hồ sơ đều đang đúng tiến độ.</div>`;
    return;
  }
  box.innerHTML = alerts.map((a) => {
    const bg = a.severity === "danger" ? "#fee2e2" : "#fef3c7";
    const fg = a.severity === "danger" ? "#991b1b" : "#92400e";
    return `
      <div style="background:${bg};color:${fg};padding:5px 7px;` +
        `border-radius:4px;font-size:11px;margin-bottom:4px;font-weight:600;">
        ⏰ <strong>${a.dossierCode}</strong>: ${a.message}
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
    const srcLabel = FRIENDLY_SOURCE[step.source] || "Tự ghi nhận";
    return `
      <div style="font-size:10.5px;color:#334155;padding:2px 0;` +
        `border-left:2px solid #93c5fd;padding-left:6px;margin-bottom:2px;">
        <strong>${t}</strong> · Mã ${step.fromStatus}→<strong>${step.toStatus}</strong>
        (${step.actionLabel || ""})${who}
        <span style="color:#64748b;">· ${srcLabel}</span>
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
    const payLabel = d.paymentStatus === "not_applicable"
      ? "🆓 Không thu phí"
      : (d.paymentStatus === "paid"
        ? "💳 Đã TT QR"
        : (d.paymentStatus === "qr_pending"
          ? "⏳ Chờ quét QR"
          : "⚪ Chưa TT"));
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
      const cnt = res.queueCount || 0;
      badge.innerText = cnt === 0 ? "Đã gửi đủ ✓" : `Chờ gửi: ${cnt} bước`;
      badge.style.background = cnt === 0 ? "#dcfce7" : "#fef3c7";
      badge.style.color = cnt === 0 ? "#166534" : "#92400e";
    }
  });
}

const ENV_PRESETS = {
  dev: {
    eventsUrl: "http://localhost:3000/api/ext766/events",
    webUrl: "http://localhost:3001/theo-doi-766",
  },
  test: {
    eventsUrl: "https://hccd.mitc.vn/svc/ms/canbo/api/ext766/events",
    webUrl: "https://hccd.mitc.vn/canbo/theo-doi-766",
  },
  test_danang: {
    eventsUrl: "https://hccd.danang.local/svc/ms/canbo/api/ext766/events",
    webUrl: "https://hccd.danang.local/canbo/theo-doi-766",
  },
  prod: {
    eventsUrl: "https://hccd.danang.gov.vn/svc/ms/canbo/api/ext766/events",
    webUrl: "https://hccd.danang.gov.vn/canbo/theo-doi-766",
  },
};

function detectEnvKey(eventsUrl) {
  const clean = String(eventsUrl || "").trim();
  for (const [k, cfg] of Object.entries(ENV_PRESETS)) {
    if (cfg.eventsUrl === clean) return k;
  }
  return "custom";
}

function updateDashboardLinkFromUrl(eventsUrl, explicitWebUrl) {
  const link = document.getElementById("link-leader-dashboard");
  if (!link) return;
  if (explicitWebUrl) {
    link.href = explicitWebUrl;
    return;
  }
  const key = detectEnvKey(eventsUrl);
  if (ENV_PRESETS[key]) {
    link.href = ENV_PRESETS[key].webUrl;
  }
}

function setupEventQueueSync() {
  const btn = document.getElementById("btn-sync-event-queue");
  const urlInput = document.getElementById("backend-sync-url");
  const envSelect = document.getElementById("backend-env-select");
  const msgEl = document.getElementById("sync-queue-msg");
  if (!btn) return;
  chrome.storage.local.get("ETX_766_CONFIG", (store) => {
    const saved = store.ETX_766_CONFIG && store.ETX_766_CONFIG.backendSyncUrl;
    const isOldMock = saved && saved.includes("localhost:8766");
    if (saved && !isOldMock && urlInput) {
      urlInput.value = saved;
      if (envSelect) envSelect.value = detectEnvKey(saved);
      updateDashboardLinkFromUrl(saved);
    }
  });
  if (envSelect && urlInput) {
    envSelect.onchange = () => {
      const preset = ENV_PRESETS[envSelect.value];
      if (!preset) return;
      urlInput.value = preset.eventsUrl;
      updateDashboardLinkFromUrl(preset.eventsUrl, preset.webUrl);
      chrome.storage.local.set({
        ETX_766_CONFIG: { backendSyncUrl: preset.eventsUrl },
      });
    };
  }
  btn.onclick = () => {
    const syncUrl = urlInput ? urlInput.value.trim() : "";
    chrome.runtime.sendMessage(
      { action: "FLUSH_EVENT_QUEUE", syncUrl },
      (res) => {
        if (!msgEl) return;
        if (res && res.skipped && !res.pulled) {
          msgEl.innerHTML =
            `<span style="color:#92400e;font-size:10.5px;">` +
            `ℹ️ Chưa kết nối máy chủ phường. Đang giữ tạm ${res.remaining} bước trên máy.</span>`;
        } else if (res && res.success) {
          msgEl.innerHTML =
            `<span style="color:#166534;font-size:10.5px;">` +
            `✅ Đã đồng bộ 2 chiều (gửi ${res.flushed || 0} bước · tải ${res.pulledCount || 0} hồ sơ)!</span>`;
        } else {
          msgEl.innerHTML =
            `<span style="color:#b91c1c;font-size:10.5px;">` +
            `⚠️ Chưa đồng bộ được (mất mạng hoặc chưa kết nối), sẽ tự thử lại sau.</span>`;
        }
        refreshDossierTimelinePanel();
        if (window.reloadDashboardStats) window.reloadDashboardStats();
      }
    );
  };
}

function setupDeviceActivation() {
  const statusEl = document.getElementById("device-auth-status");
  const codeInput = document.getElementById("activation-code-input");
  const urlInput = document.getElementById("backend-sync-url");
  const btn = document.getElementById("btn-activate-device");
  if (!btn || !statusEl) return;
  const renderAuth = (auth) => {
    if (!auth || !auth.officer) return;
    if (auth.revoked) {
      statusEl.style.color = "#b91c1c";
      statusEl.innerText =
        `🔴 Máy của ${auth.officer.name} đã tạm ngưng kết nối — vui lòng xin mã mới!`;
      return;
    }
    statusEl.style.color = "#166534";
    statusEl.innerText =
      `🟢 Đã kết nối: ${auth.officer.name} (${auth.unitName || ""})`;
    if (auth.webDashboardUrl) {
      updateDashboardLinkFromUrl("", auth.webDashboardUrl);
    }
    const nameEl = document.getElementById("report-officer-name");
    const wardEl = document.getElementById("report-officer-ward");
    if (nameEl) nameEl.value = auth.officer.name || "";
    if (wardEl) wardEl.value = auth.unitName || "";
  };
  chrome.runtime.sendMessage({ action: "GET_DEVICE_AUTH" }, (res) => {
    if (res && res.auth) renderAuth(res.auth);
  });
  btn.onclick = () => {
    const code = codeInput ? codeInput.value.trim() : "";
    if (!code) return;
    const rawUrl = urlInput ? urlInput.value.trim() : "";
    const baseUrl = rawUrl
      ? rawUrl.replace(/\/(ext\/)?events\/?$/i, "")
      : "http://localhost:3000/api/ext766";
    chrome.runtime.sendMessage(
      { action: "ACTIVATE_DEVICE", data: { baseUrl, code } },
      (res) => {
        if (res && res.success) {
          renderAuth(res.auth);
          if (codeInput) codeInput.value = "";
          refreshDossierTimelinePanel();
          if (window.reloadDashboardStats) window.reloadDashboardStats();
        } else {
          statusEl.style.color = "#b91c1c";
          statusEl.innerText =
            `⚠️ Mã kết nối không đúng hoặc đã hết hạn. Vui lòng kiểm tra lại!`;
        }
      }
    );
  };
}

function initDossierTimeline() {
  refreshDossierTimelinePanel();
  setupEventQueueSync();
  setupDeviceActivation();
  chrome.runtime.sendMessage({ action: "SYNC_FROM_BACKEND" }, (res) => {
    if (res && res.pulled) {
      refreshDossierTimelinePanel();
      if (window.reloadDashboardStats) window.reloadDashboardStats();
    }
  });
}

if (typeof window !== "undefined") {
  window.DossierTimeline = {
    initDossierTimeline,
    refreshDossierTimelinePanel,
  };
}
