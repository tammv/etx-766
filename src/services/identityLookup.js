// Trợ lý 766 tính bước tra cứu ngay khi cán bộ bấm nhãn "Tra cứu thông tin".
// Các nút tra cứu khác vẫn cần phản hồi rõ ràng hoặc xác nhận của cán bộ.
// Không lưu hay gửi thông tin định danh hoặc nội dung thông báo của công dân.
(() => {
  const LOOKUP_CONTROL = "label.control-label";
  const ACTION = "button,a,[role='button'],[role='menuitem'],[role='tab'],.btn,.ant-btn," +
    "input[type='button'],input[type='submit'],input[type='image'],[onclick],[tabindex='0'][title]";
  const NOTICE = "[role='status'],[role='alert'],[aria-live],.ant-message-notice,.ant-notification-notice," +
    ".el-message,.el-notification,.toast,.alert,.swal2-popup,.p-toast,.mat-snack-bar-container";
  const FIELD = "[data-identity-result],.identity-result,.lookup-result,.ant-tag,.el-tag,.badge,.status," +
    "[id*='ketquatracuu' i],[id*='ketquadanhTinh' i]";
  const IGNORE = "script,style,template,textarea,nav,aside,[hidden],[aria-hidden='true']," +
    "[contenteditable='true'],#etx766-shadow-host,.etx766-row-guide";
  const WAIT_MS = 30000;
  const SUBJECT = /\b(?:dan cu|cong dan|danh tinh|dinh danh dien tu|csdl *qg(?:dc)?|vneid)\b/;
  const LOOKUP = /\b(?:tra cuu|truy van|kiem tra|xac thuc|xac minh|doi chieu|khai thac|lay (?:thong tin|du lieu)|tim kiem)\b/;
  const OTHER = /\b(?:thanh toan|nop phi|dang nhap|dang xuat|ky so|tra cuu ho so|ma so thue|bao hiem|doanh nghiep)\b/;
  const NEGATIVE = /\b(?:that bai|khong (?:thanh cong|tim thay|co (?:du lieu|thong tin|ket qua)|ton tai|(?:trung )?khop|dung|hop le|chinh xac|the|ket noi|xac thuc duoc)|sai lech|chua khop|loi|het thoi gian|qua thoi gian|tu choi|bao tri|gian doan)\b/;
  const VERIFIED = /\b(?:danh tinh(?: so)? (?:hop le|da (?:duoc )?(?:xac thuc|xac nhan|xac minh))|da (?:xac nhan|xac thuc|xac minh) (?:danh tinh|thong tin (?:cong dan|dan cu)))\b/;
  const MATCHED = /\b(?:thong tin|du lieu)(?: cong dan| dan cu)? (?:da )?(?:trung )?khop\b/;
  const SHORT_RESULT = /^(?:(?:thong bao|ket qua|loi) )?(?:(?:tra cuu|xac thuc|doi chieu)(?: thong tin| du lieu)? (?:thanh cong|khong thanh cong|that bai)|khong (?:tim thay|co) (?:thong tin|du lieu|ket qua)|thong tin (?:khong |da )?(?:trung )?khop)$/;

  function normalize(value) {
    return String(value || "").toLowerCase().normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d")
      .replace(/[^a-z0-9]+/g, " ").trim();
  }

  function isLookupLabel(value) {
    const s = normalize(value);
    if (!s || s.length > 120 || OTHER.test(s) || NEGATIVE.test(s) || VERIFIED.test(s) ||
        /^(?:da|chua|dang) |thanh cong/.test(s)) return false;
    return (LOOKUP.test(s) && SUBJECT.test(s)) ||
      /^(?:tra cuu (?:thong tin|du lieu khai thac|csdl)|khai thac csdl|(?:csdl(?: *qg)?|co so du lieu quoc gia)(?: ve)? dan cu)$/.test(s);
  }

  // Các câu ngắn thiếu chủ thể chỉ có nghĩa khi vừa có thao tác tra cứu.
  function classifyResult(value, allowShort) {
    const s = normalize(value);
    if (!s || s.length > 280 || OTHER.test(s)) return "";
    if (!SUBJECT.test(s) && !(allowShort && (SHORT_RESULT.test(s) ||
        (/^(?:tra cuu|xac thuc|doi chieu)\b/.test(s) && NEGATIVE.test(s))))) return "";
    if (NEGATIVE.test(s)) return "failed";
    if (/\b(?:chua|khong|dang|neu|khi|huong dan|vui long|hay bam|can phai|se)\b/.test(s)) return "";
    if (VERIFIED.test(s) || MATCHED.test(s) || (LOOKUP.test(s) && /\bthanh cong\b/.test(s))) return "success";
    return "";
  }

  function visible(el) {
    if (!el?.isConnected || el.closest(IGNORE) || !el.getClientRects().length) return false;
    const style = getComputedStyle(el);
    return style.visibility !== "hidden" && style.opacity !== "0";
  }

  function lookupLabel(el) {
    if (!el || el.matches(":disabled,[aria-disabled='true']")) return "";
    const icon = el.querySelector("[title],[aria-label],img[alt]");
    const labels = [el.getAttribute("aria-label"), el.getAttribute("title"), el.getAttribute("data-original-title"),
      el.tagName === "INPUT" ? el.value : el.textContent, el.alt, icon?.getAttribute("title"),
      icon?.getAttribute("aria-label"), icon?.alt];
    const label = labels.find(isLookupLabel);
    return label && visible(el) ? normalize(label) : "";
  }

  function isLookupControl(el) {
    return el?.matches(LOOKUP_CONTROL) && !el.control &&
      normalize(el.textContent) === "tra cuu thong tin" &&
      !el.closest("[disabled],[aria-disabled='true']") && visible(el);
  }

  function findButton(root = document) {
    return Array.from(root.querySelectorAll(LOOKUP_CONTROL)).find(isLookupControl) ||
      Array.from(root.querySelectorAll(ACTION)).find(lookupLabel) || null;
  }

  const notes = {
    idle: "Chưa tra cứu. Chọn “Kiểm tra danh tính số” hoặc “Tra cứu CSDL dân cư”.",
    clicked: "Đã bấm “Tra cứu thông tin”.",
    pending: "Đang chờ kết quả tra cứu dân cư…",
    failed: "Tra cứu chưa thành công. Kiểm tra thông tin và thử lại.",
    timeout: "Chưa đọc được kết quả. Kiểm tra trên Một cửa hoặc tra cứu lại.",
    success: "Tra cứu thành công trên Một cửa.",
    manual: "Cán bộ đã xác nhận kết quả tra cứu.",
  };
  let state = null;
  let observer = null;
  let timer = null;
  let callbacks = {};

  function stopWaiting() {
    observer?.disconnect();
    observer = null;
    clearTimeout(timer);
    timer = null;
  }

  function reset() {
    stopWaiting();
    state = null;
  }

  function current() {
    const { root, code } = window.DossierContext.getIdentityScope();
    const route = window.location.href;
    if (!state || state.code !== code || (!code && (state.route !== route || state.root !== root))) {
      const firstView = !state || (!state.code && state.phase === "idle") ||
        (state.root !== root && root !== document.body);
      reset();
      state = { code, root, route, phase: "idle", source: "", firstView };
    }
    state.root = root;
    if (code && state.phase === "idle") {
      const source = callbacks.restore?.(code);
      if (source === "lookup_click" || source === "page" || source === "manual") {
        state.phase = source === "lookup_click" ? "clicked" : "success";
        state.source = source;
      }
    }
    return state;
  }

  function finish(phase, source = "") {
    stopWaiting();
    state.phase = phase;
    state.source = source;
    state.previous = null;
    if (source && state.code) callbacks.save?.(state.code, source);
    callbacks.refresh?.();
  }

  // Chỉ xét phần tử thực sự hiển thị. Đọc cả thông báo để giữ cả từ phủ định
  // ngay cả khi "không" và "thành công" nằm trong hai thẻ khác nhau.
  function readResult(node, pending) {
    let el = node.nodeType === 1 ? node : node.parentElement;
    if (!el || el.closest(ACTION + ",tr,[role='row']") || el.closest(IGNORE)) return "";
    const notice = el.closest(NOTICE);
    if (notice && !pending && !el.matches(FIELD)) return "";
    if (!state.root.contains(el) && !notice && !el.closest("[role='dialog']")) return "";
    el = notice || el.closest(FIELD) || el;
    if (el.querySelector("tr,[role='row'],button,input,[role='button']") && !notice) return "";
    if (!el.textContent || el.textContent.length > 600 || !visible(el)) return "";
    const text = el.innerText || "";
    const otherCode = window.DossierExtractor.cleanDossierText(text);
    if (otherCode && otherCode !== state.code) return "";
    return classifyResult(text, pending && state.allowShort);
  }

  function handleChanges(mutations) {
    if (state?.phase !== "pending") return;
    const attempt = state;
    const candidates = new Set();
    for (const change of mutations) {
      if (change.type === "childList") {
        change.addedNodes.forEach((n) => candidates.add(n));
      } else if (change.type === "characterData") {
        candidates.add(change.target);
      } else if (change.target.matches(NOTICE + "," + FIELD) && !attempt.previous.has(change.target)) {
        // Đổi màu hoặc hiệu ứng trên thông báo cũ không phải là kết quả mới.
        candidates.add(change.target);
      }
    }
    let result = "";
    for (const node of candidates) {
      const signal = readResult(node, true);
      if (signal) result = signal;
      if (result === "failed") break;
    }
    if (result && current() === attempt) finish(result, result === "success" ? "page" : "");
  }

  function begin(el) {
    // Bắt cả lần bấm vào chữ hoặc biểu tượng con. Dừng theo dõi phản hồi cũ
    // để thông báo đến muộn không làm mất lượt bấm vừa ghi nhận.
    const control = el.closest(LOOKUP_CONTROL);
    if (isLookupControl(control)) {
      const s = current();
      if (s.root.contains(control) && s.phase !== "clicked" && s.phase !== "success") {
        finish("clicked", "lookup_click");
      }
      return true;
    }
    const button = el.closest(ACTION);
    const label = lookupLabel(button);
    if (!label) {
      // Một thao tác khác có thể sinh thông báo ngắn giống với kết quả dân cư.
      if (button && state?.phase === "pending") state.allowShort = false;
      return false;
    }
    const attempt = current();
    if (!attempt.root.contains(button) || attempt.phase === "clicked") return true;
    stopWaiting();
    attempt.allowShort = SUBJECT.test(label);
    attempt.previous = new WeakSet(Array.from(document.querySelectorAll(NOTICE + "," + FIELD)).filter(visible));
    attempt.firstView = false;
    attempt.phase = "pending";
    attempt.source = "";
    observer = new MutationObserver(handleChanges);
    observer.observe(document.body, {
      childList: true, subtree: true, characterData: true, attributes: true,
      attributeFilter: ["hidden", "aria-hidden", "style", "class"],
    });
    timer = setTimeout(() => {
      if (current() === attempt && attempt.phase === "pending") finish("timeout");
    }, WAIT_MS);
    callbacks.refresh?.();
    return true;
  }

  function status() {
    const s = current();
    if (s.firstView && s.code && s.phase === "idle") {
      s.firstView = false;
      // Khi mở hồ sơ đã có kết quả, chỉ đọc trạng thái nội tuyến chỉ đích danh dân cư.
      const signals = Array.from(s.root.querySelectorAll(FIELD), (field) => readResult(field, false));
      if (signals.includes("failed")) finish("failed");
      else if (signals.includes("success")) finish("success", "page");
    }
    const done = s.phase === "clicked" || (s.phase === "success" && Boolean(s.code));
    const unbound = s.phase === "success" && !s.code;
    const btnIdentity = done ? null : findButton(s.root);
    const note = s.phase === "idle" && isLookupControl(btnIdentity)
      ? "Bấm “Tra cứu thông tin” để ghi nhận bước này."
      : notes[s.source === "manual" ? "manual" : s.phase];
    return {
      code: s.code, phase: unbound ? "timeout" : s.phase, source: s.source, done,
      note: unbound ? "Đã thấy kết quả. Cần xác định mã hồ sơ trước khi ghi nhận." :
        s.code ? note : note + " Chưa xác định mã hồ sơ để lưu.",
      btnIdentity,
      canConfirm: Boolean(s.code && (s.phase === "idle" || s.phase === "timeout")),
    };
  }

  function confirm(code) {
    const s = status();
    if (!s.canConfirm || s.code !== code) return false;
    finish("success", "manual");
    return true;
  }

  window.IdentityLookup = {
    configure: (opts) => { callbacks = opts; },
    isLookupLabel, classifyResult, findButton, begin, status, confirm, reset,
  };
})();
