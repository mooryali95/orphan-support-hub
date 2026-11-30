#!/usr/bin/env node
// npm run e2e:deps: يركّب أدوات المتصفّح بالإصدارات المثبّتة في e2e-deps.mjs (PINNED)
// خارج package.json، ثم متصفّح chromium من نسخة playwright نفسها، فلا يُنزَّل متصفّحٌ
// لا يطابق ما تفحصه السكربتات. المكان: $RUNNER_TEMP/e2e في CI، وإلا .e2e في المشروع.
//
//   npm run e2e:deps && export NODE_PATH="$PWD/.e2e/node_modules"
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { PINNED } from "./e2e-deps.mjs";

/** مكان التركيب. */
export const e2ePrefix = (env = process.env, cwd = process.cwd()) =>
  env.RUNNER_TEMP ? join(env.RUNNER_TEMP, "e2e") : resolve(cwd, ".e2e");

/** وسائط npm install: كلّ حزمةٍ بإصدارها المثبّت حرفياً. */
export const installArgs = (prefix) => [
  "install",
  "--prefix",
  prefix,
  "--no-save",
  "--no-package-lock",
  ...Object.entries(PINNED).map(([n, v]) => `${n}@${v}`),
];

/** الحزم الغائبة أو المخالفة لإصدارها المثبّت. */
export function mismatched(prefix) {
  return Object.entries(PINNED).filter(([n, v]) => {
    const p = join(prefix, "node_modules", n, "package.json");
    if (!existsSync(p)) return true;
    return JSON.parse(readFileSync(p, "utf8")).version !== v;
  });
}

const isMain = import.meta.url === `file://${process.argv[1]}`;
if (isMain) {
  const prefix = e2ePrefix();
  if (mismatched(prefix).length) {
    const r = spawnSync("npm", installArgs(prefix), { stdio: "inherit" });
    if (r.status !== 0) process.exit(r.status ?? 1);
  }
  const bad = mismatched(prefix);
  if (bad.length) {
    console.error(`e2e:deps: version mismatch: ${bad.map(([n, v]) => `${n}@${v}`).join(", ")}`);
    process.exit(1);
  }
  // المتصفّح من CLI النسخة المثبّتة لا من npx (الذي قد يجلب playwright أحدث).
  const cli = join(prefix, "node_modules", "playwright", "cli.js");
  const withDeps = process.env.CI ? ["--with-deps"] : [];
  const r = spawnSync(process.execPath, [cli, "install", ...withDeps, "chromium"], {
    stdio: "inherit",
  });
  if (r.status !== 0) process.exit(r.status ?? 1);
  console.log(`e2e:deps ready. export NODE_PATH="${join(prefix, "node_modules")}"`);
}
