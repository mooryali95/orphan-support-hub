// تحميل أدوات المتصفّح (playwright وaxe-core وpngjs وpixelmatch) لسكربتات e2e.
// هي خارج package.json عمداً: تُبحث في NODE_PATH ثم $RUNNER_TEMP/e2e ثم المشروع،
// وإن غابت يخرج السكربت برمز 2 ورسالةٍ تذكر أمر التركيب، فلا يمرّ CI صامتاً.
//
//   node scripts/e2e-deps.mjs playwright axe-core   # فحصٌ مسبق في CI
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { dirname, join, delimiter } from "node:path";

export const PINNED = {
  playwright: "1.63.0",
  "axe-core": "4.10.2",
  pngjs: "7.0.0",
  pixelmatch: "5.3.0",
};

/** أماكن البحث بالترتيب، بلا تكرار. */
export function searchPaths(env = process.env, cwd = process.cwd()) {
  const out = [
    ...(env.NODE_PATH ? env.NODE_PATH.split(delimiter) : []),
    ...(env.RUNNER_TEMP ? [join(env.RUNNER_TEMP, "e2e", "node_modules")] : []),
    join(cwd, "node_modules"),
  ].filter(Boolean);
  return [...new Set(out)];
}

/** أمر التركيب الذي يحلّ الغياب. */
export const installHint = (names) =>
  `npm install --prefix "$RUNNER_TEMP/e2e" --no-save --no-package-lock ${names
    .map((n) => `${n}@${PINNED[n] ?? "latest"}`)
    .join(" ")} && export NODE_PATH="$RUNNER_TEMP/e2e/node_modules"`;

const req = createRequire(import.meta.url);

/** يحلّ مسار وحدةٍ من أماكن البحث، أو يرمي خطأً واضحاً. */
export function resolveDep(name, env = process.env, cwd = process.cwd()) {
  try {
    return req.resolve(name, { paths: searchPaths(env, cwd) });
  } catch {
    const err = new Error(`e2e: الوحدة «${name}» غير مركّبة. ركّبها: ${installHint([name])}`);
    err.code = "E2E_DEP_MISSING";
    throw err;
  }
}

/** نصّ axe.min.js بجانب مدخل الحزمة (axe-core بلا exports). */
export const axeSource = (env) =>
  readFileSync(join(dirname(resolveDep("axe-core", env)), "axe.min.js"), "utf8");

/** يحمّل الوحدات أو ينهي العملية برمز 2. */
export function requireDeps(names, env = process.env) {
  const missing = names.filter((n) => {
    try {
      resolveDep(n, env);
      return false;
    } catch {
      return true;
    }
  });
  if (missing.length) {
    console.error(`✗ e2e: وحدات غائبة: ${missing.join(", ")}\n  ${installHint(missing)}`);
    process.exit(2);
  }
  return Object.fromEntries(names.map((n) => [n, req(resolveDep(n, env))]));
}

if (process.argv[1]?.endsWith("e2e-deps.mjs")) {
  const names = process.argv.slice(2);
  requireDeps(names.length ? names : Object.keys(PINNED));
  console.log(`✓ e2e: ${names.join(", ") || "كلّ الأدوات"}`);
}
