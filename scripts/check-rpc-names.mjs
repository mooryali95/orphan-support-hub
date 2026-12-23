#!/usr/bin/env node
/**
 * كلّ نداءٍ لدالّة قاعدةٍ في src يسمّي دالّةً موجودة، وبأسماء مُعاملاتها هي.
 *
 *   DATABASE_URL=postgres://…/قاعدة_بُنيت_من_الهجرات node scripts/check-rpc-names.mjs
 *
 * PostgREST يختار الدالّة بأسماء مُعاملاتها: اسمٌ واحد مخالف يُرجع PGRST202 في البثّ وحده، والاختبار
 * الذي يحاكي النداء يحمل الخطأ نفسه فينجح (هكذا بقي دخول الندوة معطّلاً). فالمرجع هنا قاعدةٌ
 * طُبّقت عليها الهجرات، لا محاكاة. يُنادى من scripts/db-test.sh حين تتوفّر الحزم.
 */
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";

const DB = process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/postgres";
const ROOT = process.argv[2] ?? "src";

/** اسم الدالّة ← أشكالها: كلّ أسماء مُعاملاتها، وما لا قيمة افتراضية له منها. */
const known = new Map();
const rows = execFileSync(
  "psql",
  [
    DB,
    "-XqAt",
    "-F",
    "\t",
    "-v",
    "ON_ERROR_STOP=1",
    "-c",
    `SELECT p.proname, p.pronargs, p.pronargdefaults, COALESCE(array_to_string(p.proargnames[1:p.pronargs], ','), '')
       FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.prokind = 'f'`,
  ],
  { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
);
for (const line of rows.split("\n").filter(Boolean)) {
  const [name, args, defaults, list] = line.split("\t");
  const names = list ? list.split(",") : [];
  if (!known.has(name)) known.set(name, []);
  known.get(name).push({ names, required: names.slice(0, Number(args) - Number(defaults)) });
}
if (known.size < 100) {
  console.error(`  ✗ القاعدة لا تحمل الهجرات (${known.size} دالّة)`);
  process.exit(1);
}

const files = readdirSync(ROOT, { recursive: true })
  .map((f) => join(ROOT, String(f)))
  .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) && !/\.d\.ts$/.test(f));

/** ما يحمله حرفٌ أو شرطٌ بين حرفين: `ok ? "a" : "b"`. */
function literals(node) {
  if (!node) return [];
  if (ts.isStringLiteralLike(node)) return [node.text];
  if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node))
    return literals(node.expression);
  if (ts.isConditionalExpression(node))
    return [...literals(node.whenTrue), ...literals(node.whenFalse)];
  return [];
}

/** أسماء مفاتيح كائنٍ حرفيّ. `open`: فيه ما لا يُعرف من النصّ، فلا يُحكم بما ينقص. */
function keysOf(node, scope) {
  if (!node) return { keys: [], open: false };
  if (
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isSatisfiesExpression(node)
  )
    return keysOf(node.expression, scope);
  if (ts.isIdentifier(node)) {
    const found = scope.get(node.text);
    return found ? keysOf(found, new Map()) : null;
  }
  if (ts.isConditionalExpression(node)) {
    const a = keysOf(node.whenTrue, scope);
    const b = keysOf(node.whenFalse, scope);
    return a && b ? { keys: [...new Set([...a.keys, ...b.keys])], open: true } : null;
  }
  if (!ts.isObjectLiteralExpression(node)) return null;
  const keys = [];
  let open = false;
  for (const p of node.properties) {
    if (ts.isSpreadAssignment(p)) {
      const inner = keysOf(p.expression, scope);
      if (inner) keys.push(...inner.keys);
      open = true;
    } else if (p.name && (ts.isIdentifier(p.name) || ts.isStringLiteralLike(p.name))) {
      keys.push(p.name.text);
    } else open = true;
  }
  return { keys, open };
}

const problems = [];
const names = new Set();
let checked = 0;
let unread = 0;
for (const file of files) {
  const text = readFileSync(file, "utf8");
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const scope = new Map();
  const collect = (n) => {
    if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.initializer)
      scope.set(n.name.text, n.initializer);
    ts.forEachChild(n, collect);
  };
  collect(source);
  const visit = (n) => {
    if (ts.isCallExpression(n)) {
      const callee = ts.isPropertyAccessExpression(n.expression)
        ? n.expression.name.text
        : ts.isIdentifier(n.expression)
          ? n.expression.text
          : "";
      // `db.rpc("fn", {…})`، و`callRpc(client, "fn", {…})`، و`call(db, "fn", {…})`: الاسم أوّل حرفٍ بين الأوّلين.
      const at = n.arguments.slice(0, 2).findIndex((a) => literals(a).length > 0);
      const said = at < 0 ? [] : literals(n.arguments[at]);
      const isRpc = /rpc$/i.test(callee);
      const where = `${file}:${source.getLineAndCharacterOfPosition(n.getStart()).line + 1}`;
      for (const fn of said) {
        const arg = n.arguments[at + 1];
        const given = keysOf(arg, scope);
        // غلافٌ باسمٍ آخر (`call(db, "fn", {…})`): يُعرف بمُعاملات القاعدة، وكلّها تبدأ بشرطةٍ سفلية.
        if (!isRpc && !(given?.keys.length && given.keys.every((k) => k.startsWith("_")))) continue;
        if (!known.has(fn)) {
          problems.push(`${where}  ${fn}: لا دالّة بهذا الاسم`);
          continue;
        }
        names.add(fn);
        if (!given) {
          unread += 1;
          continue;
        }
        checked += 1;
        const fits = known
          .get(fn)
          .some(
            (o) =>
              given.keys.every((k) => o.names.includes(k)) &&
              (given.open || o.required.every((k) => given.keys.includes(k))),
          );
        if (!fits)
          problems.push(
            `${where}  ${fn}(${given.keys.join(", ")}): القاعدة تعرف ${known
              .get(fn)
              .map((o) => `(${o.names.join(", ")})`)
              .join(" أو ")}`,
          );
      }
    }
    ts.forEachChild(n, visit);
  };
  visit(source);
}

for (const p of problems) console.error(`  ✗ ${p}`);
if (names.size < 200) {
  console.error(`  ✗ قُرئ ${names.size} اسماً فقط: تغيّر شكل النداءات ولم يعد هذا الفحص يراها`);
  process.exit(1);
}
if (problems.length) process.exit(1);
console.log(
  `  ✓ ${names.size} دالّة في ${checked} نداءً بأسماء مُعاملاتها كما في القاعدة (${unread} تُبنى معاملاتُه في مكانٍ آخر)`,
);
