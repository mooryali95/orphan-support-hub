// أدوات مشتركة بين البناء الذرّي (build-atomic.mjs) والخادم المحلّي (serve-worker.mjs)
// وسكربتات e2e: مكان الناتج، وعلامة اكتمال البناء، وعنوان الخادم المختار.
import { existsSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const OUTPUT = ".output";
/** علامةٌ يكتبها البناء الذرّي في آخر خطوة، فلا يُخدم بناءٌ نصف مكتوب. */
export const COMPLETE_MARK = ".build-complete";
/** الملفّ الذي يكتب فيه serve-worker عنوانه، وتقرؤه سكربتات e2e. */
export const URL_FILE = ".serve-worker.url";
export const DEFAULT_PORT = 4173;

/** مجلّد بناءٍ مؤقّت بجانب .output (نفس نظام الملفّات، فالنقل rename ذرّي). */
export const tempOutput = (root, id = process.pid) => join(root, `.output.tmp-${id}`);

/**
 * ينقل البناء المؤقّت مكان .output: القديم يُنقل جانباً ثم الجديد مكانه ثم يُحذف
 * القديم، فلا لحظة يُحذف فيها .output بينما الجديد لم يكتمل.
 */
export function swapOutput(root, tmp, id = process.pid) {
  const out = join(root, OUTPUT);
  if (!existsSync(join(tmp, "server", "index.mjs")))
    throw new Error(`build-atomic: ${tmp} has no server/index.mjs`);
  writeFileSync(join(tmp, COMPLETE_MARK), new Date().toISOString());
  const old = join(root, `.output.old-${id}`);
  rmSync(old, { recursive: true, force: true });
  if (existsSync(out)) renameSync(out, old);
  renameSync(tmp, out);
  rmSync(old, { recursive: true, force: true });
}

/** حال البناء: "missing" بلا خادم، "partial" بلا علامة اكتمال، "ok". */
export function outputState(root) {
  const out = join(root, OUTPUT);
  if (!existsSync(join(out, "server", "index.mjs"))) return "missing";
  return existsSync(join(out, COMPLETE_MARK)) ? "ok" : "partial";
}

/** بصمة البناء الحاليّ: تتغيّر حين يُستبدل .output أو يُعاد كتابة مدخل الخادم. */
export function outputStamp(root) {
  try {
    const s = statSync(join(root, OUTPUT, "server", "index.mjs"));
    return `${s.ino}:${s.mtimeMs}`;
  } catch {
    return null;
  }
}

/** المنفذ المطلوب من PORT أو الافتراضيّ، ومعه هل طُلب صراحةً. */
export function requestedPort(env = process.env) {
  const n = Number(env.PORT);
  return env.PORT && Number.isInteger(n) && n > 0 && n < 65536
    ? { port: n, explicit: true }
    : { port: DEFAULT_PORT, explicit: false };
}

/** عنوان الخادم لسكربتات e2e: BASE_URL، ثم PORT، ثم ملفّ serve-worker، ثم 4173. */
export function baseUrl(env = process.env, cwd = process.cwd()) {
  if (env.BASE_URL) return env.BASE_URL;
  const req = requestedPort(env);
  if (req.explicit) return `http://127.0.0.1:${req.port}`;
  try {
    const u = readFileSync(join(cwd, URL_FILE), "utf8").trim();
    if (/^https?:\/\/[^\s]+$/.test(u)) return u;
  } catch {
    /* لا خادم كتب عنوانه */
  }
  return `http://127.0.0.1:${DEFAULT_PORT}`;
}
