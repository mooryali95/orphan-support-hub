// خادم الاختبار لكلّ سكربت متصفّح: يعيد استعمال خادمٍ سليم على BASE_URL إن وُجد،
// وإلّا يشغّل serve-worker بنفسه على أوّل منفذٍ حرّ ويفحص صحّته قبل البدء، فلا
// يسقط test:visual حين يكون المنفذ محجوزاً (EADDRINUSE) ولا يقرأ بناءً قديماً.
import { spawn } from "node:child_process";
import { createServer } from "node:net";

import { baseUrl } from "./build-output.mjs";

export const DEFAULT_BASE = "http://127.0.0.1:4173";

/** هل يجيب الخادم على / بحالةٍ أقلّ من 500؟ */
export async function healthy(base, fetchFn = fetch) {
  try {
    const res = await fetchFn(new URL("/", base), { signal: AbortSignal.timeout(5000) });
    return res.status < 500;
  } catch {
    return false;
  }
}

/** أوّل منفذٍ حرّ بدءاً من `from`. */
export function freePort(from = 4173, tries = 20) {
  return new Promise((resolve, reject) => {
    const attempt = (p, left) => {
      const s = createServer();
      s.once("error", () =>
        left > 0 ? attempt(p + 1, left - 1) : reject(new Error("no free port")),
      );
      s.listen(p, "127.0.0.1", () => s.close(() => resolve(p)));
    };
    attempt(from, tries);
  });
}

/** { base, stop }: خادمٌ قائم سليم، أو خادمٌ جديد ننتظر صحّته ستّين ثانية. */
export async function ensureServer(env = process.env) {
  const wanted = env.BASE_URL ?? baseUrl(env);
  if (await healthy(wanted)) return { base: wanted, stop: () => {} };
  if (env.BASE_URL && new URL(wanted).hostname !== "127.0.0.1")
    throw new Error(`BASE_URL لا يجيب: ${wanted}`);
  const port = await freePort(Number(new URL(wanted).port || 4173));
  const child = spawn(process.execPath, ["scripts/serve-worker.mjs"], {
    env: { ...env, PORT: String(port) },
    stdio: ["ignore", "inherit", "inherit"],
  });
  const base = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 60000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`serve-worker خرج (${child.exitCode})`);
    if (await healthy(base)) return { base, stop: () => child.kill() };
    await new Promise((r) => setTimeout(r, 500));
  }
  child.kill();
  throw new Error(`serve-worker لم يجب على ${base}`);
}

/**
 * حارس الأنماط المتأخّرة: صفحةٌ بلا ورقة أنماطٍ مطبّقة تُرسم بخطّ المتصفّح
 * الافتراضي. يأخذ قياساتٍ من الصفحة ويعيد سبب الفشل أو null.
 */
export function unstyledReason(m) {
  if (!m.sheets) return "لا ورقة أنماط محمّلة";
  if (!m.rules) return "ورقة الأنماط فارغة أو لم تُطبَّق";
  const font = m.font.trim().toLowerCase();
  if (font === "serif" || /^"?times/.test(font)) return `خطّ المتصفّح الافتراضي (${m.font})`;
  return null;
}

/** يُقيَّم في الصفحة: عدد الأوراق والقواعد وخطّ الجسم. */
export const STYLE_PROBE = () => {
  let rules = 0;
  for (const s of document.styleSheets) {
    try {
      rules += s.cssRules.length;
    } catch {
      rules += 1;
    }
  }
  return {
    sheets: document.styleSheets.length,
    rules,
    font: getComputedStyle(document.body).fontFamily,
  };
};
