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
  "in phiếu từ chối": 3,
  "không tiếp nhận": 3,
  "từ chối xử lý": 8,
  "từ chối": 3,
  "lưu & in phiếu hẹn": 2,
  "phát hành phiếu hẹn": 2,
  "in phiếu hẹn": 2,
  "lưu lời chứng": 2,
  "ký lời chứng": 2,
  "tiếp nhận hồ sơ": 2,
  "tiếp nhận": 2,
  "kiểm tra danh tính số": 2,
  "thành phần hồ sơ": 2,
  "chọn tệp tin": 2,
  "chọn tệp": 2,
  "in phiếu": 2,
  "phiếu tiếp nhận": 2,
  "chuyển xử lý": 4,
  "thụ lý hồ sơ": 4,
  "đang xử lý": 4,
  "thẩm định": 4,
  "chuyển": 4,
  "yêu cầu bổ sung": 5,
  "bổ sung hồ sơ": 5,
  "bổ sung": 5,
  "thanh toán bằng mã qr": 6,
  "tiếp tục thanh toán": 6,
  "thanh toán trực tuyến": 6,
  "thu phí – lệ phí": 6,
  "thu phí - lệ phí": 6,
  "lệ phí": 6,
  "yêu cầu nvtc": 6,
  "thu phí": 6,
  "yêu cầu rút hồ sơ": 7,
  "rút hồ sơ": 7,
  "đã xử lý xong": 9,
  "xử lý xong": 9,
  "chờ trả kết quả": 9,
  "hoàn tất": 9,
  "lưu vào kho": 10,
  "trả kết quả": 10,
  "kết thúc": 10,
};

const DEFAULT_WORKFLOWS = {
  "2.000815": {
    procedureCode: "2.000815",
    procedureName: "Chứng thực bản sao từ bản chính / " +
      "Chứng thực bản sao điện tử từ bản chính",
    softwareId: "btp-hotich",
    department: "Bộ phận Một cửa",
    targetDays: 1,
    workingDayLimit: 1,
    hasFee: true,
    resultIsDocument: true,
    mainFlow: [1, 2, 4, 6, 9, 10],
    serviceUrl: "https://motcua.moj.gov.vn/motcua/",
    urlPattern: "https://motcua.moj.gov.vn/",
    steps: [
      {
        order: 1,
        actionName: "Lưu & in phiếu hẹn (Tiếp nhận)",
        statusCode: 2,
        targetText: "Lưu & in phiếu hẹn",
        targetTag: "button",
        selector: "",
        requiresScan: true,
        requiresSignedResult: false,
        blockSecondSupplement: false,
      },
      {
        order: 2,
        actionName: "Chuyển sang Thụ lý hồ sơ",
        statusCode: 4,
        targetText: "Chuyển",
        targetTag: "button",
        selector: "",
        requiresScan: false,
        requiresSignedResult: false,
        blockSecondSupplement: false,
      },
      {
        order: 3,
        actionName: "Thụ lý hồ sơ - Chuyển xử lý trình Lãnh đạo",
        statusCode: 4,
        targetText: "Chuyển xử lý",
        targetTag: "button",
        selector: "",
        requiresScan: false,
        requiresSignedResult: false,
        blockSecondSupplement: false,
      },
      {
        order: 4,
        actionName: "Thu phí trực tuyến (Mã QR)",
        statusCode: 6,
        targetText: "Tiếp tục thanh toán",
        targetTag: "button",
        selector: "",
        requiresScan: false,
        requiresSignedResult: false,
        blockSecondSupplement: false,
      },
    ],
    recordedAt: "2026-12-08T00:00:00.000Z",
  },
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

/**
 * Chuyển đổi dữ liệu quy trình sang định dạng Chuẩn 766 (hcccd.agent.extension / MongoDB schema)
 */
function convertToStandard766Payload(workflowsObj) {
  const procedureProfiles = [];
  const recognitionProfilesMap = {};

  const workflowList = Array.isArray(workflowsObj)
    ? workflowsObj
    : Object.values(workflowsObj || {});

  for (const wf of workflowList) {
    if (!wf || !wf.procedureCode) continue;

    const swId = wf.softwareId || "motcua-system";
    const rules = ["R1a", "R1b", "R4a", "R4b", "R5", "R6"];
    if (wf.hasFee) {
      rules.push("R2a", "R2b");
    }
    if (wf.resultIsDocument !== false) {
      rules.push("R3");
    }

    procedureProfiles.push({
      procedureCode: wf.procedureCode,
      name: wf.procedureName || `Thủ tục ${wf.procedureCode}`,
      softwareId: swId,
      version: "2026.11-1",
      status: "published",
      hasFee: !!wf.hasFee,
      resultIsDocument: wf.resultIsDocument !== false,
      workingDayLimit: Number(wf.targetDays || wf.workingDayLimit || 5),
      linkedSystems: wf.linkedSystems || [],
      applicableRules: [...new Set(rules)],
      levelOverrides: {
        R1a: "remind",
        R2a: "warn",
        R3: "warn",
        R4b: "warn"
      }
    });

    if (!recognitionProfilesMap[swId]) {
      const urlPat = wf.urlPattern
        ? (wf.urlPattern.endsWith("/*") ? wf.urlPattern : `${wf.urlPattern}/*`)
        : (wf.serviceOrigin ? `${wf.serviceOrigin}/*` : "*://*/*");

      recognitionProfilesMap[swId] = {
        softwareId: swId,
        version: "2026.11-1",
        status: "published",
        urlPatterns: [urlPat],
        pages: [
          {
            id: "list_pending",
            name: "Hồ sơ chờ tiếp nhận",
            kind: "list",
            urlIncludes: ["/cho-tiep-nhan", "/tiep-nhan"],
            requiredSignals: ["dossierList"]
          },
          {
            id: "dossier_detail",
            name: "Chi tiết hồ sơ",
            kind: "dossier",
            urlIncludes: ["/ho-so", "/chi-tiet"],
            requiredSignals: ["dossierCode", "status"]
          }
        ],
        signals: {
          username: {
            kind: "text",
            label: "Tài khoản đang đăng nhập",
            required: true,
            locators: [{ type: "label", value: "Tài khoản" }, { type: "css", value: "#current-user" }]
          },
          dossierCode: {
            kind: "text",
            label: "Mã hồ sơ",
            required: true,
            locators: [{ type: "label", value: "Mã số hồ sơ" }, { type: "css", value: "#ma-ho-so" }]
          },
          status: {
            kind: "status",
            label: "Trạng thái",
            required: true,
            locators: [{ type: "label", value: "Trạng thái" }, { type: "css", value: "#trang-thai" }]
          }
        },
        actions: []
      };
    }

    const currentActions = recognitionProfilesMap[swId].actions;
    for (const step of (wf.steps || [])) {
      const label = step.actionName || step.targetText || `Chuyển Mã ${step.statusCode}`;
      const status = Number(step.statusCode) || 2;
      const selector = step.selector || "";
      const locators = [];

      if (step.targetText) {
        locators.push({ type: "role", role: "button", name: step.targetText });
        locators.push({ type: "text", tag: step.targetTag || "button", value: step.targetText });
      }
      if (selector) {
        locators.push({ type: "css", value: selector });
      }

      const existing = currentActions.find((a) => a.label === label && a.targetStatus === status);
      if (!existing) {
        currentActions.push({
          label,
          targetStatus: status,
          locators: locators.length > 0 ? locators : [{ type: "role", role: "button", name: label }]
        });
      }
    }
  }

  return {
    version: "766-2026.11-1",
    exportedAt: new Date().toISOString(),
    system: "Hệ thống Chỉ số 766 (Đà Nẵng)",
    procedureProfiles,
    recognitionProfiles: Object.values(recognitionProfilesMap),
    workflows: workflowsObj
  };
}

/**
 * Trích xuất workflows tương thích ngược từ tệp JSON chuẩn 766
 */
function parseStandard766Payload(rawJson) {
  if (rawJson.workflows && typeof rawJson.workflows === "object") {
    return rawJson.workflows;
  }
  if (Array.isArray(rawJson.procedureProfiles)) {
    const workflows = {};
    const recProfiles = rawJson.recognitionProfiles || [];
    const actionsBySw = {};
    for (const rp of recProfiles) {
      actionsBySw[rp.softwareId] = rp.actions || [];
    }

    for (const pp of rawJson.procedureProfiles) {
      const swActions = actionsBySw[pp.softwareId] || [];
      const steps = swActions.map((a, idx) => ({
        order: idx + 1,
        actionName: a.label,
        statusCode: a.targetStatus,
        targetText: a.label,
        targetTag: "button",
        selector: (a.locators && a.locators.find((l) => l.type === "css")?.value) || "",
        requiresScan: a.targetStatus === 2,
        requiresSignedResult: a.targetStatus === 10,
        blockSecondSupplement: a.targetStatus === 5
      }));

      workflows[pp.procedureCode] = {
        procedureCode: pp.procedureCode,
        procedureName: pp.name,
        softwareId: pp.softwareId,
        hasFee: pp.hasFee,
        resultIsDocument: pp.resultIsDocument,
        targetDays: pp.workingDayLimit || 5,
        serviceUrl: "",
        urlPattern: "",
        steps,
        recordedAt: new Date().toISOString()
      };
    }
    return workflows;
  }
  return rawJson;
}

if (typeof window !== "undefined") {
  window.DOSSIER_STATUS = DOSSIER_STATUS;
  window.ACTION_MAP_TO_STATUS = ACTION_MAP_TO_STATUS;
  window.DEFAULT_WORKFLOWS = DEFAULT_WORKFLOWS;
  window.STORAGE_KEYS = STORAGE_KEYS;
  window.MESSAGE_TYPES = MESSAGE_TYPES;
  window.STATUS_GUIDE_DATA = STATUS_GUIDE_DATA;
  window.convertToStandard766Payload = convertToStandard766Payload;
  window.parseStandard766Payload = parseStandard766Payload;
}
