// Nạp mã nguồn extension (script thường, không phải module) vào sandbox Node để test.
// chrome.storage.local được giả lập trong bộ nhớ; fetch giả lập do từng test truyền vào.
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.join(__dirname, "..", "..");

function createChromeMock(initial = {}) {
  const store = JSON.parse(JSON.stringify(initial));
  const listeners = [];
  const noopEvent = { addListener: () => {} };
  const local = {
    async get(keys) {
      const list = Array.isArray(keys) ? keys : [keys];
      const out = {};
      list.forEach((k) => {
        if (store[k] !== undefined) out[k] = JSON.parse(JSON.stringify(store[k]));
      });
      return out;
    },
    async set(obj) {
      Object.entries(obj).forEach(([k, v]) => {
        store[k] = JSON.parse(JSON.stringify(v));
      });
    },
    async remove(k) {
      delete store[k];
    },
  };
  return {
    store,
    chrome: {
      storage: { local, onChanged: noopEvent },
      runtime: {
        id: "test",
        onMessage: { addListener: (fn) => listeners.push(fn) },
        onInstalled: noopEvent,
        onStartup: noopEvent,
        lastError: null,
      },
      alarms: { create: () => {}, onAlarm: noopEvent },
    },
  };
}

/** Nạp background (constants + dossierEngine + background) như service worker. */
function loadBackground({ storage = {}, fetchImpl } = {}) {
  const { chrome, store } = createChromeMock(storage);
  const sandbox = {
    chrome,
    console,
    Date,
    Math,
    JSON,
    Promise,
    setTimeout,
    clearTimeout,
    URL,
    fetch: fetchImpl || (async () => ({ ok: true, status: 200, json: async () => ({}) })),
  };
  sandbox.self = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.importScripts = () => {};
  vm.createContext(sandbox);
  for (const f of ["src/utils/constants.js", "src/background/dossierEngine.js", "src/background/background.js"]) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), sandbox, { filename: f });
  }
  return { ctx: sandbox, store };
}

/** Nạp dịch vụ phía trang (dossierExtractor / dossierContext) với window/document tối thiểu. */
function loadPageServices({ bodyText = "", href = "https://motcua.danang.gov.vn/ho-so" } = {}) {
  const document = {
    title: "",
    body: { innerText: bodyText },
    querySelectorAll: () => [],
    querySelector: () => null,
    addEventListener: () => {},
  };
  const window = {
    location: { href, pathname: "/ho-so", search: "", hostname: "motcua.danang.gov.vn" },
    getSelection: () => null,
  };
  const sandbox = { window, document, console, Date, Math, JSON, sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} } };
  vm.createContext(sandbox);
  for (const f of ["src/services/dossierExtractor.js", "src/services/dossierContext.js"]) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), sandbox, { filename: f });
  }
  return { window, document, sandbox };
}

module.exports = { loadBackground, loadPageServices, ROOT };
