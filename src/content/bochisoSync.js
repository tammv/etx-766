// One-click DOM table sync from bochiso766.com to HCCD Dashboard
// Reads only visible rendered table/summary numbers (never touches cookies)

(function initBochisoSync() {
  if (window !== window.top) return;
  const host = (window.location.hostname || "").toLowerCase();
  if (!host.includes("bochiso766.com")) return;

  const parser = window.BochisoParser || null;

  function parseVnNumber(raw) {
    if (parser) return parser.parseVnNumber(raw);
    const clean = String(raw || "")
      .replace(/[^\d,.-]/g, "")
      .replace(/\.(?=\d{3}(\D|$))/g, "")
      .replace(",", ".");
    const num = Number(clean);
    return Number.isNaN(num) ? 0 : num;
  }

  /** Ánh xạ cột theo tiêu đề bảng (null -> dùng vị trí cột cũ). */
  function resolveColumnMap(table, dataCellCount) {
    if (!parser || !table) return null;
    const headRows = table.querySelectorAll("thead tr");
    if (!headRows.length) return null;
    // Chỉ dùng tiêu đề 1 tầng; tiêu đề nhiều tầng (gộp ô) -> giữ vị trí cũ cho an toàn
    if (headRows.length > 1) return null;
    const ths = Array.from(headRows[0].querySelectorAll("th, td"));
    if (ths.some((th) => (Number(th.colSpan) || 1) > 1)) return null;
    return parser.buildColumnMapFromHeaders(
      ths.map((th) => th.innerText || ""),
      dataCellCount
    );
  }

  function extractCardNumber(labelRegex) {
    const all = document.querySelectorAll("div, section, article, button");
    let best = 0;
    let bestLen = Infinity;
    for (const el of all) {
      const txt = (el.innerText || "").trim();
      if (!txt || txt.length > 90 || !labelRegex.test(txt)) continue;
      if (txt.length < bestLen) {
        const lines = txt.split("\n").map((s) => s.trim()).filter(Boolean);
        const numLine = lines.find((l) => /^[\d.,]+$/.test(l));
        if (numLine) {
          best = parseVnNumber(numLine);
          bestLen = txt.length;
        }
      }
    }
    return best;
  }

  function extractTableData() {
    const rows = [];
    let totalRow = null;
    const trList = document.querySelectorAll("table tbody tr");
    const mapCache = new Map();
    let headerMapped = false;
    trList.forEach((tr) => {
      const cells = Array.from(tr.querySelectorAll("td")).map((td) =>
        (td.innerText || "").trim()
      );
      if (cells.length < 8) return;
      const table = tr.closest("table");
      const cacheKey = `${cells.length}`;
      if (!mapCache.has(table)) mapCache.set(table, new Map());
      const perTable = mapCache.get(table);
      if (!perTable.has(cacheKey)) perTable.set(cacheKey, resolveColumnMap(table, cells.length));
      const colMap = perTable.get(cacheKey);
      if (colMap) headerMapped = true;
      const nameIdx = colMap ? colMap.name : 1;
      const nameCell = cells[nameIdx] || "";
      if (!nameCell) return;

      const m = parser
        ? parser.extractRowMetrics(cells, colMap)
        : {
            received: parseVnNumber(cells[2]),
            onTime: parseVnNumber(cells[4]),
            overdue: parseVnNumber(cells[5]),
            online: parseVnNumber(cells[9]),
            direct: parseVnNumber(cells[10]),
            paidOnline: parseVnNumber(cells[11]),
            feeRequired: parseVnNumber(cells[12]),
            kqdtPass: parseVnNumber(cells[13]),
            shhsPass: parseVnNumber(cells[14]),
          };
      const { received, onTime, overdue, online, direct, paidOnline,
        feeRequired, kqdtPass, shhsPass } = m;

      if (/toàn bộ thủ tục/i.test(nameCell)) {
        totalRow = {
          received,
          onTime,
          overdue,
          online,
          direct,
          paidOnline,
          feeRequired,
          kqdtPass,
          shhsPass,
        };
        return;
      }

      const lines = nameCell
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean);
      const name = lines[0] || nameCell;
      const metaLine = lines[1] || "";
      const codeMatch = metaLine.match(/([0-9]+\.[0-9A-Za-z.]+)/);
      const code = codeMatch ? codeMatch[1] : `TTHC_${rows.length + 1}`;
      const field = metaLine
        .replace(code, "")
        .replace(/^[\s·\-–]+/, "")
        .trim();

      if (received > 0 || name.length > 4) {
        rows.push({
          code,
          name,
          field: field || "Lĩnh vực khác",
          received,
          onTime,
          overdue,
          online,
          direct,
          paidOnline,
          feeRequired,
          kqdtPass,
          kqdtTotal: received,
          shhsPass,
          shhsTotal: received,
        });
      }
    });
    return { rows, totalRow, columnSource: headerMapped ? "header" : "position" };
  }

  function groupFieldsByMetric(rows, getter) {
    const map = new Map();
    rows.forEach((r) => {
      const val = Math.max(0, Number(getter(r)) || 0);
      if (val <= 0) return;
      const f = r.field || "Lĩnh vực khác";
      map.set(f, (map.get(f) || 0) + val);
    });
    return Array.from(map.entries())
      .map(([field, count]) => ({ field, count }))
      .sort((a, b) => b.count - a.count);
  }

  function estimateScore86(totals, sixGroups) {
    if (parser) return parser.estimateScore86(totals, sixGroups);
    const rec = totals.received || 0;
    if (rec <= 0) return 0;
    const progress = ((totals.onTime || 0) / rec) * 20;
    const online = ((totals.online || 0) / rec) * 10;
    const pay =
      totals.feeRequired > 0
        ? ((totals.paidOnline || 0) / totals.feeRequired) * 10
        : 10;
    const dig = ((totals.shhsPass || 0) / rec) * 22;
    return Math.round((6 + 18 + progress + online + pay + dig) * 100) / 100;
  }

  function extractOverviewScores(bodyText) {
    const scoreMatch = bodyText.match(/(\d{1,2}[.,]\d{2})\s*(?:trên|\/)\s*86/i);
    const deltaMatch = bodyText.match(/([+-]\s*\d+[.,]\d{2})\s*điểm/i);
    const latestDateMatch = bodyText.match(
      /Dữ liệu mới nhất:\s*(\d{2}\/\d{2}\/\d{4})/i
    );
    const compareDateMatch = bodyText.match(
      /So với ngày[\s\S]{0,40}?(\d{2}\/\d{2}\/\d{4})/i
    );
    const grabGroup = (regex) => {
      const m = bodyText.match(regex);
      return m ? parseVnNumber(m[1]) : 0;
    };
    const sixGroups = {
      transparency: grabGroup(/Công khai,\s*minh bạch[\s\S]{0,40}?(\d{1,2}[.,]\d{2})/i),
      progress: grabGroup(/Tiến độ giải quyết[\s\S]{0,40}?(\d{1,2}[.,]\d{2})/i),
      online: grabGroup(/Dịch vụ công trực tuyến[\s\S]{0,40}?(\d{1,2}[.,]\d{2})/i),
      payment: grabGroup(/Thanh toán trực tuyến[\s\S]{0,40}?(\d{1,2}[.,]\d{2})/i),
      digitization: grabGroup(/Số (?:hóa|hoá|hoa) hồ sơ[\s\S]{0,40}?(\d{1,2}[.,]\d{2})/i),
      satisfaction: grabGroup(/Mức độ hài lòng[\s\S]{0,40}?(\d{1,2}[.,]\d{2})/i),
    };
    return {
      exactScore: scoreMatch ? parseVnNumber(scoreMatch[1]) : 0,
      deltaScore: deltaMatch ? parseVnNumber(deltaMatch[1].replace(/\s+/g, "")) : 0,
      latestDate: latestDateMatch ? latestDateMatch[1] : "",
      compareDate: compareDateMatch ? compareDateMatch[1] : "",
      sixGroups,
    };
  }

  function extractPageSnapshot() {
    const bodyText = (document.body && document.body.innerText) || "";
    const ov = extractOverviewScores(bodyText);
    const dateMatch = bodyText.match(/(\d{2}\/\d{2}\/\d{4})/);
    const dataDate =
      ov.latestDate ||
      (dateMatch ? dateMatch[1] : new Date().toLocaleDateString("vi-VN"));
    const { rows: procedures, totalRow, columnSource } = extractTableData();

    const cardOverdue = extractCardNumber(/Hồ sơ quá hạn/i);
    const cardTotal = extractCardNumber(/Tổng hồ sơ tiếp nhận/i);
    const cardChuaTTTT = extractCardNumber(/Chưa TTTT/i);
    const cardChuaKQDT = extractCardNumber(/Chưa có KQĐT/i);
    const cardChuaSHHS = extractCardNumber(/Chưa số (?:hóa|hoá|hoa) hồ sơ/i);

    const summaryTotals = totalRow || {
      received:
        cardTotal || procedures.reduce((s, p) => s + (p.received || 0), 0),
      onTime: procedures.reduce((s, p) => s + (p.onTime || 0), 0),
      overdue:
        cardOverdue || procedures.reduce((s, p) => s + (p.overdue || 0), 0),
      online: procedures.reduce((s, p) => s + (p.online || 0), 0),
      direct: procedures.reduce((s, p) => s + (p.direct || 0), 0),
      paidOnline: procedures.reduce((s, p) => s + (p.paidOnline || 0), 0),
      feeRequired: procedures.reduce((s, p) => s + (p.feeRequired || 0), 0),
      kqdtPass: procedures.reduce((s, p) => s + (p.kqdtPass || 0), 0),
      shhsPass: procedures.reduce((s, p) => s + (p.shhsPass || 0), 0),
    };

    const parsedScore = ov.exactScore;
    const currentScore =
      parsedScore > 0 ? parsedScore : estimateScore86(summaryTotals, ov.sixGroups);

    const overdueByField = groupFieldsByMetric(procedures, (p) => p.overdue);
    const unpaidByField = groupFieldsByMetric(
      procedures,
      (p) => Math.max(0, (p.feeRequired || 0) - (p.paidOnline || 0))
    );
    const noKqdtByField = groupFieldsByMetric(
      procedures,
      (p) => Math.max(0, (p.received || 0) - (p.kqdtPass || 0))
    );
    const noShhsByField = groupFieldsByMetric(
      procedures,
      (p) => Math.max(0, (p.received || 0) - (p.shhsPass || 0))
    );

    const officialMetrics =
      currentScore > 0 || procedures.length > 0
        ? {
            dataDate,
            collectedAt: new Date().toISOString(),
            sourceName: columnSource === "header"
              ? "Đồng bộ 1 chạm từ bochiso766.com (cột theo tiêu đề)"
              : "Đồng bộ 1 chạm từ bochiso766.com",
            currentScore,
            isExactScore: parsedScore > 0,
            maxScore: 86,
            deltaScore: ov.deltaScore,
            compareDate: ov.compareDate,
            sixGroups: parsedScore > 0 ? ov.sixGroups : null,
            overdueInPeriod: cardOverdue || summaryTotals.overdue || 0,
            overdueByField,
            summaryTotals:
              procedures.length > 0 || totalRow
                ? {
                    ...summaryTotals,
                    chuaTTTT: cardChuaTTTT,
                    chuaKQDT: cardChuaKQDT,
                    chuaSHHS: cardChuaSHHS,
                  }
                : null,
            priorityReviews:
              procedures.length > 0
                ? {
                    dataSharing: {
                      missingPoints: 0,
                      totalFields: noShhsByField.length,
                      fields: noShhsByField,
                    },
                    onlinePayment: {
                      missingPoints: 0,
                      totalFields: unpaidByField.length,
                      fields: unpaidByField,
                    },
                    electronicDossier: {
                      missingPoints: 0,
                      totalFields: noKqdtByField.length,
                      fields: noKqdtByField,
                    },
                  }
                : null,
          }
        : null;

    return {
      snapshot: {
        dataDate,
        periodLabel: "Năm 2026",
        procedures,
      },
      officialMetrics,
    };
  }

  function mountSyncButton() {
    if (document.getElementById("etx766-bochiso-sync-btn")) return;
    const btn = document.createElement("button");
    btn.id = "etx766-bochiso-sync-btn";
    btn.type = "button";
    btn.innerText = "📤 Đồng bộ bảng 766 về Dashboard Phường";
    btn.style.cssText =
      "position:fixed;bottom:24px;right:24px;z-index:999999;" +
      "background:linear-gradient(135deg,#0b3d7a,#0284c7);color:#fff;" +
      "border:none;border-radius:24px;padding:10px 16px;font-size:13px;" +
      "font-weight:700;cursor:pointer;box-shadow:0 6px 18px rgba(0,0,0,0.28);" +
      "font-family:-apple-system,Segoe UI,sans-serif;";

    btn.onclick = () => {
      const payload = extractPageSnapshot();
      const procCount = payload.snapshot.procedures.length;
      if (procCount === 0 && !payload.officialMetrics) {
        btn.innerText = "⚠️ Hãy mở tab 'Phân tích theo TTHC' rồi bấm lại";
        setTimeout(() => {
          btn.innerText = "📤 Đồng bộ bảng 766 về Dashboard Phường";
        }, 3500);
        return;
      }
      btn.disabled = true;
      btn.innerText = "⏳ Đang đồng bộ về Dashboard Phường...";
      let settled = false;
      const safetyTimer = setTimeout(() => {
        if (settled) return;
        settled = true;
        btn.disabled = false;
        btn.innerText = "⚠️ Hết thời gian chờ — kiểm tra máy chủ Dev/Prod trên Extension";
        setTimeout(() => {
          btn.innerText = "📤 Đồng bộ bảng 766 về Dashboard Phường";
        }, 4500);
      }, 12000);
      try {
        chrome.runtime.sendMessage(
          { action: "PUSH_BOCHISO_SNAPSHOT", data: payload },
          (res) => {
            if (settled) return;
            settled = true;
            clearTimeout(safetyTimer);
            btn.disabled = false;
            if (chrome.runtime.lastError || !res || !res.success) {
              const errMsg =
                (res && res.error) ||
                (chrome.runtime.lastError && chrome.runtime.lastError.message) ||
                "Chưa kết nối key cán bộ";
              btn.innerText = `❌ ${errMsg}`;
            } else {
              btn.innerText = `✅ Đã đồng bộ (${procCount} TTHC · ${payload.snapshot.dataDate})`;
            }
            setTimeout(() => {
              btn.innerText = "📤 Đồng bộ bảng 766 về Dashboard Phường";
            }, 5000);
          }
        );
      } catch (err) {
        settled = true;
        clearTimeout(safetyTimer);
        btn.disabled = false;
        btn.innerText = "⚠️ Hãy F5 lại trang bochiso766.com rồi bấm lại";
      }
    };
    document.body.appendChild(btn);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mountSyncButton);
  } else {
    mountSyncButton();
  }
})();
