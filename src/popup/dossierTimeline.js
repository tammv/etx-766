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
    const syncBadge = d.syncStatus === "suspected_unsynced"
      ? `<span style="background:#fee2e2;color:#b91c1c;padding:1px 5px;border-radius:4px;font-size:9.5px;font-weight:700;margin-left:4px;">⚠️ Treo đồng bộ</span>`
      : "";
    const flagBtn = d.syncStatus === "suspected_unsynced"
      ? ""
      : `<button type="button" class="btn-flag-sync-suspect" data-dossier-id="${d.dossierId}" style="margin-top:4px;background:#fff7ed;color:#c2410c;border:1px solid #fdba74;border-radius:4px;padding:2px 6px;font-size:10px;font-weight:600;cursor:pointer;">⚠️ Báo đã xong nhưng treo đồng bộ DVCQG</button>`;
    return `
      <details style="background:#ffffff;border:1px solid #cbd5e1;` +
        `border-radius:5px;padding:5px 7px;margin-bottom:5px;">
        <summary style="cursor:pointer;font-size:11px;color:#0f172a;">
          <strong style="color:#0369a1;">${d.dossierId}</strong>
          · <span style="font-weight:700;">Mã ${d.currentStatus}</span>
          ${d.locked ? "🔒" : ""}
          · Giữ ${d.heldHours || 0}h${syncBadge}
        </summary>
        <div style="font-size:10.5px;color:#475569;margin:4px 0;">
          Đang giữ: <strong>${holder}</strong> | ${payLabel}
          ${dueLabel ? ` | <strong>${dueLabel}</strong>` : ""}
        </div>
        ${flagBtn}
        <div style="margin-top:4px;">${buildTimelineHtml(d.timeline)}</div>
      </details>`;
  }).join("");
  box.querySelectorAll(".btn-flag-sync-suspect").forEach((btn) => {
    btn.onclick = () => {
      const id = btn.getAttribute("data-dossier-id");
      const reason = prompt(
        `Ghi chú lỗi treo đồng bộ cho hồ sơ ${id}:`,
        "Đã xử lý/đính kèm KQĐT trên phần mềm nhưng DVCQG chưa đồng bộ"
      );
      if (reason === null) return;
      chrome.runtime.sendMessage(
        { action: "FLAG_SYNC_SUSPECT", data: { dossierId: id, reason } },
        () => refreshDossierTimelinePanel()
      );
    };
  });
}

function updateDossierSummaryCounters(dossierStates, slaAlerts) {
  // Chỉ đếm hồ sơ đã có thao tác thật (bỏ hồ sơ chỉ bôi đen / mở xem để theo dõi)
  const items = Object.values(dossierStates || {}).filter((d) =>
    d && !d.followOnly && Number(d.currentStatus) >= 2
  );
  const urgentIds = new Set(
    (slaAlerts || []).map((a) => a.dossierCode).filter(Boolean)
  );
  const cutoff24h = Date.now() - 24 * 60 * 60 * 1000;
  let recentCount = 0;
  items.forEach((d) => {
    if (
      Number(d.currentStatus) < 9 &&
      d.hoursToDue !== null &&
      d.hoursToDue !== undefined &&
      d.hoursToDue <= 0
    ) {
      urgentIds.add(d.dossierId);
    }
    const ts = new Date(d.updatedAt || d.statusEnteredAt || 0).getTime();
    if (ts >= cutoff24h) recentCount += 1;
  });
  const urgentEl = document.getElementById("lbl-urgent-count");
  const recentEl = document.getElementById("lbl-recent-count");
  const totalEl = document.getElementById("lbl-total-tracked");
  if (urgentEl) urgentEl.innerText = String(urgentIds.size);
  if (recentEl) recentEl.innerText = String(recentCount);
  if (totalEl) totalEl.innerText = `Đang theo dõi: ${items.length} HS`;
}

function refreshDossierTimelinePanel() {
  chrome.runtime.sendMessage({ action: "GET_DOSSIER_STATES" }, (res) => {
    if (!res || !res.success) return;
    renderSlaAlertsBox(res.slaAlerts || []);
    renderDossierTimelineCards(res.dossierStates || {});
    updateDossierSummaryCounters(res.dossierStates || {}, res.slaAlerts || []);
    const badge = document.getElementById("lbl-event-queue-count");
    if (badge) {
      const cnt = res.queueCount || 0;
      const dropped = res.queueDropped || 0;
      const danger = dropped > 0 || res.queueWarn;
      let label = cnt === 0 ? "Đã gửi đủ ✓" : `Chờ gửi: ${cnt} bước`;
      if (res.queueWarn && !res.deviceLinked) label += " · Chưa kết nối máy!";
      if (dropped > 0) label += ` · Đã mất ${dropped} bước`;
      badge.innerText = label;
      badge.title = danger
        ? "Máy chưa gửi được dữ liệu về phường. Nhập mã kết nối do Lãnh đạo cấp rồi bấm Đồng bộ, " +
          "hoặc xuất dữ liệu ngày gửi Lãnh đạo."
        : "";
      badge.style.background = cnt === 0 ? "#dcfce7" : (danger ? "#fee2e2" : "#fef3c7");
      badge.style.color = cnt === 0 ? "#166534" : (danger ? "#b91c1c" : "#92400e");
    }
    const schedEl = document.getElementById("lbl-sync-schedule-info");
    if (schedEl) {
      const last = res.lastSyncAt ? ` · Gần nhất ${formatShortTime(res.lastSyncAt)}` : "";
      schedEl.innerText = `⏰ Tự động 07h–18h (3h/lần + 16h30)${last}`;
    }
  });
}

const ENV_PRESETS = {
  dev: {
    eventsUrl: "http://localhost:3000/api/ext766/events",
    webUrl: "http://localhost:3001/theo-doi-766",
  },
  prod: {
    eventsUrl: "https://hccd.danang.gov.vn/svc/ms/canbo/api/ext766/events",
    webUrl: "https://hccd.danang.gov.vn/canbo/theo-doi-766",
  },
};

function detectEnvKey(eventsUrl) {
  const clean = String(eventsUrl || "").trim();
  if (clean === ENV_PRESETS.prod.eventsUrl) return "prod";
  return "dev";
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

function applySelectedEnvironment(envKey, persist) {
  const key = envKey === "dev" ? "dev" : "prod";
  const preset = ENV_PRESETS[key];
  const urlInput = document.getElementById("backend-sync-url");
  const envSelect = document.getElementById("backend-env-select");
  const actEnvSelect = document.getElementById("activation-env-select");
  if (urlInput) urlInput.value = preset.eventsUrl;
  if (envSelect) envSelect.value = key;
  if (actEnvSelect) actEnvSelect.value = key;
  updateDashboardLinkFromUrl(preset.eventsUrl, preset.webUrl);
  if (persist) {
    chrome.storage.local.set({
      ETX_766_CONFIG: { backendSyncUrl: preset.eventsUrl },
    });
  }
}

function detectEnvFromActiveTab(callback) {
  if (!chrome.tabs || !chrome.tabs.query) {
    callback("prod");
    return;
  }
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const url = (tabs && tabs[0] && tabs[0].url) ? tabs[0].url.toLowerCase() : "";
    if (url.includes("localhost") || url.includes("127.0.0.1")) {
      callback("dev");
    } else {
      callback("prod");
    }
  });
}

function setupEventQueueSync() {
  const btn = document.getElementById("btn-sync-event-queue");
  const urlInput = document.getElementById("backend-sync-url");
  const envSelect = document.getElementById("backend-env-select");
  const actEnvSelect = document.getElementById("activation-env-select");
  const msgEl = document.getElementById("sync-queue-msg");
  if (!btn) return;
  chrome.storage.local.get("ETX_766_CONFIG", (store) => {
    const saved = store.ETX_766_CONFIG && store.ETX_766_CONFIG.backendSyncUrl;
    const isOldMock = saved && saved.includes("localhost:8766");
    if (saved && !isOldMock) {
      applySelectedEnvironment(detectEnvKey(saved), false);
    } else {
      detectEnvFromActiveTab((detected) => applySelectedEnvironment(detected, false));
    }
  });
  if (envSelect) {
    envSelect.onchange = () => applySelectedEnvironment(envSelect.value, true);
  }
  if (actEnvSelect) {
    actEnvSelect.onchange = () => applySelectedEnvironment(actEnvSelect.value, true);
  }
  const dashLink = document.getElementById("link-leader-dashboard");
  if (dashLink) {
    dashLink.onclick = (e) => {
      e.preventDefault();
      const syncUrl = urlInput ? urlInput.value.trim() : "";
      chrome.runtime.sendMessage(
        { action: "GET_SIGNED_DASHBOARD_URL", syncUrl },
        (res) => {
          const target =
            (res && res.success && res.dashboardUrl) || dashLink.href;
          if (chrome.tabs && chrome.tabs.create) {
            chrome.tabs.create({ url: target });
          } else {
            window.open(target, "_blank");
          }
        }
      );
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
  const boxEl = document.getElementById("device-auth-box");
  const statusEl = document.getElementById("device-auth-status");
  const inputRow = document.getElementById("device-auth-input-row");
  const rebindBtn = document.getElementById("btn-toggle-rebind");
  const codeInput = document.getElementById("activation-code-input");
  const urlInput = document.getElementById("backend-sync-url");
  const btn = document.getElementById("btn-activate-device");
  if (!btn || !statusEl) return;
  if (rebindBtn && inputRow) {
    rebindBtn.onclick = () => {
      const hidden = inputRow.style.display === "none";
      inputRow.style.display = hidden ? "block" : "none";
      rebindBtn.innerText = hidden ? "Ẩn" : "Đổi mã";
    };
  }
  const renderAuth = (auth) => {
    if (!auth || !auth.officer) return;
    if (auth.revoked) {
      if (boxEl) {
        boxEl.style.background = "#fef2f2";
        boxEl.style.borderColor = "#fecaca";
      }
      statusEl.style.color = "#b91c1c";
      statusEl.innerText =
        `🔴 Máy của ${auth.officer.name} đã tạm ngưng — vui lòng nhập mã mới`;
      if (inputRow) inputRow.style.display = "block";
      if (rebindBtn) rebindBtn.style.display = "none";
      return;
    }
    if (boxEl) {
      boxEl.style.background = "#f0fdf4";
      boxEl.style.borderColor = "#bbf7d0";
    }
    statusEl.style.color = "#166534";
    statusEl.innerText =
      `🟢 ${auth.officer.name} (${auth.unitName || ""})`;
    if (inputRow) inputRow.style.display = "none";
    if (rebindBtn) rebindBtn.style.display = "inline-block";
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
    const actEnvSelect = document.getElementById("activation-env-select");
    if (actEnvSelect) {
      applySelectedEnvironment(actEnvSelect.value, true);
    }
    const rawUrl = urlInput ? urlInput.value.trim() : "";
    const baseUrl = rawUrl
      ? rawUrl.replace(/\/(ext\/)?events\/?$/i, "")
      : ENV_PRESETS.prod.eventsUrl.replace(/\/events$/i, "");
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

function buildLocalFallbackWorkflow(proc) {
  return {
    procedureCode: proc.code,
    procedureName: proc.name,
    softwareId: proc.softwareId || "danang-motcua",
    workingDayLimit: proc.workingDayLimit || 5,
    hasFee: proc.hasFee !== false,
    resultIsDocument: proc.resultIsDocument !== false,
    mainFlow: proc.mainFlow || [1, 2, 4, 9, 10],
    steps: [
      { order: 1, actionName: "Tiếp nhận & kiểm tra scan", statusCode: 2, targetText: "Tiếp nhận", requiresScan: true },
      ...(proc.hasFee !== false
        ? [{ order: 2, actionName: "Thanh toán trực tuyến QR", statusCode: 6, targetText: "Thanh toán" }]
        : []),
      { order: proc.hasFee !== false ? 3 : 2, actionName: "Trả kết quả ký số & Lưu kho", statusCode: 10, targetText: "Trả kết quả", requiresSignedResult: true },
    ],
  };
}

function setupSelectiveServiceDownloader() {
  const details = document.getElementById("my-services-details");
  const listEl = document.getElementById("svc-download-list");
  const searchEl = document.getElementById("svc-download-search");
  const btnDownload = document.getElementById("btn-download-selected-svcs");
  const btnRefresh = document.getElementById("btn-refresh-svc-catalog");
  const msgEl = document.getElementById("svc-download-msg");
  const countBadge = document.getElementById("lbl-selected-svc-count");
  if (!listEl || !btnDownload) return;

  let catalogItems = [];
  let downloadedSet = new Set();

  const updateBadge = () => {
    if (countBadge) countBadge.innerText = `${downloadedSet.size} đã tải`;
  };

  const renderList = () => {
    const q = (searchEl ? searchEl.value : "").trim().toLowerCase();
    const filtered = catalogItems.filter((item) =>
      !q ||
      item.code.toLowerCase().includes(q) ||
      item.name.toLowerCase().includes(q)
    );
    if (filtered.length === 0) {
      listEl.innerHTML = `<div style="color:#64748b;padding:4px;">Không tìm thấy dịch vụ phù hợp.</div>`;
      return;
    }
    listEl.innerHTML = filtered.map((item) => {
      const checked = downloadedSet.has(item.code) ? "checked" : "";
      const feeTag = item.hasFee
        ? `<span style="background:#fef3c7;color:#92400e;padding:0 4px;border-radius:3px;font-size:9.5px;">Thu phí</span>`
        : `<span style="background:#e0f2fe;color:#0369a1;padding:0 4px;border-radius:3px;font-size:9.5px;">Miễn phí</span>`;
      const doneTag = downloadedSet.has(item.code)
        ? `<span style="color:#15803d;font-size:9.5px;font-weight:700;">✓</span>`
        : "";
      return `
        <label style="display:flex;align-items:flex-start;gap:6px;padding:4px 2px;border-bottom:1px solid #f1f5f9;cursor:pointer;">
          <input type="checkbox" class="svc-pick-cb" value="${item.code}" ${checked} style="margin-top:2px;" />
          <div style="flex:1;line-height:1.3;">
            <div><strong>${item.code}</strong> ${feeTag} ${doneTag}</div>
            <div style="color:#334155;font-size:10.5px;">${item.name}</div>
          </div>
        </label>`;
    }).join("");
  };

  const loadCatalog = () => {
    chrome.storage.local.get("ETX_766_WORKFLOWS", (store) => {
      downloadedSet = new Set(Object.keys((store && store.ETX_766_WORKFLOWS) || {}));
      updateBadge();
      chrome.runtime.sendMessage({ action: "FETCH_SERVER_WORKFLOW_CATALOG" }, (res) => {
        const byCode = new Map();
        const serverWfs = (res && res.workflows) || {};
        Object.values(serverWfs).forEach((wf) => {
          byCode.set(wf.procedureCode, {
            code: wf.procedureCode,
            name: wf.procedureName || wf.procedureCode,
            hasFee: wf.hasFee !== false,
            fromServer: true,
          });
        });
        const localProcs = window.DANANG_WARD_PROCEDURES || [];
        localProcs.forEach((p) => {
          if (!byCode.has(p.code)) {
            byCode.set(p.code, {
              code: p.code,
              name: p.name,
              hasFee: p.hasFee !== false,
              fromServer: false,
              proc: p,
            });
          }
        });
        catalogItems = Array.from(byCode.values()).sort((a, b) =>
          (b.fromServer ? 1 : 0) - (a.fromServer ? 1 : 0) ||
          (b.hasFee ? 1 : 0) - (a.hasFee ? 1 : 0)
        );
        renderList();
      });
    });
  };

  if (details) {
    details.addEventListener("toggle", () => {
      if (details.open && catalogItems.length === 0) loadCatalog();
    });
  }
  if (searchEl) searchEl.oninput = renderList;
  if (btnRefresh) btnRefresh.onclick = loadCatalog;

  chrome.storage.local.get("ETX_766_WORKFLOWS", (store) => {
    downloadedSet = new Set(Object.keys((store && store.ETX_766_WORKFLOWS) || {}));
    updateBadge();
  });

  btnDownload.onclick = () => {
    const checkedCodes = Array.from(
      listEl.querySelectorAll(".svc-pick-cb:checked")
    ).map((el) => el.value);
    if (checkedCodes.length === 0) {
      if (msgEl) msgEl.innerHTML = `<span style="color:#b91c1c;">Vui lòng tích chọn ít nhất 1 dịch vụ bạn phụ trách!</span>`;
      return;
    }
    const serverCodes = checkedCodes.filter((c) => {
      const found = catalogItems.find((i) => i.code === c);
      return found && found.fromServer;
    });
    const localOnly = checkedCodes
      .map((c) => catalogItems.find((i) => i.code === c))
      .filter((i) => i && !i.fromServer && i.proc);

    const finishLocal = async (serverCount) => {
      if (localOnly.length > 0) {
        const st = await chrome.storage.local.get(["ETX_766_WORKFLOWS", "ETX_766_SELECTED_PROCEDURES"]);
        const wfMap = st.ETX_766_WORKFLOWS || {};
        localOnly.forEach((item) => {
          wfMap[item.code] = buildLocalFallbackWorkflow(item.proc);
        });
        const sel = Array.from(new Set([...(st.ETX_766_SELECTED_PROCEDURES || []), ...checkedCodes]));
        await chrome.storage.local.set({ ETX_766_WORKFLOWS: wfMap, ETX_766_SELECTED_PROCEDURES: sel });
      }
      const total = serverCount + localOnly.length;
      if (msgEl) msgEl.innerHTML = `<span style="color:#15803d;">✅ Đã tải ${total} dịch vụ đã chọn (không tải dịch vụ thừa)!</span>`;
      loadCatalog();
    };

    if (serverCodes.length > 0) {
      chrome.runtime.sendMessage(
        { action: "DOWNLOAD_SELECTED_WORKFLOWS", codes: serverCodes },
        (res) => finishLocal((res && res.count) || 0)
      );
    } else {
      finishLocal(0);
    }
  };
}

function initDossierTimeline() {
  refreshDossierTimelinePanel();
  setupEventQueueSync();
  setupDeviceActivation();
  setupSelectiveServiceDownloader();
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
