// Thử hai gói cài đặt với hồ sơ trình duyệt mới và trang Một cửa giả lập trên máy.
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const puppeteer = require("puppeteer-core");
const { version } = require("../manifest.json");

const server = http.createServer((req, res) => {
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
  res.end(`<!doctype html><meta charset="utf-8"><h2>Thành phần hồ sơ</h2>
    <button id="other">Kiểm tra danh tính số</button>
    <label class="control-label" id="tax">Tra cứu thông tin thuế</label>
    <label class="control-label" for="search">Tra cứu thông tin</label><input id="search">
    <div id="target"><label class="control-label">Tra cứu thông tin</label></div>
    <label class="control-label"><span id="inner"> TRA CỨU  THÔNG TIN </span></label>
    <button id="receive">Tiếp nhận hồ sơ</button><div role="alert"></div>`);
});

// Tạo quy trình và đọc hàng đợi chỉ trong bản sao tạm của gói kiểm thử.
const seed = `
  chrome.runtime.sendMessage({action: "SAVE_WORKFLOW", workflow: {
    procedureCode: "2.000992", servicePath: "/ho-so",
    steps: [{targetText: "Tra cứu thông tin", statusCode: 2}]
  }});
  const showQueue = (queue) => { document.documentElement.dataset.queue = JSON.stringify(queue || []); };
  chrome.storage.onChanged.addListener((changes) => {
    if (changes.ETX_766_EVENT_QUEUE) showQueue(changes.ETX_766_EVENT_QUEUE.newValue);
  });
  chrome.storage.local.get("ETX_766_EVENT_QUEUE", (s) => showQueue(s.ETX_766_EVENT_QUEUE));
`;

async function check(browser) {
  const page = await browser.newPage();
  page.setDefaultTimeout(6000);
  const idle = "Bấm “Tra cứu thông tin” để ghi nhận bước này.";
  const clicked = "Đã bấm “Tra cứu thông tin”.";
  const wait = (text) => page.waitForFunction((t) => document.getElementById("etx766-shadow-host")
    ?.shadowRoot?.querySelector("#etx766-kpi-checklist")?.innerText.includes(t), {}, text);
  async function open(code, expected = idle) {
    await page.goto("http://127.0.0.1:" + server.address().port + "/ho-so?id=" + code);
    await wait(expected);
  }
  async function events(min = 0) {
    await page.waitForFunction((n) => {
      const queue = document.documentElement.dataset.queue;
      return queue && JSON.parse(queue).length >= n;
    }, {}, min);
    return page.evaluate(() => JSON.parse(document.documentElement.dataset.queue));
  }
  const a = "H17.107-261230-922001";
  const b = "H17.107-261230-922002";
  await open(a);
  const locate = await page.evaluateHandle(() => document.getElementById("etx766-shadow-host")
    .shadowRoot.querySelector("#etx-btn-locate-identity"));
  await locate.asElement().click();
  assert.match(await page.$eval("#target label", (el) => el.style.outline), /solid/);
  await page.click("#tax");
  await page.click("label[for]");
  await page.$eval("#target label", (el) => el.click());
  await wait(idle);
  assert.equal((await events()).length, 0, "Nhãn khác và bấm tự động phải được bỏ qua");
  await page.click("#target label");
  await wait(clicked);
  assert.equal((await events()).length, 0, "Bấm tra cứu không tạo sự kiện tiếp nhận");
  await page.click("#target label");
  await open(a, clicked);
  await page.click("#receive");
  const first = await events(1);
  assert.equal(first.length, 1);
  assert.equal(first[0].csdlSource, "lookup_click");
  assert.equal(first[0].csdlChecked, true);
  assert.equal(first[0].dossierCode, a);
  await open(b);
  await page.click("#receive");
  await events(2);
  await page.click("#other");
  await wait("Đang chờ kết quả");
  await page.click("#inner");
  await wait(clicked);
  await page.evaluate(() => {
    document.querySelector("[role=alert]").textContent = "Tra cứu CSDL dân cư thất bại";
  });
  await page.click("#inner");
  await wait(clicked);
  await open(b, clicked);
  const all = await events(3);
  assert.deepEqual(all.map((e) => e.type), ["dossier_transition", "dossier_transition", "identity_lookup"]);
  assert.equal(all[1].csdlChecked, false);
  assert.equal(all[2].dossierCode, b);
  assert.equal(all[2].csdlSource, "lookup_click");
  await open("");
  await page.click("#target label");
  await wait(clicked);
  await open("H17.107-261230-922003");
  assert.equal((await events()).length, 3);
  console.log(await browser.version(), "OK nhận đúng nhãn, bấm lặp, đổi hồ sơ, trước và sau tiếp nhận");
}

async function run(engine) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "etx766-lookup-"));
  const ff = engine === "firefox";
  const zip = path.resolve(__dirname, "../..", "etx-766-" + (ff ? "firefox-test" : "chrome") + "-" + version + ".zip");
  let browser;
  try {
    execFileSync("python", ["-m", "zipfile", "-e", zip, tmp], { windowsHide: true });
    const file = path.join(tmp, "manifest.json");
    const manifest = JSON.parse(fs.readFileSync(file, "utf8"));
    manifest.content_scripts.push({ matches: ["http://127.0.0.1/*"], js: ["seed.js"] });
    fs.writeFileSync(file, JSON.stringify(manifest));
    fs.writeFileSync(path.join(tmp, "seed.js"), seed);
    browser = await puppeteer.launch({
      headless: true, browser: engine,
      ...(ff ? {
        executablePath: process.env.FIREFOX_EXE,
        extraPrefsFirefox: {
          "network.proxy.type": 1, "network.proxy.http": "127.0.0.1", "network.proxy.http_port": 1,
          "network.proxy.ssl": "127.0.0.1", "network.proxy.ssl_port": 1,
          "network.proxy.no_proxies_on": "localhost, 127.0.0.1",
        },
      } : {
        executablePath: process.env.CHROME_EXE, pipe: true, enableExtensions: [tmp],
        args: ["--disable-background-networking", "--no-proxy-server",
          "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"],
      }),
    });
    if (ff) {
      await browser.uninstallExtension(await browser.installExtension(zip));
      await browser.installExtension(tmp);
    } else {
      await browser.waitForTarget((t) => t.type() === "service_worker" && t.url().endsWith("background.js"));
    }
    await new Promise((resolve) => setTimeout(resolve, 650));
    await check(browser);
  } catch (e) {
    process.exitCode = 1;
    console.error(engine, e);
  } finally {
    if (browser) await browser.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
server.listen(0, "127.0.0.1", async () => {
  try {
    await Promise.all(["chrome", "firefox"].map(run));
  } finally {
    server.close();
  }
});
