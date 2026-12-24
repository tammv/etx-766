// Phát lại lượt tự ghi nhận trong file "Xuất dữ liệu ngày" thật qua logic mới của background,
// để đo số lượt / hồ sơ bị chặn vì nghi gán nhầm. Chạy: node tests/replay-real-days.js <file.json>...
// Lưu ý: file cũ không có idSource (nguồn mã hồ sơ) nên mọi lượt coi như "nguồn không chắc chắn" —
// đây là cận trên của số lượt bị chặn; trên máy thật lượt có dòng/trang đúng mã sẽ không bị chặn.
const path = require("node:path");
const { loadBackground } = require("./helpers/loadExtension");

async function replay(file) {
  const data = require(path.resolve(file));
  // auto_click: thao tác bấm nút. auto_list 1->2: gắn mã hồ sơ mới sau "Lưu & in phiếu hẹn" (đọc từ
  // đúng dòng danh sách -> coi là nguồn "row"). auto_list lên Mã 9 (quét danh sách) bỏ qua vì bản mới
  // chỉ cập nhật hồ sơ đã thao tác, không tự nhận hồ sơ.
  const events = data.events
    .filter((e) => e.source === "auto_click" || (e.source === "auto_list" && e.toStatus === 2))
    .sort((a, b) => (a.timestamp < b.timestamp ? -1 : 1));
  const { ctx, store } = loadBackground();
  const realNow = Date.now;
  const blocked = [];
  for (const e of events) {
    const t = Date.parse(e.timestamp);
    Date.now = () => t;
    const res = await new Promise((r) => ctx.handleLogEvent({
      statusCode: e.toStatus,
      dossierId: e.dossierCode,
      procedureCode: e.procedureCode,
      paymentStatus: e.paymentStatus,
      digitizedCount: e.digitizedCount,
      source: e.source,
      idSource: e.source === "auto_list" ? "row" : "",
      timestamp: e.timestamp,
    }, r));
    if (!res.applied && /nghi gán nhầm/.test(res.reason || "")) {
      blocked.push(`${e.timestamp.slice(11, 19)} ${e.dossierCode} ${e.fromStatus}->${e.toStatus}`);
    }
  }
  Date.now = realNow;
  const states = store.ETX_766_DOSSIER_STATES || {};
  const ids = Object.keys(states);
  const q = store.ETX_766_EVENT_QUEUE || [];
  const same = q.filter((x) => x.fromStatus === x.toStatus && x.source === "auto_click").length;
  console.log(`\n=== ${data.date} ===`);
  console.log(`lượt tự ghi nhận đầu vào: ${events.length} | hồ sơ trước sửa: ${new Set(data.events.map((x) => x.dossierCode)).size}`);
  console.log(`hồ sơ sau khi phát lại: ${ids.length} | lượt bị chặn nghi gán nhầm: ${blocked.length} | lượt "2->2" còn lại: ${same}`);
  blocked.forEach((b) => console.log("   chặn:", b));
}

(async () => {
  for (const f of process.argv.slice(2)) await replay(f);
})();
