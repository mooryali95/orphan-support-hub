#!/usr/bin/env node
// ميزانية الصفحات: JS وCSS المنزّلان مضغوطين (gzip) في أوّل زيارة لكلّ صفحة
// ثابتة في شجرة المسارات، بالقياس نفسه في e2e-vision (٣٨٨KB). لا يُرفع الحدّ أبداً.
// صفحات الرؤية بوّابةٌ في e2e-vision. وهنا بوّابةٌ للصفحات في GATED (PERF-ALL): تجاوز
// إحداها يخرج بواحد. وبقيّة الصفحات تقريرٌ ما لم يُطلب PAGE_BUDGET_STRICT=1.
// يكتب page-budget.json.
//
//   npm run build && npm run e2e:deps && NODE_PATH=.e2e/node_modules node scripts/page-budget.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { requireDeps } from "./e2e-deps.mjs";
import { ensureServer } from "./e2e-server.mjs";
import { settle, startWatchdog, withTimeouts } from "./e2e-guard.mjs";

startWatchdog("page-budget", 20);

const BUDGET_KB = 388;
// استثناءٌ قائم في e2e-vision للرابط القديم. أمّا /hall فبوّابةٌ بالميزانية العامّة: صفحتها الأولى
// ملصقٌ ثابت، وthree.js والمشهد لا يُحمَّلان إلّا عند نيّة الدخول.
const PAGE_BUDGET_KB = { "/vision/hall": 600 };
// بوّابة (PERF-ALL، السبرنت 8): الصفحات العامّة الأربع، وصفحات التجربة التي نزلت تحت الحدّ.
// صفحات التجربة كلّها نزلت تحت الحدّ (الإدارة والدولة والرحلة آخرها)؛ أيّ صفحةٍ جديدة تُضاف هنا
// (docs/product/quality-backlog.ar.md).
export const GATED = new Set([
  "/",
  "/support",
  "/ask",
  "/organizations",
  "/hall",
  "/try",
  "/try/account",
  "/try/admin",
  "/try/board",
  "/try/ask",
  "/try/cycle",
  "/try/country",
  "/try/decider",
  "/try/guardian",
  "/try/protection",
  "/try/accountant",
  "/try/impact",
  "/try/office",
  "/try/journey",
  "/try/org",
  "/try/pay",
  "/try/pay/return",
  "/try/settings/notifications",
  "/try/statement",
  "/try/supervisor",
  "/try/support",
  "/try/workspaces",
]);

const tree = readFileSync("src/routeTree.gen.ts", "utf8");
const pages = [...new Set([...tree.matchAll(/fullPath: '([^']*)'/g)].map((m) => m[1]))]
  .filter((p) => !p.includes("$") && !/^\/(api|lovable)\//.test(p) && !/\.(txt|xml)$/.test(p))
  .map((p) => (p.length > 1 ? p.replace(/\/$/, "") : p))
  .filter((p, i, a) => a.indexOf(p) === i)
  .sort();

const { chromium } = requireDeps(["playwright"]).playwright;
const server = await ensureServer();
const browser = await chromium.launch();
const rows = [];
for (const path of pages) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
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
  let note = "";
  try {
    await page.goto(server.base + path, { waitUntil: "load" });
    await settle(page).catch(() => (note = "no main landmark"));
    for (let t = Date.now(); Date.now() - last < 500 && Date.now() - t < 15_000;)
      await new Promise((r) => setTimeout(r, 100));
  } catch (e) {
    note = String(e.message).split("\n")[0].slice(0, 80);
  }
  const kb = Math.round((await Promise.all(sizes)).reduce((a, b) => a + b, 0) / 1024);
  const limit = PAGE_BUDGET_KB[path] ?? BUDGET_KB;
  rows.push({
    path,
    kb,
    limit,
    over: kb > limit,
    gated: GATED.has(path),
    vision: /^\/(vision|hall)/.test(path),
    note,
  });
  console.log(
    `  ${kb > limit ? "✗" : "·"} ${path}: ${kb}KB gzip (≤ ${limit})${GATED.has(path) ? " [gate]" : ""}${note ? ` — ${note}` : ""}`,
  );
  await ctx.close();
}
await browser.close();
server.stop?.();
writeFileSync("page-budget.json", JSON.stringify(rows, null, 2) + "\n");
const over = rows.filter((r) => r.over);
console.log(
  `\n${over.length} of ${rows.length} pages over budget${over.length ? ": " + over.map((r) => `${r.path} ${r.kb}KB`).join(", ") : ""}`,
);
const gatedOver = over.filter((r) => r.gated);
if (gatedOver.length) {
  console.log(`gate failed: ${gatedOver.map((r) => `${r.path} ${r.kb}KB`).join(", ")}`);
  process.exit(1);
}
// صفحةٌ في البوّابة لم تُقَس (تغيّر مسارها) تُسقط البوّابة بدل أن تمرّ صامتة.
const missing = [...GATED].filter((p) => !rows.some((r) => r.path === p));
if (missing.length) {
  console.log(`gate failed: not measured ${missing.join(", ")}`);
  process.exit(1);
}
if (process.env.PAGE_BUDGET_STRICT === "1" && over.length) process.exit(1);
process.exit(0);
