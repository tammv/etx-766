// Constants for 10 administrative dossier statuses & 766 indicators

const DOSSIER_STATUS = {
  1: {
    code: 1,
    name: "Mới đăng ký",
    isTerminal: false,
    description: "Hồ sơ mới nộp từ DVCQG hoặc trực tiếp",
  },
  2: {
    code: 2,
    name: "Được tiếp nhận",
    isTerminal: false,
    description: "Cán bộ Một cửa tiếp nhận hồ sơ hợp lệ",
  },
  3: {
    code: 3,
    name: "Không được tiếp nhận",
    isTerminal: true,
    description: "Từ chối tiếp nhận ban đầu (Khóa luồng)",
  },
  4: {
    code: 4,
    name: "Đang xử lý",
    isTerminal: false,
    description: "Phòng chuyên môn đang thẩm định",
  },
  5: {
    code: 5,
    name: "Yêu cầu bổ sung",
    isTerminal: false,
    description: "Yêu cầu công dân bổ sung hồ sơ (Duy nhất 1 lần)",
  },
  6: {
    code: 6,
    name: "Yêu cầu NVTC",
    isTerminal: false,
    description: "Yêu cầu thanh toán phí/lệ phí/nghĩa vụ tài chính",
  },
  7: {
    code: 7,
    name: "Yêu cầu rút hồ sơ",
    isTerminal: true,
    description: "Công dân có văn bản xin rút (Khóa luồng)",
  },
  8: {
    code: 8,
    name: "Từ chối xử lý",
    isTerminal: true,
    description: "Chuyên môn từ chối sau thẩm định (Khóa luồng)",
  },
  9: {
    code: 9,
    name: "Đã xử lý xong",
    isTerminal: false,
    description: "Chuyên môn hoàn thành, Lãnh đạo duyệt ký số",
  },
  10: {
    code: 10,
    name: "Đã trả kết quả",
    isTerminal: true,
    description: "Đã giao kết quả và số hóa điện tử (Kết thúc)",
  },
};

const ACTION_MAP_TO_STATUS = {
  "tiếp nhận hồ sơ": 2,
  "tiếp nhận": 2,
  "kiểm tra danh tính số": 2,
  "thành phần hồ sơ": 2,
  "chọn tệp tin": 2,
  "in phiếu": 2,
  "phiếu tiếp nhận": 2,
  "từ chối": 3,
  "không tiếp nhận": 3,
  "đang xử lý": 4,
  "thẩm định": 4,
  "yêu cầu bổ sung": 5,
  "bổ sung hồ sơ": 5,
  "bổ sung": 5,
  "thanh toán trực tuyến": 6,
  "lệ phí": 6,
  "yêu cầu nvtc": 6,
  "thu phí": 6,
  "yêu cầu rút hồ sơ": 7,
  "rút hồ sơ": 7,
  "từ chối xử lý": 8,
  "đã xử lý xong": 9,
  "xử lý xong": 9,
  "chờ trả kết quả": 9,
  "lưu vào kho": 10,
  "trả kết quả": 10,
  "kết thúc": 10,
};

const STORAGE_KEYS = {
  CONFIG: "ETX_766_CONFIG",
  WORKFLOWS: "ETX_766_WORKFLOWS",
  DAILY_STATS: "ETX_766_DAILY_STATS",
  RECORDING_SESSION: "ETX_766_RECORDING_SESSION",
};

const MESSAGE_TYPES = {
  START_RECORDING: "START_RECORDING",
  STOP_RECORDING: "STOP_RECORDING",
  SAVE_WORKFLOW: "SAVE_WORKFLOW",
  GET_WORKFLOWS: "GET_WORKFLOWS",
  LOG_EVENT: "LOG_EVENT",
  GET_DAILY_STATS: "GET_DAILY_STATS",
  PREFLIGHT_CHECK: "PREFLIGHT_CHECK",
  GET_RECORDING_SESSION: "GET_RECORDING_SESSION",
};

const STATUS_GUIDE_DATA = [
  { code: 1, name: "Mới đăng ký", rule: "Nộp sau 15h00 tính D0 hôm sau." },
  { code: 2, name: "Được tiếp nhận", rule: "100% hồ sơ phải số hóa đầu vào." },
  { code: 3, name: "Không tiếp nhận", rule: "Nêu lý do văn bản khóa luồng." },
  { code: 4, name: "Đang xử lý", rule: "Cảnh báo đỏ trước hạn 24-48h." },
  { code: 5, name: "Yêu cầu bổ sung", rule: "Chỉ yêu cầu duy nhất 01 lần!" },
  { code: 6, name: "Yêu cầu NVTC", rule: "Chọn thanh toán online DVCQG." },
  { code: 7, name: "Yêu cầu rút", rule: "Cần đơn xin rút chính thức." },
  { code: 8, name: "Từ chối xử lý", rule: "Cần văn bản ký số Lãnh đạo." },
  { code: 9, name: "Đã xử lý xong", rule: "Chuyển Mã 9 ngay khi duyệt xong." },
  { code: 10, name: "Đã trả kết quả", rule: "Bắt buộc có file PDF ký số." },
];

if (typeof window !== "undefined") {
  window.DOSSIER_STATUS = DOSSIER_STATUS;
  window.ACTION_MAP_TO_STATUS = ACTION_MAP_TO_STATUS;
  window.STORAGE_KEYS = STORAGE_KEYS;
  window.MESSAGE_TYPES = MESSAGE_TYPES;
  window.STATUS_GUIDE_DATA = STATUS_GUIDE_DATA;
}
