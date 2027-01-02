import puppeteer from "puppeteer-core";

const url = process.argv[2] || "http://127.0.0.1:8765/index.html?autoplay=1&players=8&rounds=10&seed=1990";
const chrome = process.env.CHROME || "/usr/bin/google-chrome";

const browser = await puppeteer.launch({
  executablePath: chrome,
  headless: "new",
  args: ["--no-sandbox", "--use-gl=angle", "--enable-webgl", "--ignore-gpu-blocklist"],
});
const page = await browser.newPage();
const errors = [];
page.on("pageerror", (err) => errors.push(String(err)));
page.on("console", (msg) => {
  if (msg.type() === "error" && !msg.text().includes("favicon")) errors.push(msg.text());
});
await page.setViewport({ width: 1440, height: 900 });
await page.goto(url, { waitUntil: "networkidle0", timeout: 30000 });
const start = Date.now();
let last = null;
while (Date.now() - start < 180000) {
  last = await page.evaluate(() => window.__twe || null);
  if (last && (last.matchOver || last.screen === "score" || (last.round >= 2 && last.turn >= 1))) break;
  await new Promise((r) => setTimeout(r, 250));
}
await page.screenshot({ path: "/tmp/twe-2027-play.png" });
console.log(JSON.stringify({ last, errors, ms: Date.now() - start }, null, 2));
await browser.close();
if (errors.length) process.exit(1);
if (!last || last.round < 1) process.exit(1);
