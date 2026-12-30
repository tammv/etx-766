// Đo chính xác hơn (Cụm 1+2): hình thức nộp, SHHS/KQĐT tách riêng, thu tiền mặt tại quầy, ngày làm việc.
// Nguyên tắc tương thích: cờ không đọc được (null/undefined) -> điểm tính y như bản cũ.
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadBackground, loadPageServices } = require("./helpers/loadExtension");

const call = (ctx, fn, ...args) =>
  new Promise((resolve) => ctx[fn](...args, resolve));

const A = "H17.107-261223-150101";
const B = "H17.107-261223-150102";

test("Tương thích kịch bản cũ: không có cờ mới -> điểm giữ nguyên như trước (86/86)", async () => {
  const { ctx } = loadBackground();
  await call(ctx, "handleLogEvent", { statusCode: 2, dossierId: A, idSource: "row", hasFee: false });
  const st = await call(ctx, "handleGetStats");
  assert.equal(st.stats.onlineDossiers, 1, "không đọc được hình thức nộp -> vẫn tính trực tuyến");
  assert.equal(st.stats.digitizedReceived, 1);
  assert.equal(st.scoreResult.breakdown.online, 10);
  assert.equal(st.scoreResult.breakdown.digitization, 22);
  assert.equal(st.scoreResult.total, 86);
});

test("Nộp trực tiếp (isOnline=false) -> trừ điểm DVC trực tuyến theo tỷ lệ", async () => {
  const { ctx, store } = loadBackground();
  await call(ctx, "handleLogEvent", { statusCode: 2, dossierId: A, idSource: "row", hasFee: false, isOnline: true });
  await call(ctx, "handleLogEvent", { statusCode: 2, dossierId: B, idSource: "row", hasFee: false, isOnline: false });
  const st = await call(ctx, "handleGetStats");
  assert.equal(st.stats.onlineDossiers, 1);
  assert.equal(st.scoreResult.breakdown.online, 5);
  assert.equal(store.ETX_766_DOSSIER_STATES[B].isOnline, false);
  const evB = store.ETX_766_EVENT_QUEUE.find((e) => e.dossierCode === B);
  assert.equal(evB.isOnline, false, "sự kiện gửi máy chủ mang cờ hình thức nộp");
  const evA = store.ETX_766_EVENT_QUEUE.find((e) => e.dossierCode === A);
  assert.equal(evA.isOnline, true);
});

test("Lần thao tác sau không đọc được hình thức nộp không xóa giá trị đã biết", async () => {
  const { ctx, store } = loadBackground();
  await call(ctx, "handleLogEvent", { statusCode: 2, dossierId: A, idSource: "row", isOnline: false });
  await call(ctx, "handleLogEvent", { statusCode: 4, dossierId: A, idSource: "page" });
  assert.equal(store.ETX_766_DOSSIER_STATES[A].isOnline, false);
});

test("SHHS: thấy rõ chưa có tệp scan -> mất điểm SHHS; sau đó có tệp -> được tính lại", async () => {
  const { ctx, store } = loadBackground();
  await call(ctx, "handleLogEvent", { statusCode: 2, dossierId: A, idSource: "row", hasFee: false, hasInputScan: false });
  let st = await call(ctx, "handleGetStats");
  assert.equal(st.stats.digitizedReceived, 0);
  assert.equal(st.scoreResult.breakdown.digitization, 0, "chưa có hồ sơ xong -> KQĐT theo tỷ lệ SHHS như cũ");
  await call(ctx, "handleLogEvent", { statusCode: 4, dossierId: A, idSource: "page", hasInputScan: true });
  assert.equal(store.ETX_766_DOSSIER_STATES[A].hasInputScan, true);
  st = await call(ctx, "handleGetStats");
  assert.equal(st.stats.digitizedReceived, 1);
});

test("KQĐT: hồ sơ trả kết quả mà ô kết quả không có tệp -> mất 11đ KQĐT, SHHS vẫn đủ", async () => {
  const { ctx } = loadBackground();
  await call(ctx, "handleLogEvent", { statusCode: 2, dossierId: A, idSource: "row", hasFee: false, hasInputScan: true });
  await call(ctx, "handleLogEvent", { statusCode: 10, dossierId: A, idSource: "page", hasResultFile: false });
  const st = await call(ctx, "handleGetStats");
  assert.equal(st.stats.resultRequired, 1);
  assert.equal(st.stats.resultDigitized, 0);
  assert.equal(st.scoreResult.breakdown.digitization, 11);
});

test("Thu tiền mặt tại quầy (paid_offline) không tính thanh toán trực tuyến, không bị ghi đè thành QR", async () => {
  const { ctx, store } = loadBackground();
  await call(ctx, "handleLogEvent", { statusCode: 2, dossierId: A, idSource: "row" });
  await call(ctx, "handleLogEvent", { statusCode: 6, dossierId: A, idSource: "page", paymentStatus: "paid_offline" });
  await call(ctx, "handleLogEvent", { statusCode: 10, dossierId: A, idSource: "page" });
  assert.equal(store.ETX_766_DOSSIER_STATES[A].paymentStatus, "paid_offline");
  const st = await call(ctx, "handleGetStats");
  assert.equal(st.stats.feeRequiredCount, 1);
  assert.equal(st.stats.onlinePayments, 0);
  assert.equal(st.scoreResult.breakdown.payment, 0);
});

test("Kịch bản cũ Mã 6 (QR / hóa đơn) vẫn tính thanh toán trực tuyến như trước", async () => {
  const { ctx } = loadBackground();
  await call(ctx, "handleLogEvent", { statusCode: 2, dossierId: A, idSource: "row" });
  await call(ctx, "handleLogEvent", { statusCode: 6, dossierId: A, idSource: "page" });
  const st = await call(ctx, "handleGetStats");
  assert.equal(st.stats.onlinePayments, 1);
  assert.equal(st.scoreResult.breakdown.payment, 10);
});

test("Hạn xử lý theo ngày làm việc: nhận thứ Sáu, 3 ngày -> hạn thứ Ba 17:00 (không phải Chủ nhật)", () => {
  const { ctx } = loadBackground();
  // Thứ Sáu 25/12/2026 09:00 giờ VN
  const start = Date.parse("2026-12-25T02:00:00Z");
  assert.equal(new Date(ctx.addVnWorkingDaysMs(start, 3)).toISOString(), "2026-12-29T10:00:00.000Z");
  // Nộp sau 15:00 thứ Sáu -> bắt đầu thứ Hai, 1 ngày -> hạn thứ Hai 17:00
  const late = Date.parse("2026-12-25T09:30:00Z");
  assert.equal(new Date(ctx.addVnWorkingDaysMs(late, 1)).toISOString(), "2026-12-28T10:00:00.000Z");
  // Bỏ ngày lễ 01/01/2027 (thứ Sáu): nhận 31/12 09:00, 2 ngày -> hạn thứ Hai 04/01
  const nye = Date.parse("2026-12-31T02:00:00Z");
  assert.equal(new Date(ctx.addVnWorkingDaysMs(nye, 2)).toISOString(), "2027-01-04T10:00:00.000Z");
});

test("Xuất ngày mang cờ mới; mốc cũ không có cờ -> null (máy chủ giữ cách cũ)", () => {
  const { ctx } = loadBackground();
  const states = {
    [A]: {
      dossierId: A, currentStatus: 2, isOnline: false, hasInputScan: true,
      timeline: [{ eventId: "e_new", fromStatus: 1, toStatus: 2, source: "auto_click",
        timestamp: "2026-12-23T02:00:00Z", paymentStatus: "unpaid", isOnline: false, hasInputScan: true }],
    },
    [B]: {
      dossierId: B, currentStatus: 2,
      timeline: [{ eventId: "e_old", fromStatus: 1, toStatus: 2, source: "auto_click",
        timestamp: "2026-12-23T03:00:00Z" }],
    },
  };
  const out = ctx.buildDailyOfficerExport(states, [], "2026-12-23", {});
  const eA = out.events.find((e) => e.dossierCode === A);
  const eB = out.events.find((e) => e.dossierCode === B);
  assert.equal(eA.isOnline, false);
  assert.equal(eA.hasInputScan, true);
  assert.equal(eB.isOnline, null);
  assert.equal(eB.hasInputScan, null);
});

test("Đọc trang: hình thức nộp hồ sơ (không nhầm với hình thức nộp phí)", () => {
  const { window } = loadPageServices();
  const detect = window.DossierContext.detectSubmissionChannelFromText;
  assert.equal(detect("Hình thức nộp: Trực tuyến"), true);
  assert.equal(detect("Kênh nộp hồ sơ\nTrực tiếp tại quầy"), false);
  assert.equal(detect("Hình thức nộp: Bưu chính công ích"), false);
  assert.equal(detect("Nguồn hồ sơ: Cổng Dịch vụ công quốc gia"), true);
  assert.equal(detect("Hình thức nộp phí: Tiền mặt"), undefined, "nộp phí là thanh toán, không phải kênh nộp");
  assert.equal(detect("Thông tin hồ sơ\nLệ phí: 10.000đ"), undefined);
});

test("Đọc trang: cờ SHHS / KQĐT 3 trạng thái", () => {
  const { window } = loadPageServices();
  const c = window.DossierContext;
  assert.equal(c.detectInputScanState({ hasInputFile: true, missingInput: true }), true);
  assert.equal(c.detectInputScanState({ hasInputFile: false, missingInput: true }), false);
  assert.equal(c.detectInputScanState({ hasInputFile: false, missingInput: false }), undefined);
  assert.equal(c.detectResultFileState({ hasResultFile: true }), true);
  assert.equal(c.detectResultFileState({ hasResultFile: false, resultBox: {} }), false);
  assert.equal(c.detectResultFileState({ hasResultFile: false, resultBox: null }), undefined);
});

