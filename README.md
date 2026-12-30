# Trợ lý 766 - Giám sát & Học thao tác Một cửa (Browser Extension)

Tiện ích mở rộng (Browser Extension) chuẩn **Manifest V3** hoạt động độc lập trên các trình duyệt phổ biến (**Google Chrome, Microsoft Edge, Cốc Cốc**) nhằm hỗ trợ cán bộ và lãnh đạo Bộ phận Một cửa tối ưu hóa điểm số đánh giá **Bộ chỉ số 766** theo Quyết định số 766/QĐ-TTg của Thủ tướng Chính phủ.

---

## 🎯 Tính năng Cốt lõi

### Kiểm tra thông tin dân cư (1.2.1)

Trong hồ sơ đang xử lý, bấm **Tra cứu thông tin** trên trang Một cửa. Trợ lý ghi nhận ngay khi cán bộ bấm nhãn `<label class="control-label">Tra cứu thông tin</label>`. Mỗi hồ sơ chỉ được tính một lần. Nút **Tìm nút tra cứu** trên bảng nhắc chỉ giúp cuộn tới và làm nổi bật nhãn này.

| Hiển thị | Cách xử lý |
| --- | --- |
| Chưa tra cứu | Bấm **Tra cứu thông tin** trên Một cửa. |
| Đã bấm tra cứu | Đã tính bước này. Cán bộ không cần xác nhận thêm. |
| Đang tra cứu | Khi dùng nút khác như **Kiểm tra danh tính số** hoặc **Tra cứu CSDL dân cư**, chờ phản hồi. |
| Cần tra cứu lại | Kiểm tra thông tin đã nhập và thử lại trên Một cửa. |
| Cần đối chiếu | Sau 30 giây chưa đọc được phản hồi, xem kết quả trên Một cửa. Nếu đã kiểm tra thành công, chọn **Tôi đã đối chiếu** và xác nhận đúng mã. |
| Đã tra cứu | Dòng chi tiết cho biết tiện ích nhận diện kết quả trên trang hay cán bộ xác nhận. |

Khi chưa xác định được một mã hồ sơ duy nhất, tiện ích chỉ hiển thị lượt bấm trên màn hình hiện tại. Khi đã có mã, tiện ích nhớ lượt bấm tối đa 3 ngày trước khi theo dõi hoặc tiếp nhận. Mở kho giấy tờ và đăng nhập bằng VNeID là các thao tác riêng.

**Đồng bộ.** Cập nhật `hcccd.agent.canbo.services` và `hcccd.agent.canbo.web` trước khi phát hành tiện ích. Sự kiện chuyển trạng thái gửi `csdlChecked` cùng `csdlSource`. Dashboard phân biệt bấm **Tra cứu thông tin** (`lookup_click`), phản hồi thành công (`page`) và cán bộ xác nhận (`manual`). Tra cứu sau khi tiếp nhận dùng sự kiện riêng `identity_lookup` để giữ nguyên lịch sử xử lý, SLA và công thức tính điểm. Tiện ích không gửi nội dung phản hồi dân cư.

**Đóng gói và kiểm tra.** Chạy `python scripts/package_extension.py` để tạo hai ZIP ở thư mục cha. Giải nén bản Chrome rồi dùng **Load unpacked**. Bản Firefox chưa ký, chỉ dùng thử bằng **Load Temporary Add-on** tại `about:debugging#/runtime/this-firefox`. Để thử cả hai trình duyệt trên trang giả lập, dùng `puppeteer-core` 24, đặt `CHROME_EXE` và `FIREFOX_EXE` trỏ tới các tệp thực thi rồi chạy `node scripts/check_lookup_label.cjs` sau khi đóng gói.

### 1. Học Thao tác Dịch vụ (Workflow Recorder & State Mapping)
- **Tự sinh kịch bản chuẩn:** Chuyên viên nghiệp vụ bật chế độ *Học thao tác* và làm mẫu thủ tục 1 lần. Extension tự động bắt tọa độ nút bấm, menu ba chấm `[...]` và cho phép gắn nhãn thao tác đó tương ứng với **Mã nào trong 10 mã trạng thái 766**.
- **Khai báo điều kiện tiền kiểm:** Tích chọn điều kiện bắt buộc (phải scan giấy tờ đầu vào, phải có chữ ký số kết quả, chặn bổ sung lần 2).
- **Xuất kịch bản chuẩn:** Lưu thành file kịch bản JSON dùng làm dữ liệu giám sát cho toàn bộ cán bộ khác trong đơn vị.

### 2. Giám sát Tiền kiểm 10 Trạng thái (Pre-flight Interception)
- **Chặn bẫy Bổ sung lần 2 (Mã 5):** Khóa nút bấm và rung chuông cảnh báo nếu phát hiện hồ sơ đã từng bổ sung 1 lần trước đó (tránh bị trừ 100% điểm tiến độ).
- **Chặn bẫy Quên số hóa đầu vào (Mã 2):** Khi bấm "Tiếp nhận hồ sơ", nếu thiếu tệp scan đính kèm (`TepDinhKemId is NULL`), Extension chặn lệnh submit để bảo vệ điểm Chỉ số 13.
- **Nhắc ký số kết quả (Mã 9, 10):** Khi bấm "Trả kết quả/Kết thúc" mà chưa thấy tệp PDF kết quả, Extension chỉ hiện nhắc (toast + viền ô Kết quả xử lý), **không chặn** và không trừ điểm — vì qua bước tiếp nhận/duyệt thường đã có ký số.
- **Cảnh báo Mốc 15h00:** Tự động nhận diện hồ sơ nộp sau 15h00 để tính hạn bắt đầu giải quyết (D0) từ ngày làm việc tiếp theo.

### 3. Dashboard Tiến độ dành cho Lãnh đạo
- Xem điểm số 766 ước tính trong ngày theo thời gian thực (thang điểm 86).
- Theo dõi tỷ lệ Số hóa hồ sơ, tỷ lệ Thanh toán trực tuyến.
- Danh sách hồ sơ cảnh báo đỏ cận hạn cần đôn đốc trước 16h30 hàng ngày.

### 4. Cam kết An toàn & Non-intrusive (Bên ngoài 100%)
- **Không can thiệp mã nguồn:** 100% Client-side Overlay bằng Shadow DOM, không sửa đổi source code hay cơ sở dữ liệu hệ thống Một cửa.
- **Tuân thủ Nghị định 13/2023/NĐ-CP:** Tuyệt đối không thu thập hay gửi thông tin cá nhân (CCCD, tên công dân, địa chỉ) ra ngoài. Chỉ đếm số lượng kỹ thuật ẩn danh.

---

## 🚀 Hướng dẫn Cài đặt trên Máy Cán bộ

Áp dụng cho mọi trình duyệt nhân Chromium (**Google Chrome, Microsoft Edge, Cốc Cốc**):

1. Mở trình duyệt và truy cập trang quản lý tiện ích:
   - Trên **Google Chrome / Cốc Cốc**: Nhập `chrome://extensions/` vào thanh địa chỉ.
   - Trên **Microsoft Edge**: Nhập `edge://extensions/` vào thanh địa chỉ.
2. Bật công tắc **"Chế độ dành cho nhà phát triển" (Developer mode)** ở góc trên bên phải.
3. Nhấn vào nút **"Tải tiện ích đã giải nén" (Load unpacked)**.
4. Chọn thư mục: `D:\766\etx-766`.
5. Extension sẽ xuất hiện trên thanh công cụ của trình duyệt với biểu tượng **766** màu xanh navy.

---

## 📂 Cấu trúc Thư mục

```
etx-766/
├── manifest.json                  # Cấu hình Manifest V3 chuẩn Chrome/Edge
├── README.md                      # Tài liệu hướng dẫn sử dụng
├── icons/                         # Bộ biểu tượng (16, 32, 48, 128 px)
└── src/
    ├── background/
    │   └── background.js          # Service Worker xử lý ngầm, thống kê & định tuyến
    ├── content/
    │   ├── content.js             # Content script quan sát bảng hồ sơ
    │   ├── content.css            # Style giao diện cách ly
    │   ├── uiOverlay.js           # Shadow DOM quản lý modal & tooltip không vỡ web
    │   ├── workflowRecorder.js    # Chế độ Học thao tác của cán bộ mẫu
    │   └── preflightValidator.js  # Bộ luật Tiền kiểm 10 trạng thái 766
    ├── popup/
    │   ├── popup.html             # Giao diện Dashboard & Công cụ
    │   ├── popup.css              # Style Dashboard
    │   └── popup.js               # Điều khiển Dashboard, Tabs & Recorder
    └── utils/
        ├── constants.js           # Định nghĩa 10 mã trạng thái và ánh xạ thao tác
        └── dateHelper.js          # Xử lý ngày làm việc, trừ T7, CN và mốc 15h00
```
