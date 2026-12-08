#!/usr/bin/env node
// يولّد خريطة نقاط «أثري» (درجة «الدول») من Natural Earth (world-atlas 50m)، وقت البناء فقط:
//   - public/geo/athari-dots.svg: نقاط اليابسة بإسقاط Equal Earth على شبكةٍ سداسية منتظمة في
//     المستوى المُسقَط (كلّ صفٍّ ثانٍ يُزاح نصف خطوة)، مسارٌ واحد `m dx 0 h0` بلون currentColor،
//     بلا القارة القطبية الجنوبية. يُجلب كسولاً عند فتح الدرجة، فلا يدخل حزمة الصفحة.
//   - src/data/athari-anchors.ts: مرسى مُسقَط (viewBox 1000×500) لكلّ رمز في WAMY_PRESENCE، على
//     أكبر جزءٍ يابس من الدولة لا على مركزها الهندسي، فلا تقع النقطة في البحر.
//
//   node scripts/gen-athari-dots.mjs           يكتب الملفّين
//   node scripts/gen-athari-dots.mjs --check   يفشل إن اختلفا عن المولَّد أو تجاوزت الخريطة 15KB gzip
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { gzipSync } from "node:zlib";
import { feature } from "topojson-client";
import { geoArea, geoCentroid, geoContains, geoEqualEarth } from "d3-geo";

const require = createRequire(import.meta.url);
const atlas = (f) => JSON.parse(readFileSync(require.resolve(`world-atlas/${f}`), "utf8"));
const check = process.argv.includes("--check");

const W = 1000;
const H = 500;
/** grid step in viewBox units (about 1.5° at the equator) */
const STEP = 5;
const GZIP_CAP = 15 * 1024;

// رمز الدولة ← رقم ISO 3166-1 في world-atlas (أو اسمه حيث لا رقم)، كما في gen-hall-geo.mjs.
const ISO = {
  SA: "682",
  TD: "148",
  NE: "562",
  SD: "729",
  KE: "404",
  DJ: "262",
  SN: "686",
  GN: "324",
  MR: "478",
  EG: "818",
  NG: "566",
  KG: "417",
  TH: "764",
  CM: "120",
  ML: "466",
  ID: "360",
  BD: "050",
  BA: "070",
  BR: "076",
  PS: "275",
  AL: "008",
  MK: "807",
  ET: "231",
  TZ: "834",
  RW: "646",
  CI: "384",
  SO: "706",
  YE: "887",
  PH: "608",
  IQ: "368",
  ZA: "710",
  MY: "458",
  TJ: "762",
  UG: "800",
  LK: "144",
  PK: "586",
  XK: null,
};
const NAME = { XK: ["Kosovo"], PS: ["Palestine"], SO: ["Somaliland"] };

const presence = [
  ...readFileSync("src/data/wamy-presence.ts", "utf8").matchAll(/code: "([A-Z]{2})"/g),
].map((m) => m[1]);
for (const c of presence) if (!(c in ISO)) throw new Error(`no ISO number for ${c}`);

const landTopo = atlas("land-50m.json");
const land = feature(landTopo, landTopo.objects.land);
// the inhabited band only: Antarctica is dropped
const band = {
  type: "MultiPoint",
  coordinates: [
    [-180, -58],
    [180, -58],
    [-180, 84],
    [180, 84],
    [0, -58],
    [0, 84],
    [-180, 0],
    [180, 0],
  ],
};
const proj = geoEqualEarth().fitExtent(
  [
    [6, 6],
    [W - 6, H - 6],
  ],
  band,
);

const r1 = (n) => Math.round(n * 10) / 10;

// land dots on a hexagonal grid in projected space
const rows = [];
for (let row = 0, y = STEP / 2; y < H; row++, y += STEP * 0.866) {
  const pts = [];
  for (let x = row % 2 ? STEP : STEP / 2; x < W; x += STEP) {
    const ll = proj.invert([x, y]);
    if (!ll || !Number.isFinite(ll[0]) || ll[1] < -58) continue;
    // the inverse holds only inside the sphere's outline
    const back = proj(ll);
    if (!back || Math.hypot(back[0] - x, back[1] - y) > 0.5) continue;
    if (geoContains(land, ll)) pts.push(r1(x));
  }
  if (pts.length) rows.push({ y: r1(y), pts });
}
let d = "";
let count = 0;
for (const { y, pts } of rows) {
  d += `M${pts[0]} ${y}h0`;
  for (let i = 1; i < pts.length; i++) d += `m${r1(pts[i] - pts[i - 1])} 0h0`;
  count += pts.length;
}
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}"><path d="${d}" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/></svg>\n`;

// anchors: the largest land part of each country, its centroid when inside, else the nearest inside point
const ct = atlas("countries-50m.json");
const all = feature(ct, ct.objects.countries).features;
const anchors = {};
for (const code of presence) {
  const feats = all.filter(
    (f) => (ISO[code] && f.id === ISO[code]) || (NAME[code] ?? []).includes(f.properties.name),
  );
  if (!feats.length) throw new Error(`no shape for ${code}`);
  const polys = [];
  for (const f of feats)
    (f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates).forEach(
      (p) => polys.push({ type: "Polygon", coordinates: p }),
    );
  polys.sort((a, b) => geoArea(b) - geoArea(a));
  const main = polys[0];
  let ll = geoCentroid(main);
  if (!geoContains(main, ll)) {
    let best = null;
    for (let lat = Math.floor(ll[1]) - 12; lat <= ll[1] + 12; lat += 0.25)
      for (let lon = Math.floor(ll[0]) - 12; lon <= ll[0] + 12; lon += 0.25) {
        const dd = Math.hypot(lat - ll[1], lon - ll[0]);
        if (best && dd >= best.dd) continue;
        if (geoContains(main, [lon, lat])) best = { dd, ll: [lon, lat] };
      }
    if (!best) throw new Error(`no inside point for ${code}`);
    ll = best.ll;
  }
  const [x, y] = proj(ll);
  anchors[code] = [r1(x), r1(y)];
}

const ts = `// مولَّد بـ scripts/gen-athari-dots.mjs من Natural Earth (world-atlas 50m) — لا يُعدَّل يدوياً.
/** viewBox of public/geo/athari-dots.svg (Equal Earth, no Antarctica) */
export const ATHARI_VIEWBOX = { w: ${W}, h: ${H} } as const;

/** a projected anchor (x, y) per country code in WAMY_PRESENCE, on its largest land part */
export const ATHARI_ANCHORS: Readonly<Record<string, readonly [number, number]>> = {
${Object.entries(anchors)
  .map(([c, [x, y]]) => `  ${c}: [${x}, ${y}],`)
  .join("\n")}
};
`;

const gz = gzipSync(svg).length;
if (gz > GZIP_CAP) throw new Error(`athari-dots.svg is ${gz}B gzip, over ${GZIP_CAP}B`);
const files = { "public/geo/athari-dots.svg": svg, "src/data/athari-anchors.ts": ts };
if (check) {
  let bad = 0;
  for (const [f, body] of Object.entries(files)) {
    let cur = "";
    try {
      cur = readFileSync(f, "utf8");
    } catch {
      /* missing counts as different */
    }
    if (cur !== body) {
      console.error(`✗ ${f} differs from the generator; run node scripts/gen-athari-dots.mjs`);
      bad++;
    }
  }
  if (bad) process.exit(1);
  console.log(`✓ athari dots and anchors up to date (${count} dots, ${gz}B gzip)`);
} else {
  for (const [f, body] of Object.entries(files)) writeFileSync(f, body);
  console.log(`✓ ${count} land dots, ${gz}B gzip, ${Object.keys(anchors).length} anchors`);
}
