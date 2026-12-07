#!/usr/bin/env node
// SEC2: حزمة المتصفح لا تحمل مفتاح الصلاحية العليا ولا اسم سرٍّ خادمي.
// يمرّ على ناتج البناء الموجّه للمتصفح (.output/public وdist/client إن وُجد)،
// ويفشل برمز 1 عند:
//   - JWT دوره service_role (يُفكّ الجزء الأوسط ويُقرأ role)،
//   - مفتاح Supabase سرّي حقيقي (sb_secret_ ثم 20 حرفاً فأكثر؛ البادئة وحدها في مكتبة supabase-js مقبولة)،
//   - النص service_role أو SUPABASE_SERVICE_ROLE أو client.server،
//   - اسم أيّ متغيّر سرّي يقرؤه الخادم (process.env.X حيث X سرّي) — ظهوره يعني تسرّب شيفرة خادمية.
//
//   node scripts/check-client-secrets.mjs [مجلّد…]
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const roots = process.argv.slice(2).length
  ? process.argv.slice(2)
  : [".output/public", "dist/client"].filter((d) => existsSync(d));
if (!roots.length) {
  console.error("check-client-secrets: no client build output found (run the build first)");
  process.exit(1);
}

const SECRET_NAME = /(SECRET|SERVICE_ROLE|_API_KEY|SIGNING_KEY|PRIVATE_KEY|PASSWORD)/;
/** أسماء الأسرار: الثابتة وما تقرؤه الشيفرة الخادمية من process.env. */
function secretNames() {
  const names = new Set([
    "SUPABASE_SERVICE_ROLE_KEY",
    "SUPABASE_SERVICE_ROLE",
    "PAYMENTS_FAKE_SECRET",
    "COMMS_EMAIL_WEBHOOK_SECRET",
    "COMMS_INBOUND_WEBHOOK_SECRET",
    "COMMS_CAPTCHA_SECRET",
    "LOVABLE_CRON_SECRET",
  ]);
  const walkSrc = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) walkSrc(p);
      else if (/\.(ts|tsx|mjs|js)$/.test(e.name))
        for (const m of readFileSync(p, "utf8").matchAll(/process\.env(?:\.|\[["'])([A-Z0-9_]+)/g))
          if (SECRET_NAME.test(m[1])) names.add(m[1]);
    }
  };
  if (existsSync("src")) walkSrc("src");
  return [...names];
}

const NAMES = secretNames();
const LITERALS = ["service_role", "SUPABASE_SERVICE_ROLE", "client.server", ...NAMES];
const JWT = /eyJ[A-Za-z0-9_-]{8,}\.(eyJ[A-Za-z0-9_-]{8,})\.[A-Za-z0-9_-]{8,}/g;
const SB_SECRET = /sb_secret_[A-Za-z0-9_-]{20,}/g;

function* files(d) {
  for (const e of readdirSync(d)) {
    const p = join(d, e);
    if (statSync(p).isDirectory()) yield* files(p);
    else if (/\.(m?js|css|html|json|map|txt|webmanifest)$/.test(e)) yield p;
  }
}

const hits = [];
let scanned = 0;
for (const root of roots)
  for (const f of files(root)) {
    scanned++;
    const text = readFileSync(f, "utf8");
    const where = relative(".", f);
    for (const lit of LITERALS) if (text.includes(lit)) hits.push(`${where}: contains "${lit}"`);
    if (SB_SECRET.test(text)) hits.push(`${where}: contains a Supabase secret key`);
    SB_SECRET.lastIndex = 0;
    for (const m of text.matchAll(JWT)) {
      try {
        const payload = JSON.parse(Buffer.from(m[1], "base64url").toString("utf8"));
        if (payload?.role === "service_role") hits.push(`${where}: service_role JWT`);
      } catch {
        /* ليس JWT صالحاً */
      }
    }
  }

if (hits.length) {
  console.error(`✗ check-client-secrets: ${hits.length} finding(s) in the client bundle`);
  for (const h of hits) console.error("  " + h);
  process.exit(1);
}
console.log(
  `✓ check-client-secrets: ${scanned} client files clean (${NAMES.length} secret names, service_role JWTs, sb_secret_ keys)`,
);
