#!/usr/bin/env node
// بناءٌ ذرّي: `vite build` يكتب في مجلّدٍ مؤقّت (KH_BUILD_OUT، يقرؤه vite.config.ts)
// ثم يُنقل مكان .output بـ rename، فلا يرى serve-worker الشغّال بناءً محذوفاً أو
// نصف مكتوب (كان بناءٌ متزامن يحذف .output فتعيد /try و/hall خطأ 500).
//
//   npm run build            # = node scripts/build-atomic.mjs [وسائط vite]
import { spawnSync } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { swapOutput, tempOutput } from "./build-output.mjs";

const root = resolve(".");
const tmp = tempOutput(root);
rmSync(tmp, { recursive: true, force: true });
const r = spawnSync("npx", ["vite", "build", ...process.argv.slice(2)], {
  stdio: "inherit",
  env: { ...process.env, KH_BUILD_OUT: tmp },
});
if (r.status !== 0) {
  rmSync(tmp, { recursive: true, force: true });
  process.exit(r.status ?? 1);
}
// بيئة Lovable تفرض مكان الناتج بنفسها فلا يُنشأ المؤقّت: لا شيء ننقله.
if (!existsSync(tmp)) process.exit(0);
swapOutput(root, tmp);
console.log("build-atomic: .output swapped in atomically");
