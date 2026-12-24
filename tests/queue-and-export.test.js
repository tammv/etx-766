const test = require("node:test");
const assert = require("node:assert/strict");
const { loadBackground } = require("./helpers/loadExtension");

const evt = (i, extra = {}) => ({
  eventId: `evt_${i}`,
  dossierCode: `H17.107-261223-${String(150000 + (i % 70)).padStart(6, "0")}`,
  fromStatus: 1,
  toStatus: 2,
  source: "auto_click",
  timestamp: new Date().toISOString(),
  ...extra,
});

test("Hàng đợi: 2 ngày (~460 lượt) chưa kết nối không bị cắt mất (trước đây trần 500)", async () => {
  const { ctx, store } = loadBackground();
  for (let i = 0; i < 700; i += 1) await ctx.enqueueDossierEvent(evt(i));
  assert.equal(store.ETX_766_EVENT_QUEUE.length, 700);
  assert.equal(store.ETX_766_QUEUE_DROPPED, undefined);
});

test("Hàng đợi vượt trần: ghi nhận số lượt bị bỏ để cảnh báo", async () => {
  const { ctx, store } = loadBackground();
  store.ETX_766_EVENT_QUEUE = Array.from({ length: 5000 }, (_, i) => evt(i));
  await ctx.enqueueDossierEvent(evt(99999));
  assert.equal(store.ETX_766_EVENT_QUEUE.length, 5000);
  assert.equal(store.ETX_766_QUEUE_DROPPED, 1);
});

test("Gửi theo lô <= 100 (máy chủ trả 400 nếu > 100); lỗi giữa chừng giữ phần chưa gửi", async () => {
  const batches = [];
  let calls = 0;
  const fetchImpl = async (url, opts) => {
    calls += 1;
    const body = JSON.parse(opts.body);
    batches.push(body.events.length);
    assert.ok(body.events.length <= 100);
    assert.equal(body.events[0].retryCount, undefined, "không gửi trường nội bộ hàng đợi");
    if (calls === 3) return { ok: false, status: 500, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => ({}) };
  };
  const { ctx, store } = loadBackground({
    fetchImpl,
    storage: { ETX_766_DEVICE_AUTH: { deviceKey: "k", apiBaseUrl: "https://x/api/ext766" } },
  });
  store.ETX_766_EVENT_QUEUE = Array.from({ length: 250 }, (_, i) => evt(i));
  const res = await ctx.flushEventQueue("https://x/api/ext766/events");
  assert.deepEqual(batches, [100, 100, 50]);
  assert.equal(res.flushed, 200);
  assert.equal(res.remaining, 50);
  assert.equal(store.ETX_766_EVENT_QUEUE.length, 50);
  assert.equal(store.ETX_766_EVENT_QUEUE[0].eventId, "evt_200");
  // Lần sau gửi nốt
  calls = 10;
  const res2 = await ctx.flushEventQueue("https://x/api/ext766/events");
  assert.equal(res2.remaining, 0);
});

test("Chưa kết nối thiết bị: không gửi, giữ nguyên hàng đợi; trạng thái báo cảnh báo", async () => {
  let called = false;
  const { ctx, store } = loadBackground({ fetchImpl: async () => { called = true; return { ok: true }; } });
  store.ETX_766_EVENT_QUEUE = Array.from({ length: 320 }, (_, i) => evt(i));
  const res = await ctx.flushEventQueue("https://x/api/ext766/events");
  assert.equal(called, false);
  assert.equal(res.notActivated, true);
  const st = await new Promise((r) => ctx.handleGetDossierStates(r));
  assert.equal(st.queueWarn, true);
  assert.equal(st.deviceLinked, false);
});

test("Xuất ngày: statusCounts đếm theo hồ sơ; tách thao tác thật / tự bù / chốt tay", () => {
  const { ctx } = loadBackground();
  const t = (m) => `2026-12-23T0${m}:00:00.000Z`;
  const queue = [
    { eventId: "e1", dossierCode: "H17.107-261223-150001", fromStatus: 1, toStatus: 2, source: "auto_click", timestamp: t(2) },
    { eventId: "e2", dossierCode: "H17.107-261223-150001", fromStatus: 2, toStatus: 4, source: "auto_click", timestamp: t(3) },
    { eventId: "e3", dossierCode: "H17.107-261223-150002", fromStatus: 2, toStatus: 4, source: "auto_click", timestamp: t(3) },
    { eventId: "e4", dossierCode: "H17.107-261223-150002", fromStatus: 4, toStatus: 9, source: "auto_inferred", timestamp: t(4) },
    { eventId: "e5", dossierCode: "H17.107-261223-150002", fromStatus: 9, toStatus: 10, source: "manual_officer", timestamp: t(4) },
  ];
  const out = ctx.buildDailyOfficerExport({}, queue, "2026-12-23", {});
  assert.deepEqual(JSON.parse(JSON.stringify(out.summary.statusCounts)), { 4: 1, 10: 1 });
  assert.deepEqual(JSON.parse(JSON.stringify(out.summary.eventStatusCounts)), { 2: 1, 4: 2, 9: 1, 10: 1 });
  assert.equal(out.summary.realActions, 3);
  assert.equal(out.summary.autoInferred, 1);
  assert.equal(out.summary.manualOfficer, 1);
  assert.equal(out.summary.selfReceivedDossierCount, 1);
});

test("Dọn hồ sơ cũ: bỏ hồ sơ đã xong > 7 ngày, chỉ theo dõi > 3 ngày; giữ hồ sơ còn sự kiện chưa gửi", () => {
  const { ctx } = loadBackground();
  const now = Date.parse("2026-12-24T03:00:00Z");
  const ago = (d) => new Date(now - d * 86400000).toISOString();
  const states = {
    done8: { currentStatus: 10, updatedAt: ago(8) },
    done8pending: { currentStatus: 10, updatedAt: ago(8) },
    done2: { currentStatus: 10, updatedAt: ago(2) },
    follow4: { currentStatus: 1, followOnly: true, updatedAt: ago(4) },
    active20: { currentStatus: 4, updatedAt: ago(20) },
  };
  const r = ctx.pruneOldDossierStates(states, [{ dossierCode: "done8pending" }], now);
  assert.deepEqual(Object.keys(r.states).sort(), ["active20", "done2", "done8pending"]);
  assert.equal(r.removed, 2);
});
