#!/usr/bin/env node
// شاشات التحويل كلّها بأشخاصها، على خادمٍ وهميّ (e2e-transfers-mock.mjs) بلا قاعدة: الإعداد
// واعتماده، وكشف مزوّد الدفع، والقائمة وحجز سطرٍ منها وإعادتها، والاعتماد ثم التسجيل، ثم الجهة على
// هاتفها، والتأكيد، والمال العائد بخطوتين، حتى يُغلق التحويل. وفي الطريق ما يتعثّر عادةً: مسمّى يسجّل
// عمّن اعتمد، و«لم يُرسل» بعد الاعتماد، ومبلغٌ وصل على غير سعر المنصّة ثم ناقصاً، وأسرةٌ سُلّمت قبل أن يُقبل،
// ونصيبٌ عاد ناقصاً، ومالٌ وصل بعد أن اكتمل التحويل.
//
// في كلّ محطّة: لا تمرير جانبيّ، وعنوانٌ واحد للصفحة، وهدف لمسٍ ٤٤ على الأقلّ، ولا نصّ دون ١٣،
// وaxe بلا مخالفةٍ خطيرة في الشاشة. وبعد كلّ خطوةٍ يبقى التركيز في الشاشة ظاهراً لا في أوّل
// الصفحة. وكلّ رفضٍ يُقال بكلماتٍ من لغة الشاشة، لا برمزه.
//
//   node scripts/serve-worker.mjs &
//   NODE_PATH=.e2e/node_modules node scripts/e2e-transfers.mjs          # أو E2E_ONLY=ar:390
import { axeSource, requireDeps } from "./e2e-deps.mjs";
import { startWatchdog, withTimeouts } from "./e2e-guard.mjs";
import { checkOneH1 } from "./e2e-pages.mjs";
import { ensureServer } from "./e2e-server.mjs";
import { steady } from "./e2e-today-steady.mjs";
import { no, openAs, serverFnNames, today, World } from "./e2e-transfers-mock.mjs";

startWatchdog("e2e-transfers", 12);
const { chromium } = requireDeps(["playwright", "axe-core"]).playwright;
const AXE = axeSource();
const SHOTS = process.env.E2E_SHOTS;
const PLAN = (process.env.E2E_ONLY ?? "ar:390,en:390,ar:1280,en:1280")
  .split(",")
  .map((x) => x.split(":"))
  .map(([lang, w]) => ({ lang, vp: { width: Number(w), height: Number(w) < 768 ? 844 : 900 } }));
const HOME = {
  entry: "/country-data",
  confirmer: "/country-data",
  approver: "/admin?tab=transfers",
  second: "/admin?tab=transfers",
  owner: "/org",
};
const SCREEN = "[data-transfer-batches], [data-org-transfers]";
const failures = [];

/** ما يُفحص في الشاشة وحدها؛ بقيّة الصفحة لها فحوصها. */
function measure(sel) {
  const root = document.querySelector("[role=alertdialog]") ?? document.querySelector(sel);
  const seen = (el) => {
    const r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1 && el.checkVisibility({ checkOpacity: true });
  };
  const name = (el) =>
    `${el.tagName.toLowerCase()} "${(el.textContent || el.id).trim().slice(0, 40)}"`;
  const small = [];
  for (const el of root.querySelectorAll(
    "button, a[href], summary, select, input, [role=button]",
  )) {
    if (!seen(el)) continue;
    const box = /^(radio|checkbox)$/.test(el.type) ? (el.closest("label") ?? el) : el;
    const r = box.getBoundingClientRect();
    if (r.height < 43.5 || r.width < 43.5) small.push(`${name(box)} ${r.width}x${r.height}`);
  }
  const tiny = [...root.querySelectorAll("*")]
    .filter(
      (el) =>
        seen(el) &&
        [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) &&
        parseFloat(getComputedStyle(el).fontSize) < 13,
    )
    .map(name);
  // clientWidth لا innerWidth: هذا يتّسع مع الصفحة في محاكاة الهاتف فيُخفي ما نقيسه.
  return {
    over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    small,
    tiny,
  };
}

async function run(browser, base, names, { lang, vp }) {
  const tag = `${lang} ${vp.width}`;
  const bad = (where, what) => failures.push(`${tag} ${where}: ${what}`);
  const world = new World({ lang, kids: 7, stage: "officer" });
  const pages = {};
  let shots = 0;

  /** شخصٌ يفتح شاشته من جديد، كما لو دخل اليوم. */
  async function as(who) {
    if (!pages[who]) {
      const ctx = await openAs(browser, { base, names, world, who, lang, viewport: vp });
      const page = withTimeouts(await ctx.newPage());
      page.on("pageerror", (e) => bad(who, `page error ${String(e.message).slice(0, 160)}`));
      pages[who] = page;
    }
    const p = pages[who];
    await p.goto(base + HOME[who], { waitUntil: "load" });
    if (HOME[who] === "/country-data") {
      const fold = p.locator("[data-team-transfers]");
      await fold.waitFor();
      // مطويّةٌ إلا حين تنتظره خطوة: تُفتح وحدها.
      const door = p.locator("[data-transfer-door]");
      if (world.turns(who).data.length > 0) {
        await p.locator("[data-team-transfers][open]").waitFor();
        // القسم أسفل صفحةٍ طويلة: يدلّ عليه بابٌ في أوّلها، ويفتحه ولو طُوي.
        await door.waitFor();
        await fold.locator("> summary").click();
        await door.click();
        await p.locator("[data-team-transfers][open]").waitFor();
        if (!(await fold.locator("> summary").evaluate((x) => x === document.activeElement)))
          bad(who, "the door to the waiting step does not land on its section");
      } else {
        if (await door.count()) bad(who, "a door to a step that is not waiting");
        await fold.locator("> summary").click();
      }
    }
    await p.locator(SCREEN).first().waitFor();
    await p
      .locator("[data-transfer-board], [data-transfer-turns], [data-transfer-state=ready]")
      .first()
      .waitFor();
    return p;
  }

  /** محطّة: صورةٌ إن طُلبت، وكلّ الفحوص. */
  async function at(p, where) {
    await p.evaluate(() => new Promise((r) => setTimeout(r, 120)));
    const m = await p.evaluate(measure, SCREEN);
    if (m.over > 0) bad(where, `sideways scroll ${m.over}px`);
    for (const x of new Set(m.small)) bad(where, `target under 44px: ${x}`);
    for (const x of new Set(m.tiny)) bad(where, `text under 13px: ${x}`);
    const h1 = await checkOneH1(p, where);
    if (h1) bad(where, h1);
    if (!(await p.evaluate(() => "axe" in window))) await p.evaluate(AXE);
    const v = await p.evaluate(async (sel) => {
      const root = document.querySelector("[role=alertdialog]") ?? document.querySelector(sel);
      // شريط الموقع الثابت يغطّي طرف حقلٍ حيث وقف التمرير صدفةً: يُخفى ما هو خارج الشاشة المقيسة وحده.
      const bars = [...document.querySelectorAll("body *")].filter(
        (el) =>
          /fixed|sticky/.test(getComputedStyle(el).position) &&
          !el.contains(root) &&
          !root.contains(el),
      );
      // لا بإخفاء الظهور: لكلّ زرٍّ فيه انتقالٌ على خصائصه، فيبقى لإطارٍ يقرأ فيه axe الصفحة.
      for (const el of bars) el.style.display = "none";
      const res = await window.axe.run(root, {
        resultTypes: ["violations"],
        runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
        preload: false,
      });
      for (const el of bars) el.style.display = "";
      return res.violations
        .filter((x) => x.impact === "serious" || x.impact === "critical")
        .map((x) =>
          `${x.id} ${x.nodes[0]?.target} ${x.nodes[0]?.failureSummary ?? ""}`.slice(0, 260),
        );
    }, SCREEN);
    for (const x of v) bad(where, `axe ${x}`);
    if (SHOTS) {
      shots += 1;
      const file = `${SHOTS}/${lang}${vp.width}-${String(shots).padStart(2, "0")}-${where.replace(/\W+/g, "-")}.png`;
      if (await p.locator("[role=alertdialog]").count()) await p.screenshot({ path: file });
      else
        await p.locator(SCREEN).first().screenshot({
          path: file,
          animations: "disabled",
          style: ":where(.sticky, .fixed) { visibility: hidden !important }",
        });
    }
  }

  /** بعد خطوة: التركيز في الشاشة، وما عليه ظاهرٌ للعين. */
  async function focused(p, where, on) {
    const ok = await p
      .waitForFunction(
        ([sel, want]) => {
          const el = document.activeElement;
          if (!el || el === document.body || !el.closest(sel)) return false;
          if (want && !el.matches(want)) return false;
          const r = el.getBoundingClientRect();
          return r.bottom > 0 && r.top < innerHeight;
        },
        [SCREEN, on ?? null],
        { timeout: 5000 },
      )
      .then(() => true)
      .catch(() => false);
    if (!ok)
      bad(
        where,
        `focus lost, now on ${await p.evaluate(() => document.activeElement?.outerHTML.slice(0, 120))}`,
      );
  }

  /** رفضٌ ظاهر: جملتان على الأقلّ (ما حدث، وما يُفعل)، بلغة الشاشة، بلا رمزٍ خام. */
  async function refusal(p, where, code) {
    const box = p.locator(`[data-refusal="${code}"]`).first();
    await box.waitFor().catch(() => bad(where, `${code} is not shown`));
    if (!(await box.count())) return;
    const text = (await box.innerText()).trim();
    const arabic = /[\u0600-\u06ff]/.test(text.replaceAll(world.org, ""));
    if (text.includes("_") || (code.length > 6 && text.includes(code)))
      bad(where, `${code} shows its raw code: ${text}`);
    if (text.length < 25 || (await box.locator("p, span").count()) < 2)
      bad(where, `${code} does not say what to do next: ${text}`);
    if (arabic !== (lang === "ar")) bad(where, `${code} speaks the other language: ${text}`);
    if ((await box.getAttribute("role")) !== "alert") bad(where, `${code} is silent to a reader`);
  }
  /** ورقةٌ تُطبع: نصّها، ولا اسم طفلٍ فيها، والتركيز يعود إلى زرّها. */
  async function printed(p, button, name) {
    await p.evaluate(() => {
      window.__paper = "";
      window.print = () => {
        window.__paper = document.querySelector(".print-doc")?.textContent ?? "";
      };
    });
    await p.locator(button).click();
    await p.waitForFunction(() => window.__paper);
    const text = await p.evaluate(() => window.__paper);
    if (SHOTS) {
      await p.emulateMedia({ media: "print" });
      await p.screenshot({ path: `${SHOTS}/${lang}${vp.width}-${name}.png` });
      await p.emulateMedia({ media: "screen" });
    }
    await p.evaluate(() => window.dispatchEvent(new Event("afterprint")));
    for (const k of world.children)
      if (text.includes(k.name)) bad(name, `the paper names a child: ${k.name}`);
    await focused(p, `${name} printed`, button);
    return text;
  }
  const batch = (p, status) => p.locator(`[data-transfer-batch=${status}]`).waitFor();
  const next = (p, action) => p.locator(`[data-transfer-next=${action}]`).waitFor();
  const reason = async (p, hook, text, nth = 0) => {
    await p.locator(`[data-reason-step=${hook}]`).nth(nth).click();
    const form = p.locator(`[data-reason-form=${hook}]`);
    await form.locator("input").last().fill(text);
    return form;
  };
  const say = (ar, en) => (lang === "ar" ? ar : en);

  // ١) لا شيء بعد: ما يلزم أوّلاً، بترتيبه.
  let p = await as("approver");
  await p.locator("[data-transfer-setup=officer]").waitFor();
  await at(p, "nothing yet");
  world.officer = true;

  // ٢) الإعداد: يقترحه مدير، ويفعّله آخر.
  p = await as("approver");
  await p.locator("[data-transfer-setup=settings] button").click();
  await focused(p, "open settings");
  await p.locator("[data-new-setting]").click();
  const form = p.locator("[data-setting-form]");
  await form.locator("input[type=text], input:not([type])").first().fill("Rahma ****4821");
  await form.locator("button[type=submit]").click();
  await refusal(p, "propose with no people", "reason_required");
  await form.locator("[data-group=preparers] input").first().check();
  await form.locator("[data-group=approvers] input").first().check();
  await form.locator("[data-group=confirmers] input:not([disabled])").first().check();
  await at(p, "settings form");
  await form
    .locator("input")
    .last()
    .fill(say("أوّل إعدادٍ لهذه الدولة", "first setup for this country"));
  await form.locator("button[type=submit]").click();
  await p.locator("[data-setting=proposed]").waitFor();
  await focused(p, "setting proposed");
  p = await as("second");
  await p.locator("[data-transfer-setup=settings_wait] button").click();
  await p.locator("[data-setting=proposed]").waitFor();
  let f = await reason(p, "activate", say("قصير", "short"));
  await f.locator("button[type=submit]").click();
  await refusal(p, "activate with a short reason", "reason_required");
  await f.locator("input").last().fill(say("راجعت الحساب والأسماء", "checked account and people"));
  await f.locator("button[type=submit]").click();
  await refusal(p, "activate without knowing the people", "people_unknown");
  await f.locator("[data-people-known]").check();
  await f.locator("button[type=submit]").click();
  await p.locator("[data-setting=active]").waitFor();
  if (!/Test second/.test(await p.locator("[data-activated-by]").innerText()))
    bad("setting active", "it does not say who activated it");
  await focused(p, "setting activated");
  await at(p, "setting active");

  // ٣) كشف مزوّد الدفع: عيّنةٌ تقرأ ولا تحفظ، ثم الحفظ.
  p = await as("entry");
  await p.locator("[data-transfer-setup=statement] button").click();
  const csv = (rows, head = "payment_ref,currency,gross,fee,net,settled_on,payout_ref") => ({
    name: "statement.csv",
    mimeType: "text/csv",
    buffer: Buffer.from([head, ...rows].join("\n")),
  });
  const file = p.locator("[data-settlement-import] input[type=file]");
  await file.setInputFiles(csv(["pay-1,USD"], "payment_ref,currency,name"));
  await refusal(p, "statement with another column", "bad_columns");
  const rows = [1, 2, 3, 4, 5, 6].map((n) => `pay-${n},USD,50.00,1.50,48.50,${today},po-9`);
  await file.setInputFiles(csv([...rows, `xpay-7,USD,40.00,1.50,38.50,${today},po-9`]));
  await p.locator("[data-checked]").waitFor();
  if (world.children.some((k) => k.settled)) bad("statement", "the first reading already saved");
  await at(p, "statement checked");
  await p.locator("[data-save-csv]").click();
  await p.locator("[data-prepare]").waitFor();
  await focused(p, "statement saved");

  // ٤) القائمة: تُجهَّز وتُرسل، ويُحجز سطرٌ فتعود، ثم تُجهَّز بدونه.
  await at(p, "ready to prepare");
  await p.locator("[data-prepare]").click();
  await batch(p, "draft");
  await focused(p, "prepared");
  await at(p, "draft");
  await p.locator("[data-transfer-next=submit] button").click();
  await batch(p, "submitted");
  await focused(p, "submitted", "#transfer-next");
  // المعتمد يفتح لوحته لا لسان التحويلات: يجد خطوته في أوّل «اليوم».
  await pages.approver.goto(`${base}/admin`, { waitUntil: "load" });
  await pages.approver.locator("[data-transfer-door]").click();
  await pages.approver.locator("[data-transfer-turns] button").waitFor();
  p = await as("approver");
  await p.locator("[data-transfer-turns] button").click();
  await next(p, "authorise");
  await at(p, "to authorise");
  f = await reason(p, "hold", say("ننتظر جواب الجهة", "waiting for the organization"), 5);
  await f.locator("button[type=submit]").click();
  await next(p, "send_back");
  await focused(p, "line held");
  await at(p, "a line changed");
  f = await reason(p, "return", say("حُجز سطرٌ منها", "one line is on hold"));
  await f.locator("button[type=submit]").click();
  await batch(p, "draft");
  await focused(p, "sent back");
  p = await as("entry");
  await p.locator("[data-transfer-turns] button").click();
  await p
    .locator("[data-transfer-next=submit] button, [data-transfer-next=refresh] button")
    .click();
  await p.locator("[data-transfer-batch=submitted], [data-transfer-next=submit]").first().waitFor();
  if (await p.locator("[data-transfer-next=submit]").count()) {
    await focused(p, "prepared again", "#transfer-next");
    if (vp.width < 768) await everyRefusal(p);
    await p.locator("[data-transfer-next=submit] button").click();
  }
  await batch(p, "submitted");

  // ٥) الاعتماد: السؤال الأخير قبله، ثم قائمةٌ للبنك بلا اسم طفل.
  p = await as("approver");
  await p.locator("[data-transfer-turns] button").click();
  await p.locator("[data-transfer-next=authorise] button").first().click();
  await p.locator("[role=alertdialog]").waitFor();
  await at(p, "last question");
  await p.locator("[role=alertdialog] button").first().click();
  await p.locator("[role=alertdialog]").waitFor({ state: "detached" });
  if (world.batch.status !== "submitted") bad("last question", "«not now» still authorised it");
  await p.locator("[data-transfer-next=authorise] button").first().click();
  await p.locator("[role=alertdialog] button").last().click();
  await batch(p, "authorised");
  await focused(p, "authorised", "#transfer-next");
  await at(p, "at the bank");
  const list = await printed(p, "[data-print-bank]", "bank-list");
  for (const l of world.batch.lines)
    if (!list.includes(`LK-${1040 + l.kid.n}`)) bad("bank list", `line ${l.line_no} is missing`);
  if (!list.includes("250.00")) bad("bank list", "the total is missing");

  // ٦) التسجيل. من اعتمد لم يعد مشرفاً: يسجّله مسمّى آخر، ولا بدّ أن يقول لماذا.
  world.gone = true;
  p = await as("second");
  await p.locator("[data-transfer-turns] button").click();
  await next(p, "record_for");
  if (await p.locator("[data-print-bank]").count())
    bad("record for another", "it tells them to make the bank transfer again");
  const record = p.locator("[data-record-form]");
  await at(p, "record for another");
  await record.locator("input:not([type=date])").nth(0).fill("FT2612345");
  await record.locator("input:not([type=date])").nth(1).fill("250");
  await record.locator("button[type=submit]").click();
  await refusal(p, "record for another, no reason", "reason_required");
  // وقال إن المال لم يخرج: يُسأل من اعتمد قبل أن يُعتمد ثانيةً.
  world.gone = false;
  p = await as("second");
  await p.locator("[data-open-batch]").first().click();
  await p.locator("[data-transfer-fold=more] > summary").click();
  f = await reason(p, "not_sent", say("لم يظهر في كشف البنك", "not on the bank statement"));
  await f.locator("button[type=submit]").click();
  await batch(p, "submitted");
  await focused(p, "said not sent", "#transfer-next");
  p = await as("approver");
  await p.locator("[data-transfer-turns] button").click();
  await next(p, "recheck");
  await at(p, "did the money leave");
  if (!(await p.locator("[data-authorise-again]").count()))
    bad("did the money leave", "there is no way to authorise again");
  await p.locator("[data-money-left]").click();
  await focused(p, "the money left", "[data-record-form] input");
  const typed = p.locator("[data-record-form] input:not([type=date])");
  await typed.nth(0).fill("FT2612345");
  await typed.nth(1).fill("240");
  await p.locator("[data-record-form] button[type=submit]").click();
  await refusal(p, "record another amount", "amount_mismatch");
  await at(p, "amount differs");
  await typed.nth(1).fill("250");
  await p.locator("[data-record-form] button[type=submit]").click();
  await batch(p, "recorded");
  await focused(p, "recorded", "#transfer-next");
  await at(p, "recorded");

  // ٧) الجهة على هاتفها: ما وصل، ثم أسرةً أسرة، والصفّ التالي يُفتح وحده.
  p = await as("owner");
  await at(p, "org, money on its way");
  // قائمة الأوضاع تُحمَّل مع أوّل ضغطة: تفتح بها، ويعود التركيز إلى زرّها.
  const modes = p.locator("[aria-haspopup=menu]:visible").first();
  await modes.press("Enter");
  await p.locator("[role=menuitem]").first().waitFor();
  if (!(await p.evaluate(() => !!document.activeElement?.closest("[role=menu]"))))
    bad("mode menu", "it opens without taking the focus");
  await p.keyboard.press("Escape");
  await p.locator("[role=menu]").waitFor({ state: "detached" });
  await p
    .waitForFunction(() => document.activeElement?.matches("[aria-haspopup=menu]"), null, {
      timeout: 3000,
    })
    .catch(() => bad("mode menu", "focus is not back on its button"));
  const got_ = (page) => page.locator("[data-received-form]");
  const got = got_(p);
  await got.locator("input[inputmode=decimal]").fill("2500");
  await got.locator("button[type=submit]").click();
  await refusal(p, "received more than sent", "bad_amount");
  const most = await got.locator('[role="alert"]').innerText();
  if (!most.includes("250")) bad("received more than sent", `it does not say the most: ${most}`);
  // كتبت مبلغاً بعملتها على غير سعر المنصّة: ٢٤٠ لكلّ دولار بدل ٣٠٠.
  await got.locator("input[inputmode=decimal]").fill("60000");
  await got.locator("select").selectOption("LKR");
  await got.locator("button[type=submit]").click();
  await p.locator("[data-received]").waitFor();
  // لا يُبدأ تسليمٌ حتى يُقبل: يُقال لِمَ، ولا نصيب، ولا يُفتح صفّ.
  await p.locator("[data-waits=rate]").waitFor();
  await focused(p, "received saved", "[data-progress]");
  p = await as("second");
  await p.locator("[data-transfer-turns] button").click();
  await next(p, "accept");
  await p.locator("[data-arrived=unverified]").waitFor();
  const rates = await p.locator("[data-arrived]").innerText();
  for (const x of ["250.00", "60,000", "240.00", "300.00", "75,000", "15,000", "50.00", "20%"])
    if (!rates.includes(x)) bad("arrived at another rate", `${x} is not on the screen: ${rates}`);
  await at(p, "arrived at another rate");
  f = await reason(p, "accept", say("نعم", "ok"));
  await f.locator("button[type=submit]").click();
  await refusal(p, "accept with a short reason", "reason_required");
  p = await as("confirmer");
  await p.locator("[data-open-batch]").first().click();
  await next(p, "wait_accept");
  await at(p, "confirmer waits for the amount");
  // تصحّحه الجهة من الإشعار: وصل بعملة التحويل نفسها، وناقصاً خمسة.
  p = await as("owner");
  await p.locator("[data-edit-received]").click();
  await got_(p).locator("select").selectOption("USD");
  await got_(p).locator("input[inputmode=decimal]").fill("245");
  await got_(p).locator("button[type=submit]").click();
  await p.locator("[data-waits=short]").waitFor();
  await focused(p, "received corrected", "[data-progress]");
  if (await p.locator("[data-print-slips]").count())
    bad("org, less arrived", "slips to sign are printed before the shares are known");
  if (/50\.00/.test(await p.locator('[data-org-row="2"]').innerText()))
    bad("org, less arrived", "a share is shown before the amount is accepted");
  await at(p, "org, less arrived");
  const photo = {
    name: "slip.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from(
      await p.evaluate(() => {
        const c = document.createElement("canvas");
        c.width = 900;
        c.height = 1200;
        const g = c.getContext("2d");
        g.fillStyle = "#f4efe4";
        g.fillRect(0, 0, 900, 1200);
        g.fillStyle = "#23314f";
        g.font = "70px sans-serif";
        g.fillText("Slip", 90, 160);
        for (let y = 300; y < 1000; y += 140) g.fillRect(90, y, 720, 4);
        return c.toDataURL("image/jpeg", 0.8).split(",")[1];
      }),
      "base64",
    ),
  };
  const row = (n) => p.locator(`[data-org-row="${n}"]`);
  // أسرةٌ سُلّمت خمسين يوم وصل المال: تُكتب الآن كما وقعت، ولو لم يُقبل المبلغ بعد.
  await row(1).locator("[data-row-toggle]").click();
  if ((await row(1).locator("input[inputmode=decimal]").inputValue()) !== "")
    bad("org, less arrived", "an amount is suggested before the shares are known");
  await row(1).locator("input[inputmode=decimal]").fill("50");
  await row(1).locator("[data-save-handover]").click();
  await focused(p, "no photo yet", "[data-handover-form] button");
  await at(p, "org, a photo is missing");
  const hand = async (n, state, amount) => {
    if (!(await row(n).locator("[data-camera]").count()))
      await row(n).locator("[data-row-toggle]").click();
    await row(n).locator("[data-camera]").setInputFiles(photo);
    await row(n).locator("img").waitFor();
    if (amount) await row(n).locator("input[inputmode=decimal]").fill(amount);
    await row(n).locator("[data-save-handover]").click();
    await p.locator(`[data-org-row="${n}"][data-state=${state}]`).waitFor();
  };
  // الشبكة تنقطع عند الحفظ: يقال ذلك، وتبقى الصورة، ولا يُعاد إلا الضغط.
  world.refuse.markHandover = no("failed");
  // هاتفٌ بطيء يصغّر الصورة: زرّ «سجّل» موقوفٌ ويقول لماذا، ومن ضغط موضعه لا يُقال له إنّها ناقصة،
  // لا الآن ولا بعدها، ولا يُرسل شيء.
  await p.evaluate(() => {
    const real = window.createImageBitmap;
    window.createImageBitmap = async (...a) => {
      await new Promise((r) => setTimeout(r, 700));
      window.createImageBitmap = real;
      return real(...a);
    };
  });
  await row(1).locator("[data-camera]").setInputFiles(photo);
  const save = row(1).locator("[data-save-handover]");
  await row(1).locator("[data-save-handover]:disabled").waitFor();
  if (!/تُجهَّز الصورة|Getting the photo ready/.test(await save.innerText()))
    bad("photo not ready yet", "the stopped button does not say what it waits for");
  await save.click({ force: true });
  if (await row(1).locator('[role="alert"]').count())
    bad("photo not ready yet", "it says the photo is missing while it is being prepared");
  await row(1).locator("img").waitFor();
  if (world.uploads.size) bad("photo ready", "a press on the stopped button sent the photo");
  if (await row(1).locator('[role="alert"]').count())
    bad("photo ready", "it still says the photo is missing");
  await at(p, "org, photo ready");
  await row(1).locator("[data-save-handover]").click();
  await refusal(p, "saving failed", "failed");
  if (!(await row(1).locator("img").count())) bad("saving failed", "the photo is gone");
  await row(1).locator("[data-save-handover]").click();
  await p.locator('[data-org-row="1"][data-state=sent]').waitFor();
  if (world.uploads.size !== 1) bad("saving failed", "the photo was uploaded twice");
  await focused(p, "row saved while the amount waits", "[data-progress]");
  await at(p, "org, one family recorded before the amount is accepted");
  p = await as("confirmer");
  await p.locator("[data-open-batch]").first().click();
  await next(p, "wait_accept");
  // من يقبل يرى من أخذ أكثر من نصيبه، وكم أسرةً ينقص نصيبها به.
  p = await as("second");
  await p.locator("[data-transfer-turns] button").click();
  await next(p, "accept");
  const asks = await p.locator("[data-asks]").innerText();
  for (const x of ["50.00", "49.00", "4"])
    if (!asks.replace(/\$50\b/, "$50.00").includes(x))
      bad("accept, a family took more", `${x} is not on the screen: ${asks}`);
  await at(p, "accept, a family took more");
  f = await reason(p, "accept", say("الإشعار يقول 245", "the advice says 245"));
  await f.locator("button[type=submit]").click();
  await f.waitFor({ state: "detached" });
  // تعرف الجهة الآن نصيب كلّ أسرة: 195 على أربع.
  p = await as("owner");
  await p.locator("[data-org-transfers] [data-row-toggle]").first().waitFor();
  if (await p.locator("[data-waits]").count()) bad("org, accepted", "it still says it waits");
  if (!(await row(2).innerText()).includes("48.75"))
    bad("org, accepted", "the share of the next family is not shown");
  const slips = await printed(p, "[data-print-slips]", "slips");
  if (slips.includes("LK-")) bad("slips", "a slip carries a file code");
  if (slips.split("TB-000042").length - 1 !== world.batch.lines.length - 1)
    bad("slips", "not one slip for each child still waiting");
  await hand(2, "sent");
  const nextId = world.batch.lines[2].row.id;
  await focused(p, "row saved", `[data-row-toggle="${nextId}"]`);
  await hand(3, "short", "40");
  await at(p, "org, a short one");
  // الباقي وحده، بيومه وإيصاله: ثمانيةٌ وثلاثة أرباع.
  await row(3).locator("[data-row-toggle]").click();
  if ((await row(3).locator("input[inputmode=decimal]").inputValue()) !== "8.75")
    bad("org, the rest of a share", "the form does not suggest the rest on its own");
  await at(p, "org, the rest of a share");
  await row(3).locator("[data-withdraw]").click();
  await row(3).locator("[data-withdraw-form]").waitFor();
  await at(p, "org, withdraw a handover");
  await row(3).locator("[data-withdraw-form] button").last().click();
  await hand(3, "sent");
  for (const [n, i] of [
    [4, 0],
    [5, 1],
  ]) {
    if (!(await row(n).locator("[data-cannot]").count()))
      await row(n).locator("[data-row-toggle]").click();
    await row(n).locator("[data-cannot]").click();
    await row(n).locator("[data-problem-form] input").nth(i).check();
    if (i === 0) await at(p, "org, could not hand over");
    await row(n).locator("[data-problem-form] button[type=submit]").click();
    await p.locator(`[data-org-row="${n}"][data-state=problem]`).waitFor();
  }
  await focused(p, "all rows recorded");
  await at(p, "org, all recorded");
  // المبلغ المحفوظ لأسرةٍ لم يُوصل إليها ليس فائضاً يُعاد إلى الندوة.
  if (/لإعادته إلى حساب الندوة|return it to WAMY/.test(await p.locator(SCREEN).innerText()))
    bad("org, all recorded", "money kept for a family is asked back");

  // ٨) التأكيد: لا يُضغط قبل أن يُرى الإيصال.
  p = await as("confirmer");
  await at(p, "confirmer's turns");
  await p.locator("[data-transfer-turns] button").click();
  await next(p, "confirm");
  await at(p, "to confirm");
  // من سُلّم خمسين قبل أن يُقبل المبلغ مستحقُّه ما سُلّم، وغيرُه نصيبُه ممّا بقي.
  const share = await p.locator('[data-transfer-line="1"]').innerText();
  if (!/^[^\n]*\n+[^\n]*50/.test(share))
    bad("to confirm", `the line does not lead with what the family took: ${share}`);
  const twice = await p.locator('[data-transfer-line="3"]').innerText();
  for (const x of ["8.75", "40"])
    if (!twice.includes(x)) bad("to confirm", `${x} of two handovers is not there: ${twice}`);
  // إيصالُ التسليم الأوّل يُفتح وحده، ولا يُؤكَّد منه.
  await p.locator('[data-transfer-line="3"] [data-part] button').click();
  await p.locator('[data-transfer-line="3"] [data-slip]').waitFor();
  if (await p.locator('[data-transfer-line="3"] [data-confirm]').count())
    bad("an earlier slip", "the row is confirmed from the slip of its first handover");
  await at(p, "an earlier slip");
  await p.locator('[data-transfer-line="3"] [data-slip] button').last().click();
  // إيصالٌ لا يطابق: يعود إلى الجهة بسببه، وتسجّله من جديد، ثم يُؤكَّد.
  await p.locator("[data-lines=mine] [data-open-slip]").first().click();
  await p.locator("[data-confirm]:not([disabled])").waitFor();
  const wrong = say("التوقيع ناقص", "the signature is missing");
  f = await reason(p, "refuse-slip", wrong);
  await f.locator("button[type=submit]").click();
  await p.locator('[data-transfer-line="1"] [data-slip-refused]').waitFor();
  await focused(p, "slip refused");
  p = await as("owner");
  await p.locator('[data-org-row="1"][data-state=refused]').waitFor();
  if (!(await row(1).innerText()).includes(wrong))
    bad("slip refused", "the organization does not read why");
  await at(p, "org, a slip came back");
  await hand(1, "sent");
  p = await as("confirmer");
  await p.locator("[data-transfer-turns] button").click();
  await next(p, "confirm");
  for (let i = 0; i < 3; i++) {
    await p.locator("[data-lines=mine] [data-open-slip]").first().click();
    await p.locator("[data-confirm]:not([disabled])").waitFor();
    if (i === 0) await at(p, "a slip");
    const before = world.batch.lines.filter((l) => l.row.status === "delivered").length;
    await p.locator("[data-confirm]").click();
    await p.locator("[data-slip]").waitFor({ state: "detached" });
    if (world.batch.lines.filter((l) => l.row.status === "delivered").length !== before + 1)
      bad("confirm", "the row was not confirmed");
    await focused(p, `confirmed ${i + 1}`);
  }
  f = await reason(p, "wait", say("ترجع الأسرة بعد أسبوع", "the family returns next week"));
  await f.locator("button[type=submit]").click();
  await focused(p, "waiting accepted");

  // ٩) مالٌ عاد: يسجّله مدير، ويؤكّده من يؤكّد التسليم.
  p = await as("approver");
  await p.locator("[data-open-batch]").first().click();
  await batch(p, "recorded");
  const last = p.locator('[data-transfer-line="5"]');
  await last.locator("[data-reason-step=return]").click();
  const back = last.locator("[data-reason-form=return]");
  await at(p, "money came back");
  await back.locator("button[type=submit]").click();
  await refusal(p, "return with no bank number", "bad_bank_ref");
  await back.locator("input").nth(0).fill("40");
  await back.locator("input").nth(2).fill("RT-77");
  await back.locator("input").last().fill(say("خرج الطفل من الدار", "the child left the home"));
  await back.locator("button[type=submit]").click();
  await back.waitFor({ state: "detached" });
  await focused(p, "return recorded");
  p = await as("confirmer");
  await p.locator("[data-transfer-turns] button").click();
  await next(p, "decide_return");
  world.refuse.decideTransferReturn = no("same_person");
  f = await reason(p, "return-yes", say("رأيته في كشف البنك", "seen in the bank statement"));
  await f.locator("button[type=submit]").click();
  await refusal(p, "the same person twice", "same_person");
  await at(p, "second look at returned money");
  await f.locator("button[type=submit]").click();
  await f.waitFor({ state: "detached" });
  await focused(p, "return confirmed");

  // ١٠) عاد أربعون، ثم أنقصت الجهة ما كتبت أنه وصل: لا يُعرف بعدُ كم نصيبُ الطفل ممّا وصل، فلا يُدعى
  // المعتمِد إلى خطوةٍ لا يملكها، ولا يُعرض عليه تسجيل النقص حتى يقبل المبلغَ من لم يشارك.
  p = await as("owner");
  await p.locator("[data-edit-received]").click();
  await got_(p).locator("input[inputmode=decimal]").fill("150");
  await got_(p).locator("button[type=submit]").click();
  await refusal(p, "less than what left the account", "below_handed");
  const least = await got_(p).locator('[role="alert"]').innerText();
  if (!least.includes("187.50"))
    bad("less than what left the account", `it does not say the least: ${least}`);
  await got_(p).locator("input[inputmode=decimal]").fill("244");
  await got_(p).locator("button[type=submit]").click();
  await p.locator("[data-waits=lowered]").waitFor();
  await at(p, "org, the amount lowered");
  p = await as("approver");
  if (await p.locator("[data-transfer-turns] button").count())
    bad("came back short", "the approver is called to a step that waits for someone else");
  await p.locator("[data-open-batch]").first().click();
  await next(p, "wait_accept");
  if (await p.locator("[data-reason-step=shortfall]").count())
    bad("came back short", "the rest can be written off before the amount is accepted");
  const early = await p.locator("[data-transfer-batch]").innerText();
  if (!/40(\.00)?\b/.test(early) || early.includes("10.00") || early.includes("8.25"))
    bad("came back short", "a missing amount is said before the share is known");
  await at(p, "came back short, the amount is not accepted");
  p = await as("second");
  await p.locator("[data-transfer-turns] button").click();
  await next(p, "accept");
  await p.locator("[data-arrived=short]").waitFor();
  const lowered = await p.locator("[data-arrived]").innerText();
  for (const x of ["244", "245", "250"])
    if (!lowered.includes(x)) bad("the amount lowered", `${x} is not on the screen: ${lowered}`);
  await at(p, "less arrived than was sent");
  f = await reason(p, "accept", say("الإشعار يقول 244", "the advice says 244"));
  await f.locator("button[type=submit]").click();
  await f.waitFor({ state: "detached" });
  await focused(p, "amount accepted", "#transfer-next");
  await p.locator("[data-accepted]").waitFor();
  if (world.batch.closed) bad("amount accepted", "it closed while a share is still missing");

  // ١١) نصيبه ممّا وصل 48.25: عاد منها 40، ولن يعود باقيها. يقترحه من سجّله، ويقرّره غيره، فيكتمل.
  p = await as("approver");
  await p.locator("[data-transfer-turns] button").click();
  await next(p, "shortfall");
  const short = await p.locator('[data-short-line="5"]').innerText();
  for (const x of ["40", "48.25", "8.25"])
    if (!short.includes(x)) bad("came back short", `${x} is not on the screen: ${short}`);
  await at(p, "came back short");
  f = await reason(p, "shortfall", say("أخذ البنك رسماً", "the bank took a charge"));
  if (!(await f.innerText()).includes("8.25"))
    bad("came back short", "the amount to write off is not said before it is sent");
  await at(p, "the rest will not come back");
  await f.locator("button[type=submit]").click();
  await f.waitFor({ state: "detached" });
  await focused(p, "shortfall proposed");
  p = await as("confirmer");
  await p.locator("[data-transfer-turns] button").click();
  await next(p, "decide_shortfall");
  await at(p, "a shortfall to decide");
  f = await reason(p, "return-yes", say("الرسم ظاهرٌ في الإشعار", "the charge is on the advice"));
  await f.locator("button[type=submit]").click();
  await next(p, "closed");
  await focused(p, "shortfall agreed");
  await at(p, "closed, a family waits");
  await p.locator("[data-transfer-back]").click();
  await p.locator("[data-waiting-family]").waitFor();
  await at(p, "transfers, a family waits");
  // المشرف يراجع بعد الإغلاق: السجلّ بالأسماء، والورقة تُطبع من جديد، والفترة تُصدَّر.
  p = await as("second");
  await p.locator("[data-batch-back]").waitFor();
  await p.locator("[data-transfer-fold=export] > summary").click();
  const saved = p.waitForEvent("download");
  await p.locator("[data-transfer-export] button[type=submit]").click();
  if (!/^transfers-LK-.*\.csv$/.test((await saved).suggestedFilename()))
    bad("export", "the file has another name");
  await focused(p, "exported");
  await at(p, "transfers, exported");
  await p.locator("[data-open-batch]").first().click();
  await p.locator("[data-transfer-fold=log] > summary").click();
  await p.locator("[data-log=slip_refuse]").waitFor();
  const story = await p.locator("[data-transfer-log]").innerText();
  for (const x of ["Test approver", "Test confirmer", wrong])
    if (!story.includes(x)) bad("record of the transfer", `${x} is not in it`);
  await at(p, "record of the transfer");
  await printed(p, "[data-print-bank]", "bank-list-again");

  // ١٢) عادت الأسرة: تُسلَّم متأخّرة ولو اكتمل التحويل، ويُؤكَّد، فيُغلق من جديد.
  p = await as("owner");
  await p.locator("[data-kept]").waitFor();
  await at(p, "org, a family still waits");
  await hand(4, "sent");
  p = await as("confirmer");
  await p.locator("[data-transfer-turns] button").click();
  await p.locator("[data-lines=mine] [data-open-slip]").first().click();
  await p.locator("[data-confirm]:not([disabled])").click();
  await next(p, "closed");
  await focused(p, "closed");
  await at(p, "closed");
  if (!world.batch.closed) bad("closed", "the batch is still open");
  p = await as("owner");
  await at(p, "org, closed");

  // ١٣) وصل باقي المال بعد أن اكتمل: تكتبه الجهة وحده، ويقبله مديرٌ لم يشارك، ثم تُسلَّم الزيادة بإيصالها.
  await p.locator("[data-org-transfers] details > summary").click();
  await p.locator("[data-late]").click();
  const late = p.locator("[data-late-form]");
  await late.locator("input[inputmode=decimal]").fill("7");
  await late.locator("button[type=submit]").click();
  await refusal(p, "more than the rest", "bad_amount");
  await at(p, "org, more money arrived");
  await late.locator("input[inputmode=decimal]").fill("6");
  await late.locator("button[type=submit]").click();
  await p.locator("[data-waits=late]").waitFor();
  await focused(p, "late money saved", "[data-progress]");
  await at(p, "org, late money waits");
  p = await as("second");
  await p.locator("[data-transfer-turns] button").click();
  await next(p, "accept");
  await at(p, "late money to accept");
  f = await reason(p, "accept", say("الإشعار الثاني يقول 6", "the second advice says 6"));
  await f.locator("button[type=submit]").click();
  await f.waitFor({ state: "detached" });
  p = await as("owner");
  await p.locator('[data-org-row="2"][data-state=more]').waitFor();
  if (!(await row(2).innerText()).includes("1.25"))
    bad("org, a share grew", "what is left for the family is not said");
  await at(p, "org, a share grew");
  await hand(2, "sent");
  p = await as("confirmer");
  await p.locator("[data-transfer-turns] button").click();
  await p.locator('[data-lines=mine] [data-transfer-line="2"] [data-open-slip]').click();
  await p.locator("[data-confirm]:not([disabled])").click();
  // ١٤) وبقي لغيره من نصيبه بعد أن سُلّم: تقول الجهة إنها لم تصل إلى أسرته، وما سُلّم لها يبقى كما هو.
  p = await as("owner");
  const grown = p.locator("[data-org-row][data-state=more]");
  await grown.first().waitFor();
  while (await grown.count()) {
    const n = await grown.first().getAttribute("data-org-row");
    if (!(await row(n).locator("[data-cannot]").count()))
      await row(n).locator("[data-row-toggle]").click();
    await row(n).locator("[data-cannot]").click();
    await row(n).locator("[data-problem-form] input").first().check();
    await row(n).locator("[data-problem-form] button[type=submit]").click();
    await p.locator(`[data-org-row="${n}"][data-state=rest]`).waitFor();
  }
  await at(p, "org, the rest is stuck");
  // لا إيصال يُفتح: يُسأل المؤكِّد أيُنتظر لها، ولا يُدعى إلى فتح إيصالٍ أكّده.
  p = await as("confirmer");
  await p.locator("[data-transfer-turns] button").click();
  await next(p, "absent");
  const wait = p.locator("[data-lines=mine] [data-reason-step=rest-wait]");
  // الأسطر وأزرارها يصلان على مهل: يُعدّان بعد أن يستقرّا، وما بقي بلا زرّ بعد ذلك خطأ.
  await wait.first().waitFor();
  const called = p.locator("[data-lines=mine] [data-transfer-line]");
  const level = async () => (await wait.count()) === (await called.count());
  for (let i = 0; i < 50 && !(await level()); i += 1) await p.waitForTimeout(100);
  if (!(await level())) bad("the rest is stuck", "a line called for has no button to answer it");
  const stuck = await wait.count();
  await at(p, "the rest is stuck");
  // ومن لا يُنتظر يعود باقيه: يُقال قبل الضغط إنه لا يُرسل إلى أسرته من نفسه.
  p = await as("approver");
  await p.locator("[data-open-batch]").first().click();
  await next(p, "wait_absent");
  await p.locator("[data-rest] [data-reason-step=return]").first().click();
  const gone = p.locator("[data-reason-form=return]");
  if (!/لا يُرسل إليها من نفسه|not sent to the family again/.test(await gone.innerText()))
    bad("the rest came back", "it does not say the money is not sent again by itself");
  await at(p, "the rest came back");
  await gone.locator("input").nth(2).fill("RT-78");
  await gone.locator("input").last().fill(say("سافرت الأسرة", "the family moved away"));
  await gone.locator("button[type=submit]").click();
  await gone.waitFor({ state: "detached" });
  const seen = async () => {
    p = await as("confirmer");
    await p.locator("[data-transfer-turns] button").click();
    await next(p, "decide_return");
    f = await reason(p, "return-yes", say("رأيته في كشف البنك", "seen in the bank statement"));
    await f.locator("button[type=submit]").click();
    await f.waitFor({ state: "detached" });
  };
  await seen();
  await next(p, "absent");
  for (let left = stuck - 1; left > 0; left -= 1) {
    f = await reason(p, "rest-wait", say("ترجع بعد أسبوع", "back in a week"));
    await f.locator("button[type=submit]").click();
    await f.waitFor({ state: "detached" });
  }
  // وما وصل متأخّراً من نصيب من غادر لا صاحب له عند الجهة: يُعاد، ومبلغُه في البطاقة هو ما يُقبل.
  await next(p, "wait_remainder");
  if (world.batch.closed)
    bad("the remainder", "it closed while money at the organization is unnamed");
  p = await as("approver");
  await p.locator("[data-transfer-turns] button").click();
  await next(p, "remainder");
  if (!(await p.locator("[data-transfer-next]").innerText()).includes("1.75"))
    bad("the remainder", "1.75 is not on the screen");
  await at(p, "the remainder");
  await p.locator("[data-transfer-next] [data-reason-step=return]").click();
  await gone.locator("input").nth(1).fill("RT-79");
  await gone.locator("input").last().fill(say("لا صاحب له", "nobody is owed it"));
  await gone.locator("button[type=submit]").click();
  await gone.waitFor({ state: "detached" });
  await seen();
  await next(p, "closed");
  if (!world.batch.closed) bad("the rest came back", "the batch is still open");
  await at(p, "closed, the rest of a share came back");

  for (const x of Object.values(pages)) await x.context().close();

  /** كلّ رمز رفضٍ في القاعدة، على زرٍّ واحد: كلامٌ من لغة الشاشة وما بعده، بلا رمزٍ خام. */
  async function everyRefusal(page) {
    const { TRANSFER_CODES } = await codes();
    for (const code of TRANSFER_CODES) {
      world.refuse.submitTransfer = no(code, {
        count: 2,
        bank_amount: 240,
        total: 250,
        currency: "USD",
        due: 49,
        amount: 40,
        batch_no: "TB-000041",
        missing: 1,
      });
      await page.locator("[data-transfer-next=submit] button").last().click();
      await refusal(page, "every refusal", code);
    }
    await at(page, "last refusal");
  }
}

/** رموز الرفض من مصدرها نفسه، بلا نسخةٍ ثانية هنا. */
async function codes() {
  const { readFileSync } = await import("node:fs");
  const src = readFileSync("src/lib/transfers.ts", "utf8");
  const list = src.match(/TRANSFER_CODES = \[([\s\S]*?)\] as const/)[1];
  return { TRANSFER_CODES: [...list.matchAll(/"([a-z_0-9]+)"/g)].map((m) => m[1]) };
}

/** نموذج البحث في سجلات الإدارة عند 320: أضيقُ هاتفٍ تعرضه المنصّة، والصفحة لا تنزلق جانبياً. */
async function narrowSearch(browser, base, lang) {
  const world = new World({ lang, kids: 3, stage: "officer" });
  const viewport = { width: 320, height: 640 };
  const ctx = await openAs(browser, { base, names, world, who: "approver", lang, viewport });
  const page = withTimeouts(await ctx.newPage());
  for (const tab of ["orphans", "sponsorships", "rec_offices"]) {
    await page.goto(`${base}/admin?tab=${tab}`, { waitUntil: "load" });
    await page.locator("main form[role=search]").first().waitFor();
    const over = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    if (over > 0) failures.push(`${lang} 320 ${tab}: sideways scroll ${over}px`);
  }
  await ctx.close();
}

const server = await ensureServer();
const names = serverFnNames();
const browser = await chromium.launch();
// لكلّ مشيٍ عالمه وجلساته، فتمشي اثنتان معاً.
const queue = [...PLAN];
const walk = async () => {
  const one = queue.shift();
  if (!one) return;
  const t = Date.now();
  await run(browser, server.base, names, one).catch((e) =>
    failures.push(`${one.lang} ${one.vp.width}: ${String(e.stack ?? e).slice(0, 700)}`),
  );
  failures.push(
    ...(await steady(browser, server.base, names, one).catch((e) => [
      `${one.lang} ${one.vp.width} today: ${String(e.stack ?? e).slice(0, 700)}`,
    ])),
  );
  if (one.vp.width < 768)
    await narrowSearch(browser, server.base, one.lang).catch((e) =>
      failures.push(`${one.lang} 320 search: ${String(e.stack ?? e).slice(0, 700)}`),
    );
  console.log(`  ${one.lang} ${one.vp.width}: ${Math.round((Date.now() - t) / 1000)}s`);
  return walk();
};
await Promise.all([walk(), walk()]);
await browser.close();
server.stop?.();
if (failures.length) {
  console.error(`e2e-transfers: ${failures.length}\n  ${failures.join("\n  ")}`);
  process.exit(1);
}
console.log("e2e-transfers ok");
process.exit(0);
