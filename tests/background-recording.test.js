// Tái hiện lỗi ghi nhận từ dữ liệu thật ngày 22–23/12/2026 và kiểm tra bản sửa.
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadBackground } = require("./helpers/loadExtension");

const call = (ctx, fn, ...args) =>
  new Promise((resolve) => ctx[fn](...args, resolve));

const A = "H17.107-261223-150013";
const B = "H17.107-261223-150015";

test("Hồ sơ B 'ma': thao tác Mã 6 của hồ sơ chưa từng thao tác, mã đoán, 2,4s sau hồ sơ A -> bị chặn", async () => {
  const { ctx, store } = loadBackground();
  // A: tiếp nhận + chuyển xử lý trên dòng có mã (tin cậy)
  await call(ctx, "handleLogEvent", { statusCode: 2, dossierId: A, idSource: "row", procedureCode: "2.000992" });
  await call(ctx, "handleLogEvent", { statusCode: 4, dossierId: A, idSource: "page" });
  // Ngay sau đó: Mã 6 gán cho B từ "dòng vừa rê chuột" (không tin cậy)
  const res = await call(ctx, "handleLogEvent", { statusCode: 6, dossierId: B, idSource: "last_active" });
  assert.equal(res.applied, false);
  assert.match(res.reason, /nghi gán nhầm/);
  assert.equal(store.ETX_766_DOSSIER_STATES[B], undefined, "không tạo hồ sơ ma");
  // Thao tác thật tiếp theo của A vẫn ghi bình thường
  const a6 = await call(ctx, "handleLogEvent", { statusCode: 6, dossierId: A, idSource: "page", paymentStatus: "paid" });
  assert.equal(a6.applied, true);
  assert.equal(store.ETX_766_DOSSIER_STATES[A].currentStatus, 6);
});

test("Thao tác trên dòng có mã / hồ sơ được tích chọn thì không bị chặn dù sát nhau", async () => {
  const { ctx, store } = loadBackground();
  await call(ctx, "handleLogEvent", { statusCode: 4, dossierId: A, idSource: "row" });
  const r1 = await call(ctx, "handleLogEvent", { statusCode: 6, dossierId: B, idSource: "checked" });
  const r2 = await call(ctx, "handleLogEvent", { statusCode: 6, dossierId: "H17.107-261223-150016", idSource: "row" });
  assert.equal(r1.applied, true);
  assert.equal(r2.applied, true);
  assert.equal(store.ETX_766_DOSSIER_STATES[B].currentStatus, 6);
});

test("Không có mã hồ sơ: không còn tự gán cho 'hồ sơ vừa cập nhật trong 90 giây'", async () => {
  const { ctx, store } = loadBackground();
  await call(ctx, "handleLogEvent", { statusCode: 2, dossierId: A, idSource: "row" });
  const res = await call(ctx, "handleLogEvent", { statusCode: 6, dossierId: "", procedureCode: "2.000992" });
  assert.equal(res.applied, false);
  assert.equal(store.ETX_766_DOSSIER_STATES[A].currentStatus, 2, "hồ sơ A không bị đẩy lên Mã 6");
});

test("Mở xem / bôi đen chỉ là theo dõi: Mã 1, không sự kiện; bấm Tiếp nhận thật ghi 1→2 (không còn 2→2)", async () => {
  const { ctx, store } = loadBackground();
  await call(ctx, "handleClaimOpenedDossier", { dossierId: A, followOnly: true, pageApproved: true });
  const rec = store.ETX_766_DOSSIER_STATES[A];
  assert.equal(rec.currentStatus, 1);
  assert.equal(rec.followOnly, true);
  assert.equal((store.ETX_766_EVENT_QUEUE || []).length, 0, "mở xem không gửi sự kiện");
  // Điểm hôm nay không tính hồ sơ chỉ theo dõi
  const st = await call(ctx, "handleGetStats");
  assert.equal(st.stats.totalReceived, 0);
  // Bấm Tiếp nhận thật
  await call(ctx, "handleLogEvent", { statusCode: 2, dossierId: A, idSource: "page" });
  const q = store.ETX_766_EVENT_QUEUE;
  assert.equal(q.length, 1);
  assert.equal(q[0].fromStatus, 1);
  assert.equal(q[0].toStatus, 2);
  assert.equal(store.ETX_766_DOSSIER_STATES[A].followOnly, undefined);
  const st2 = await call(ctx, "handleGetStats");
  assert.equal(st2.stats.totalReceived, 1);
});

test("Lên Mã 10 không tự đặt 'đã thanh toán'; mốc Mã 9 tự bù mang đúng thanh toán/số hóa của hồ sơ", async () => {
  const { ctx, store } = loadBackground();
  await call(ctx, "handleLogEvent", { statusCode: 2, dossierId: A, idSource: "row", digitizedCount: 3 });
  await call(ctx, "handleLogEvent", { statusCode: 10, dossierId: A, idSource: "page" });
  const rec = store.ETX_766_DOSSIER_STATES[A];
  assert.equal(rec.paymentStatus, "unpaid", "chưa qua Mã 6 thì vẫn chưa thanh toán");
  const evt9 = store.ETX_766_EVENT_QUEUE.find((e) => e.toStatus === 9);
  assert.equal(evt9.source, "auto_inferred");
  assert.equal(evt9.digitizedCount, 3, "mốc tự bù không còn digitizedCount=0");

  const C = "H17.107-261223-150020";
  await call(ctx, "handleLogEvent", { statusCode: 6, dossierId: C, idSource: "row", paymentStatus: "paid" });
  await call(ctx, "handleLogEvent", { statusCode: 10, dossierId: C, idSource: "row" });
  const evt9c = store.ETX_766_EVENT_QUEUE.filter((e) => e.dossierCode === C && e.toStatus === 9)[0];
  assert.equal(evt9c.paymentStatus, "paid", "mốc tự bù không còn ghi 'unpaid' sai");
});

test("Điểm 'hôm nay' chỉ tính hồ sơ có thao tác trong ngày, không cộng dồn hồ sơ ngày cũ", async () => {
  const old = new Date(Date.now() - 3 * 86400000).toISOString();
  const { ctx } = loadBackground({
    storage: {
      ETX_766_DOSSIER_STATES: {
        "H17.107-261220-150001": {
          dossierId: "H17.107-261220-150001", currentStatus: 10, transitions: {},
          timeline: [{ eventId: "evt_old", fromStatus: 1, toStatus: 10, source: "auto_click", timestamp: old }],
          updatedAt: old,
        },
      },
    },
  });
  await call(ctx, "handleLogEvent", { statusCode: 2, dossierId: A, idSource: "row" });
  const st = await call(ctx, "handleGetStats");
  assert.equal(st.stats.totalReceived, 1);
});

test("Gắn mã sau 'Lưu & in phiếu hẹn' rồi bấm Tiếp nhận: chỉ 1 lượt Mã 2, không sinh '2→2'", async () => {
  const { ctx, store } = loadBackground();
  await call(ctx, "handleLogEvent", { statusCode: 2, dossierId: A, source: "auto_list", idSource: "row" });
  const r = await call(ctx, "handleLogEvent", { statusCode: 2, dossierId: A, idSource: "page", digitizedCount: 4 });
  assert.equal(r.applied, true);
  const q = store.ETX_766_EVENT_QUEUE.filter((e) => e.dossierCode === A);
  assert.equal(q.length, 1);
  assert.equal(q[0].fromStatus, 1);
  assert.equal(store.ETX_766_DOSSIER_STATES[A].digitizedCount, 4, "vẫn cập nhật thông tin hồ sơ");
});

test("Nút chốt Mã 10 thủ công không tự đặt đã thanh toán", async () => {
  const { ctx, store } = loadBackground();
  await call(ctx, "handleLogEvent", { statusCode: 4, dossierId: A, idSource: "row" });
  await call(ctx, "handleBulkUpdateStatus", { dossierIds: [A], statusCode: 10 });
  assert.equal(store.ETX_766_DOSSIER_STATES[A].paymentStatus, "unpaid");
  const man = store.ETX_766_EVENT_QUEUE.filter((e) => e.source === "manual_officer");
  assert.equal(man.length, 1);
});
