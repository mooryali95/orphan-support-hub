#!/usr/bin/env node
// تصدير علامة كهاتين بكل المقاسات من مصدرٍ واحد: public/brand/mark.svg
//   bun scripts/brand-mark-export.mjs
// يكتب: أيقونات التطبيق والمتصفح، صورة المشاركة، شعار البريد، وحزمة public/brand/mark/
// (SVG ملوّن وأبيض وأحادي، وPNG شفاف حتى 4096px). يحتاج Playwright فقط.
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");
const brand = JSON.parse(readFileSync("src/config/brand.json", "utf8"));
const svg = readFileSync("public/brand/mark.svg", "utf8");
const inner = svg.replace(/^<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");
const VB = "-102 -102 220 204";
const recolor = (c) => inner.replace(/fill="#[0-9A-Fa-f]{6}"/g, `fill="${c}"`);
const LOGO = "#6B1F30";
const PAPER = "#FCFAF8";
const GOLD = "#A88443";
const font = readFileSync("src/assets/fonts/plex-700-ar.woff2").toString("base64");

const variants = {
  "kahatayn-mark.svg": inner,
  "kahatayn-mark-white.svg": recolor("#FFFFFF"),
  "kahatayn-mark-black.svg": recolor("#000000"),
};
for (const [f, body] of Object.entries(variants))
  writeFileSync(
    `public/brand/mark/${f}`,
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${VB}">${body}</svg>\n`,
  );

const browser = await chromium.launch();
async function shot(path, w, h, html, transparent = false) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  await page.setContent(
    `<html><head><style>@font-face{font-family:P;src:url(data:font/woff2;base64,${font})}html,body{margin:0;width:${w}px;height:${h}px;overflow:hidden;background:${transparent ? "transparent" : PAPER}}</style></head><body>${html}</body></html>`,
  );
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path, omitBackground: transparent });
  await page.close();
  console.log("✓", path);
}
const mark = (body, style) => `<svg viewBox="${VB}" style="${style}">${body}</svg>`;
const centred = (w, h, frac, body = inner) =>
  `<div style="display:flex;align-items:center;justify-content:center;width:${w}px;height:${h}px">${mark(body, `width:${Math.round(w * frac)}px`)}</div>`;

for (const s of [192, 512]) await shot(`public/brand/app-${s}.png`, s, s, centred(s, s, 0.66));
await shot("public/favicon.png", 64, 64, centred(64, 64, 1), true);
await shot(
  "public/brand/og-image.png",
  1200,
  630,
  `${centred(1200, 618, 0.19)}<div style="height:12px;background:${GOLD}"></div>`,
);
for (const s of [512, 1024, 2048, 4096]) {
  await shot(
    `public/brand/mark/kahatayn-mark-${s}.png`,
    s,
    Math.round((s * 204) / 220),
    centred(s, Math.round((s * 204) / 220), 1),
    true,
  );
}
await shot(
  "public/brand/mark/kahatayn-mark-white-2048.png",
  2048,
  1899,
  centred(2048, 1899, 1, recolor("#FFFFFF")),
  true,
);
await shot("public/brand/mark/kahatayn-app-icon-1024.png", 1024, 1024, centred(1024, 1024, 0.66));
const lockup = (color, body) =>
  `<div style="display:flex;align-items:center;gap:${color ? 14 : 28}px;direction:rtl;height:100%;padding:0 12px">${body}<span style="font-family:P;font-weight:700;font-size:46px;line-height:1;color:${color};white-space:nowrap">${brand.name}</span></div>`;
await shot(
  "public/brand/email-logo-white.png",
  420,
  90,
  lockup("#fff", mark(recolor("#FFFFFF"), "height:64px")),
  true,
);
await shot(
  "public/brand/mark/kahatayn-lockup.png",
  2400,
  760,
  `<div style="transform:scale(5.6);transform-origin:top right;width:420px;height:90px;margin-inline-start:auto;margin-top:110px">${lockup(LOGO, mark(inner, "height:64px"))}</div>`,
  true,
);
await browser.close();
// kahatayn-lockup.png يُقصّ إلى حدوده بعد التصدير (هامش 80px) يدوياً أو بأي أداة صور.
