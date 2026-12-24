const test = require("node:test");
const assert = require("node:assert/strict");
const { loadPageServices } = require("./helpers/loadExtension");

test("Mã hồ sơ: bắt buộc 6–8 số cuối; bôi đen thiếu số (H17.107-261223-15001) không tạo hồ sơ ảo", () => {
  const { window } = loadPageServices();
  const ex = window.DossierExtractor;
  assert.equal(ex.cleanDossierText("H17.107-261223-150001"), "H17.107-261223-150001");
  assert.equal(ex.cleanDossierText("000.00.00.H17.107-261223-150001"), "000.00.00.H17.107-261223-150001");
  assert.equal(ex.cleanDossierText("H17.107-261223-15001"), "");
  assert.equal(ex.cleanDossierText("H17.107-261223-15003"), "");
  assert.equal(ex.cleanDossierText("Mã HS: H17.107-261223-990005 (CT)"), "H17.107-261223-990005");
});

test("Hạn trả: lấy ngày ngay sau nhãn; bỏ hạn sớm hơn ngày nhận trong mã hồ sơ", () => {
  const { window } = loadPageServices();
  const ctx = window.DossierContext;
  const code = "H17.107-261223-150015";
  // Trang có hạn của hồ sơ khác (22/12) xuất hiện trước, rồi đến hạn đúng của hồ sơ đang mở
  const text = [
    "Danh sách: Hạn trả 22/12/2026 21:31",
    "Thông tin hồ sơ",
    "Ngày hẹn trả:",
    "23/12/2026 17:30",
  ].join("\n");
  const due = ctx.extractDueDate(text, code);
  assert.equal(due, new Date("2026-12-23T17:30:00").toISOString());
  // Chỉ có hạn sai (trước ngày nhận) -> không lấy
  assert.equal(ctx.extractDueDate("Hạn trả: 22/12/2026 21:31", code), null);
  assert.equal(ctx.receivedDateKeyFromCode(code), "2026-12-23");
});

test("Thanh toán: chữ 'Đã thanh toán' đứng một mình (tab/bộ lọc) không còn bị coi là đã thanh toán", () => {
  const { window } = loadPageServices();
  const detect = window.DossierContext.detectPaymentStatusFromText;
  assert.equal(detect("Tất cả\nĐã thanh toán\nChưa thanh toán\nHồ sơ chờ thu phí"), "unpaid");
  assert.equal(detect("Bộ lọc\nĐã thanh toán\nThông tin hồ sơ\nLệ phí: 10.000đ"), "unpaid");
  assert.equal(detect("Trạng thái thanh toán:\nĐã thanh toán"), "paid");
  assert.equal(detect("Trạng thái thanh toán: Chưa thanh toán"), "unpaid");
  assert.equal(detect("Thanh toán thành công qua Cổng DVCQG"), "paid");
  assert.equal(detect("Vui lòng quét mã QR để thanh toán"), "qr_pending");
});
