// Workflow Recorder - Learns officer actions and maps to 10 states

let isRecordingActive = false;
let currentRecordedProcedure = null;
let currentRecordedSteps = [];

function startRecording(procedureCode, procedureName) {
  isRecordingActive = true;
  currentRecordedProcedure = {
    procedureCode: procedureCode || "1.000000",
    procedureName: procedureName || "Thủ tục hành chính mới",
    steps: [],
  };
  currentRecordedSteps = [];
  document.addEventListener("click", handleRecorderClick, true);
  document.addEventListener("mouseover", handleRecorderHover, true);
  showRecordingBanner();
}

function stopRecording() {
  isRecordingActive = false;
  document.removeEventListener("click", handleRecorderClick, true);
  document.removeEventListener("mouseover", handleRecorderHover, true);
  removeRecordingBanner();
  return currentRecordedProcedure;
}

function handleRecorderHover(event) {
  if (!isRecordingActive) {
    return;
  }
  const el = event.target;
  if (el.closest("#etx766-shadow-host")) {
    return;
  }
  el.classList.add("etx766-highlight-target");
  el.addEventListener(
    "mouseout",
    () => el.classList.remove("etx766-highlight-target"),
    { once: true }
  );
}

function handleRecorderClick(event) {
  if (!isRecordingActive) {
    return;
  }
  const el = event.target;
  if (el.closest("#etx766-shadow-host")) {
    return;
  }
  event.preventDefault();
  event.stopPropagation();
  promptStepDetails(el);
}

function promptStepDetails(element) {
  const text = (element.innerText || element.value || "").trim().slice(0, 40);
  const selector = generateSelector(element);
  const formHtml = `
    <div style="font-size:13px;">
      <p><strong>Phần tử vừa chọn:</strong> <code>${text || selector}</code></p>
      <div style="margin-bottom:10px;">
        <label>Tên hành động:</label><br/>
        <input type="text" id="etx-step-name" value="${text || "Thao tác"}" style="width:100%;padding:6px;box-sizing:border-box;margin-top:4px;" />
      </div>
      <div style="margin-bottom:10px;">
        <label>Ánh xạ vào Mã trạng thái (1 - 10):</label><br/>
        <select id="etx-step-status" style="width:100%;padding:6px;margin-top:4px;">
          <option value="2">Mã 2 - Được tiếp nhận</option>
          <option value="3">Mã 3 - Không được tiếp nhận</option>
          <option value="4">Mã 4 - Đang xử lý</option>
          <option value="5">Mã 5 - Yêu cầu bổ sung</option>
          <option value="6">Mã 6 - Yêu cầu nghĩa vụ tài chính</option>
          <option value="7">Mã 7 - Yêu cầu rút hồ sơ</option>
          <option value="8">Mã 8 - Từ chối xử lý</option>
          <option value="9">Mã 9 - Đã xử lý xong</option>
          <option value="10">Mã 10 - Đã trả kết quả</option>
        </select>
      </div>
      <div>
        <strong>Điều kiện tiền kiểm 766:</strong><br/>
        <label><input type="checkbox" id="etx-chk-scan" /> Bắt buộc có tệp scan đầu vào</label><br/>
        <label><input type="checkbox" id="etx-chk-sign" /> Bắt buộc có kết quả ký số Lãnh đạo</label><br/>
        <label><input type="checkbox" id="etx-chk-supp" /> Chặn nếu bổ sung từ lần 2 trở đi</label>
      </div>
    </div>
  `;

  window.UIOverlay.createModalElement("Học thao tác: Gắn nhãn 10 Trạng thái", formHtml, [
    {
      text: "Hủy bỏ",
      className: "etx766-btn-secondary",
      onClick: (close) => close(),
    },
    {
      text: "Lưu bước này",
      className: "etx766-btn-primary",
      onClick: (close) => {
        saveRecordedStep(element, selector);
        close();
      },
    },
  ]);
}

function saveRecordedStep(element, selector) {
  const root = window.UIOverlay.ensureShadowRoot();
  const nameInput = root.querySelector("#etx-step-name");
  const statusSelect = root.querySelector("#etx-step-status");
  const chkScan = root.querySelector("#etx-chk-scan");
  const chkSign = root.querySelector("#etx-chk-sign");
  const chkSupp = root.querySelector("#etx-chk-supp");

  const step = {
    order: currentRecordedSteps.length + 1,
    actionName: nameInput ? nameInput.value : "Thao tác",
    statusCode: statusSelect ? parseInt(statusSelect.value, 10) : 2,
    selector: selector,
    requiresScan: chkScan ? chkScan.checked : false,
    requiresSignedResult: chkSign ? chkSign.checked : false,
    blockSecondSupplement: chkSupp ? chkSupp.checked : false,
  };
  currentRecordedSteps.push(step);
  currentRecordedProcedure.steps = currentRecordedSteps;
  chrome.runtime.sendMessage({
    action: "SAVE_WORKFLOW",
    workflow: currentRecordedProcedure,
  });
}

function generateSelector(el) {
  if (el.id) return `#${el.id}`;
  if (el.className && typeof el.className === "string") {
    const cls = el.className.trim().split(/\s+/)[0];
    if (cls) return `.${cls}`;
  }
  return el.tagName.toLowerCase();
}

function showRecordingBanner() {
  const root = window.UIOverlay.ensureShadowRoot();
  let banner = root.querySelector("#etx-recording-banner");
  if (!banner) {
    banner = document.createElement("div");
    banner.id = "etx-recording-banner";
    banner.style = "position:fixed;top:10px;left:50%;transform:translateX(-50%);background:#ef4444;color:#fff;padding:8px 16px;border-radius:20px;font-size:12px;font-weight:bold;z-index:9999999;box-shadow:0 4px 12px rgba(0,0,0,0.3);";
    banner.innerText = "🔴 ĐANG HỌC THAO TÁC CÁN BỘ - CLICK VÀO NÚT BẤM ĐỂ GẮN MÃ TRẠNG THÁI";
    root.appendChild(banner);
  }
}

function removeRecordingBanner() {
  const root = window.UIOverlay.ensureShadowRoot();
  const banner = root.querySelector("#etx-recording-banner");
  if (banner) banner.remove();
}

if (typeof window !== "undefined") {
  window.WorkflowRecorder = {
    startRecording,
    stopRecording,
  };
}
