#!/usr/bin/env node
// وزن بوّابات ما بعد الدخول (A2.11): JS وCSS مضغوطين (gzip) في أوّل فتح، بجلساتٍ وهميّة وخادمٍ
// وهميّ (e2e-transfers-mock.mjs)، فلا قاعدة ولا حساب. هذه الصفحات فوق ٣٨٨KB منذ قبل القياس،
// فالبوّابة نسبيّة: لا تفتح صفحةٌ أثقل ممّا في scripts/signed-budget.json إلا بمقدار SLACK_KB. ما
// يزيد الوزن قصداً يُكتب بـ--write ويُراجَع في الفرق. اللوحات التي لا يجيبها الخادم الوهميّ
// تُرسم بحالة التعذّر، فالرقم مقارنةٌ بين بناءين لا وزن يوم عملٍ كامل.
//
//   npm run build && npm run e2e:deps && NODE_PATH=.e2e/node_modules node scripts/signed-budget.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { requireDeps } from "./e2e-deps.mjs";
import { startWatchdog, withTimeouts } from "./e2e-guard.mjs";
import { ensureServer } from "./e2e-server.mjs";
import { openAs, serverFnNames, World } from "./e2e-transfers-mock.mjs";

startWatchdog("signed-budget", 5);
const FILE = "scripts/signed-budget.json";
const SLACK_KB = 3;
/** من يفتحها، وما ينتظره القياس حتى تكتمل. */
const PAGES = [
  ["/dashboard", "owner", "h1"],
  ["/admin", "approver", "h1"],
  ["/admin?tab=transfers", "approver", "[data-transfer-board]"],
  ["/country-data", "entry", "[data-team-transfers]"],
  ["/org", "owner", "[data-transfer-state=ready]"],
];

const { chromium } = requireDeps(["playwright"]).playwright;
const server = await ensureServer();
const names = serverFnNames();
const browser = await chromium.launch();
const kb = {};
for (const [path, who, ready] of PAGES) {
  const ctx = await openAs(browser, {
    base: server.base,
    names,
    world: new World({ stage: "settings" }),
    who,
    lang: "ar",
    viewport: { width: 390, height: 844 },
  });
  const page = withTimeouts(await ctx.newPage());
  const sizes = [];
  let last = Date.now();
  page.on("response", (r) => {
    if (!/\.(js|css)$/.test(new URL(r.url()).pathname)) return;
    last = Date.now();
    sizes.push(
      r.body().then(
        (b) => gzipSync(b).length,
        () => 0,
      ),
    );
  });
  await page.goto(server.base + path, { waitUntil: "load" });
  await page.locator(ready).first().waitFor();
  for (let t = Date.now(); Date.now() - last < 700 && Date.now() - t < 15_000;)
    await new Promise((r) => setTimeout(r, 100));
  kb[path] = Math.round((await Promise.all(sizes)).reduce((a, b) => a + b, 0) / 1024);
  await ctx.close();
}
await browser.close();
server.stop?.();
if (process.argv.includes("--write")) writeFileSync(FILE, JSON.stringify(kb, null, 2) + "\n");
const before = JSON.parse(readFileSync(FILE, "utf8"));
const over = [];
for (const [path, n] of Object.entries(kb)) {
  const was = before[path];
  const bad = was === undefined || n > was + SLACK_KB;
  if (bad) over.push(`${path} ${n}KB (was ${was})`);
  console.log(`  ${bad ? "✗" : "·"} ${path}: ${n}KB gzip (baseline ${was} + ${SLACK_KB})`);
}
if (over.length) {
  console.log(`signed pages heavier than their baseline: ${over.join(", ")}`);
  process.exit(1);
}
console.log("signed-budget ok");
process.exit(0);
