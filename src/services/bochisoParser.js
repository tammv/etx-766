// Bộ đọc bảng "Phân tích theo TTHC" của bochiso766.com (hàm thuần, không đụng DOM -> test được).
// Đọc cột theo TIÊU ĐỀ; tiêu đề không khớp chắc chắn thì dùng vị trí cột cũ (giữ hành vi cũ).

const BOCHISO_DEFAULT_COLUMNS = {
  name: 1,
  received: 2,
  onTime: 4,
  overdue: 5,
  online: 9,
  direct: 10,
  paidOnline: 11,
  feeRequired: 12,
  kqdtPass: 13,
  shhsPass: 14,
};

// Thứ tự quan trọng: mẫu cụ thể đứng trước (vd "thanh toán trực tuyến" trước "trực tuyến")
const BOCHISO_HEADER_PATTERNS = [
  ["name", /tên thủ tục|thủ tục hành chính|^tthc$/],
  ["paidOnline", /đã thanh toán|thanh toán trực tuyến|^tttt$|tttt đạt/],
  ["feeRequired", /phải thanh toán|phát sinh phí|có phí|thu phí|phải nộp phí/],
  ["kqdtPass", /kqđt|kết quả điện tử/],
  ["shhsPass", /shhs|số (?:hóa|hoá) hồ sơ/],
  ["overdue", /quá hạn|trễ hạn/],
  ["onTime", /đúng hạn|trước hạn/],
  ["online", /trực tuyến/],
  ["direct", /trực tiếp/],
  ["received", /tiếp nhận|tổng (?:số )?hồ sơ/],
];

function parseVnNumber(raw) {
  const clean = String(raw || "")
    .replace(/[^\d,.-]/g, "")
    .replace(/\.(?=\d{3}(\D|$))/g, "")
    .replace(",", ".");
  const num = Number(clean);
  return Number.isNaN(num) ? 0 : num;
}

/**
 * Ánh xạ cột từ tiêu đề. Trả về null (-> dùng vị trí cũ) khi:
 *  - số ô tiêu đề khác số ô dòng dữ liệu (tiêu đề gộp nhiều tầng / colspan -> chỉ số lệch);
 *  - thiếu cột bắt buộc (received) hoặc nhận ra quá ít cột;
 *  - hai chỉ số trỏ cùng một cột.
 */
function buildColumnMapFromHeaders(headerTexts, dataCellCount) {
  const headers = (headerTexts || []).map((t) =>
    String(t || "").replace(/\s+/g, " ").trim().toLowerCase()
  );
  if (!headers.length || headers.length !== dataCellCount) return null;
  const map = {};
  headers.forEach((h, idx) => {
    if (!h) return;
    const hit = BOCHISO_HEADER_PATTERNS.find(([key, re]) => map[key] === undefined && re.test(h));
    if (hit) map[hit[0]] = idx;
  });
  if (map.received === undefined) return null;
  const metricKeys = Object.keys(map).filter((k) => k !== "name");
  if (metricKeys.length < 5) return null;
  const used = Object.values(map);
  if (new Set(used).size !== used.length) return null;
  if (map.name === undefined) map.name = BOCHISO_DEFAULT_COLUMNS.name;
  return map;
}

/** Số liệu 1 dòng theo ánh xạ cột (cột không có trong ánh xạ -> 0). */
function extractRowMetrics(cells, colMap) {
  const map = colMap || BOCHISO_DEFAULT_COLUMNS;
  const num = (key) => (map[key] === undefined ? 0 : parseVnNumber(cells[map[key]]));
  return {
    received: num("received"),
    onTime: num("onTime"),
    overdue: num("overdue"),
    online: num("online"),
    direct: num("direct"),
    paidOnline: num("paidOnline"),
    feeRequired: num("feeRequired"),
    kqdtPass: num("kqdtPass"),
    shhsPass: num("shhsPass"),
  };
}

/**
 * Ước tính điểm 86 khi trang không hiện điểm chính xác.
 * - Tiến độ: đúng hạn / ĐÃ GIẢI QUYẾT (đúng hạn + quá hạn), trước đây chia cho số tiếp nhận
 *   -> hồ sơ đang giải quyết bị tính như trễ hạn.
 * - Số hóa: 11đ SHHS + 11đ KQĐT (trước đây chỉ dùng SHHS cho cả 22đ).
 * - Công khai / Hài lòng: lấy từ 6 nhóm đọc được, không có thì giữ giả định 6 / 18 như cũ.
 */
function estimateScore86(totals, sixGroups) {
  const t = totals || {};
  const rec = Number(t.received) || 0;
  if (rec <= 0) return 0;
  const resolved = (Number(t.onTime) || 0) + (Number(t.overdue) || 0);
  const progress = resolved > 0 ? ((Number(t.onTime) || 0) / resolved) * 20 : 20;
  const online = Math.min(10, ((Number(t.online) || 0) / rec) * 10);
  const pay = t.feeRequired > 0
    ? Math.min(10, ((Number(t.paidOnline) || 0) / t.feeRequired) * 10)
    : 10;
  const shhs = Math.min(11, ((Number(t.shhsPass) || 0) / rec) * 11);
  const kqdt = t.kqdtPass !== undefined
    ? Math.min(11, ((Number(t.kqdtPass) || 0) / rec) * 11)
    : shhs;
  const g = sixGroups || {};
  const transparency = Number(g.transparency) > 0 ? Number(g.transparency) : 6;
  const satisfaction = Number(g.satisfaction) > 0 ? Number(g.satisfaction) : 18;
  return Math.round((transparency + satisfaction + progress + online + pay + shhs + kqdt) * 100) / 100;
}

const BochisoParser = {
  BOCHISO_DEFAULT_COLUMNS,
  parseVnNumber,
  buildColumnMapFromHeaders,
  extractRowMetrics,
  estimateScore86,
};

if (typeof window !== "undefined") {
  window.BochisoParser = BochisoParser;
}
