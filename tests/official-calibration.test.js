// Cụm 3: đọc bảng bochiso766 theo tiêu đề, ước tính điểm 86 đúng hơn, hiệu chỉnh theo số chính thức.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { loadBackground, ROOT } = require("./helpers/loadExtension");

function loadParser() {
  const sandbox = { window: {}, Math, Number, String, Object, Array, Set };
  vm.createContext(sandbox);
  const f = "src/services/bochisoParser.js";
  vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), sandbox, { filename: f });
  return sandbox.window.BochisoParser;
}

const call = (ctx, fn, ...args) => new Promise((resolve) => ctx[fn](...args, resolve));

// Số liệu thật NHS ngày 09/12/2026 (seedNhsSnapshot.js)
const NHS_GROUPS = {
  transparency: 6, progress: 19.76, online: 7.08, payment: 5.55, digitization: 18.79, satisfaction: 18,
};

test("Tiêu đề rõ ràng -> đọc cột theo tiêu đề (bảng bị đảo thứ tự cột vẫn đúng)", () => {
  const p = loadParser();
  const headers = ["STT", "Tên thủ tục", "Đã tiếp nhận", "Đúng hạn", "Quá hạn",
    "Trực tuyến", "Trực tiếp", "Đã thanh toán trực tuyến", "Phải thanh toán", "SHHS đạt", "KQĐT đạt"];
  const map = p.buildColumnMapFromHeaders(headers, headers.length);
  assert.ok(map, "nhận ra ánh xạ");
  assert.equal(map.received, 2);
  assert.equal(map.paidOnline, 7, "'thanh toán trực tuyến' không bị nhận nhầm là cột 'trực tuyến'");
  assert.equal(map.online, 5);
  assert.equal(map.shhsPass, 9);
  assert.equal(map.kqdtPass, 10);
  const cells = ["1", "Chứng thực", "1.234", "1.200", "34", "1.000", "234", "800", "900", "1.100", "1.050"];
  const m = p.extractRowMetrics(cells, map);
  assert.equal(m.received, 1234);
  assert.equal(m.overdue, 34);
  assert.equal(m.feeRequired, 900);
  assert.equal(m.kqdtPass, 1050);
});

test("Tiêu đề không chắc chắn -> null (giữ vị trí cột cũ, không đọc sai)", () => {
  const p = loadParser();
  assert.equal(p.buildColumnMapFromHeaders(["A", "B", "C"], 3), null, "không nhận ra cột nào");
  assert.equal(p.buildColumnMapFromHeaders(["Tên thủ tục", "Đã tiếp nhận"], 15), null, "lệch số cột (tiêu đề gộp)");
  assert.equal(p.buildColumnMapFromHeaders(["Tên thủ tục", "Tiếp nhận", "Đúng hạn"], 3), null, "quá ít cột");
  const cells = Array.from({ length: 15 }, (_, i) => String(i * 10));
  const m = p.extractRowMetrics(cells, null);
  assert.equal(m.received, 20);
  assert.equal(m.onTime, 40);
  assert.equal(m.shhsPass, 140);
});

test("estimateScore86: tiến độ chia cho số đã giải quyết; số hóa gồm SHHS + KQĐT", () => {
  const p = loadParser();
  // 100 tiếp nhận, 60 đúng hạn, 0 quá hạn (40 đang giải quyết) -> tiến độ đủ 20 (bản cũ chỉ 12)
  const t = { received: 100, onTime: 60, overdue: 0, online: 100, feeRequired: 0,
    shhsPass: 100, kqdtPass: 50 };
  // 6 + 18 + 20 + 10 + 10 + 11 + 5.5
  assert.equal(p.estimateScore86(t), 80.5);
  assert.equal(p.estimateScore86(t, { transparency: 5, satisfaction: 17 }), 78.5);
  assert.equal(p.estimateScore86({ received: 0 }), 0);
});

test("Hiệu chỉnh: điểm chính thức + ảnh hưởng nhỏ theo tỷ trọng hồ sơ hôm nay", () => {
  const { ctx } = loadBackground();
  const official = ctx.normalizeOfficialForCache({
    dataDate: "2026-12-09", currentScore: 75.18, isExactScore: true,
    sixGroups: NHS_GROUPS, summaryTotals: { received: 20000 },
  });
  assert.equal(official.periodReceived, 20000);
  const sr = { total: 86, breakdown: { progress: 20, online: 10, payment: 10, digitization: 22 } };
  const cal = ctx.computeOfficialCalibration(official, sr, { totalReceived: 20 });
  assert.equal(cal.officialScore, 75.18);
  assert.ok(cal.impact > 0 && cal.impact < 0.02, `ảnh hưởng 1 ngày phải rất nhỏ, được ${cal.impact}`);
  assert.equal(cal.groupImpact.satisfaction, 0, "Hài lòng không đo được trong ngày -> không đổi");
  assert.ok(Math.abs(cal.projectedScore - (75.18 + cal.impact)) < 0.011);
});

test("Hiệu chỉnh: hôm nay làm kém (nộp trực tiếp, chưa TTTT) -> ảnh hưởng âm", () => {
  const { ctx } = loadBackground();
  const official = ctx.normalizeOfficialForCache({
    currentScore: 75.18, sixGroups: NHS_GROUPS, periodReceived: 1000,
  });
  const sr = { breakdown: { progress: 20, online: 0, payment: 0, digitization: 11 } };
  const cal = ctx.computeOfficialCalibration(official, sr, { totalReceived: 50 });
  assert.ok(cal.impact < 0);
  assert.ok(cal.groupImpact.online < 0 && cal.groupImpact.payment < 0);
});

test("Thiếu số hồ sơ cả kỳ / 6 nhóm -> chỉ hiển thị điểm chính thức, không đoán ảnh hưởng", () => {
  const { ctx } = loadBackground();
  const noPeriod = ctx.normalizeOfficialForCache({ currentScore: 75.18, sixGroups: NHS_GROUPS });
  const cal = ctx.computeOfficialCalibration(noPeriod, { breakdown: {} }, { totalReceived: 5 });
  assert.equal(cal.officialScore, 75.18);
  assert.equal(cal.impact, null);
  assert.equal(ctx.normalizeOfficialForCache({ currentScore: 0 }), null);
  assert.equal(ctx.computeOfficialCalibration(null, {}, {}), null);
});

test("Chưa có số chính thức -> điểm hôm nay giữ nguyên như cũ (Hài lòng 18, Công khai 6)", async () => {
  const { ctx } = loadBackground();
  await call(ctx, "handleLogEvent", { statusCode: 2, dossierId: "H17.107-261223-150201", idSource: "row", hasFee: false });
  const st = await call(ctx, "handleGetStats");
  assert.equal(st.calibration, null);
  assert.equal(st.scoreResult.breakdown.satisfaction, 18);
  assert.equal(st.scoreResult.breakdown.transparency, 6);
  assert.equal(st.scoreResult.total, 86);
});

test("Đồng bộ bochiso -> lưu số chính thức; Hài lòng/Công khai thật; kèm hiệu chỉnh; ước tính không đè chính xác", async () => {
  const { ctx, store } = loadBackground();
  await ctx.cacheOfficialFromBochisoPayload({
    officialMetrics: {
      dataDate: "09/12/2026", currentScore: 75.18, isExactScore: true,
      sixGroups: { ...NHS_GROUPS, satisfaction: 17.5, transparency: 5.5 },
      summaryTotals: { received: 20000 },
    },
    snapshot: { procedures: [] },
  });
  assert.equal(store.ETX_766_OFFICIAL_METRICS.currentScore, 75.18);
  await call(ctx, "handleLogEvent", { statusCode: 2, dossierId: "H17.107-261223-150202", idSource: "row", hasFee: false });
  const st = await call(ctx, "handleGetStats");
  assert.equal(st.scoreResult.breakdown.satisfaction, 17.5);
  assert.equal(st.scoreResult.breakdown.transparency, 5.5);
  assert.equal(st.calibration.officialScore, 75.18);
  assert.equal(st.calibration.todayDossiers, 1);
  await ctx.cacheOfficialFromBochisoPayload({
    officialMetrics: { dataDate: "09/12/2026", currentScore: 80, isExactScore: false },
  });
  assert.equal(store.ETX_766_OFFICIAL_METRICS.currentScore, 75.18);
});

test("Máy chủ trả official trong /me/overview -> lưu trên máy; máy chủ cũ không có -> giữ bản cũ", async () => {
  const remote = (official) => async () => ({
    ok: true, status: 200,
    json: async () => ({ dossiers: [], summary: {}, slaAlerts: [], official }),
  });
  const auth = { ETX_766_DEVICE_AUTH: { deviceKey: "k", apiBaseUrl: "https://x/api/ext766" } };
  const a = loadBackground({ storage: auth, fetchImpl: remote({ currentScore: 75.18, sixGroups: NHS_GROUPS, periodReceived: 9000 }) });
  await a.ctx.pullOfficerOverviewFromBackend();
  assert.equal(a.store.ETX_766_OFFICIAL_METRICS.periodReceived, 9000);
  const prev = { currentScore: 70, dataDate: "2026-12-01" };
  const b = loadBackground({ storage: { ...auth, ETX_766_OFFICIAL_METRICS: prev }, fetchImpl: remote(undefined) });
  await b.ctx.pullOfficerOverviewFromBackend();
  assert.equal(b.store.ETX_766_OFFICIAL_METRICS.currentScore, 70);
});

