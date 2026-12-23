// صفوف «اليوم» لا تتحرّك من تحت الإصبع: ما فوقها (الملخّص وباب التحويلات) وما يدخل بينها (طوابيرُ تصل
// متفرّقة) يسبقها أو يأتي معها، ولا تردّ كتابةُ البحث الصفحةَ إلى أعلاها. صفٌّ ينزل بين الضغط والرفع لا
// يُفتح، ولا يعرف الضاغط لماذا. يمشيه e2e-transfers.mjs على خادمه الوهمي، وكلّ جوابٍ يتأخّر وحده مرّة.
import { withTimeouts } from "./e2e-guard.mjs";
import { openAs, World } from "./e2e-transfers-mock.mjs";

const NAME = "مريم";
const hours = (n) => new Date(Date.now() - n * 3_600_000).toISOString();
const INBOX = Array.from({ length: 5 }, (_, i) => ({
  id: `00000000-0000-4000-8000-00000000000${i}`,
  kind: "money_issue",
  title: i === 3 ? NAME : `بند ${i}`,
  subtitle: "188.00 SAR · refund_due",
  created_at: hours(i + 1),
}));
const LAG = 700;
const LATE = {
  "the door": ["getTransferTurns"],
  "the other queues": ["listAlerts", "getQueueCounts", "getTrustOverview"],
  "the summary's file": ["TodayTiles"],
};

function todayWorld(lang) {
  const world = new World({ lang, kids: 3, stage: "officer" });
  const said = world.answer.bind(world);
  const ok = (data) => ({ ok: true, data });
  const mine = {
    getDecisionInbox: INBOX,
    getTransferTurns: ok([{}, {}]),
    getTrustOverview: ok([]),
    getQueueCounts: ok({}),
    listAlerts: ok([
      {
        id: "00000000-0000-4000-8000-0000000000a1",
        orphan_id: "00000000-0000-4000-8000-0000000000a2",
        orphan_code: "KH-1",
        country_code: "LK",
        signal: "hash_mismatch",
        field: "full_name",
        severity: "critical",
        status: "open",
        created_at: hours(0),
        details: {},
      },
    ]),
    listConflicts: ok([]),
    listLinkQueue: ok([]),
    listChildUpdateQueue: ok([]),
  };
  world.answer = (fn, who, data) => mine[fn] ?? said(fn, who, data);
  return world;
}

/** أين الصفّ الأوّل في الصفحة، ما دام يُقرأ: موضعٌ واحد إن لم يتحرّك. */
const places = (page) =>
  page.evaluate(async (ms) => {
    const seen = [];
    for (const t0 = performance.now(); performance.now() - t0 < ms;) {
      await new Promise(requestAnimationFrame);
      const el = document.querySelector("[data-row]");
      const y = el ? Math.round(el.getBoundingClientRect().top + scrollY) : null;
      if (y !== seen.at(-1)) seen.push(y);
    }
    return seen;
  }, LAG + 500);

export async function steady(browser, base, names, { lang, vp }) {
  const bad = [];
  const at = `${lang} ${vp.width} today`;
  await Promise.all(
    Object.entries(LATE).map(async ([what, late]) => {
      const world = todayWorld(lang);
      const ctx = await openAs(browser, {
        base,
        names,
        world,
        who: "approver",
        lang,
        viewport: vp,
      });
      const wait = () => new Promise((r) => setTimeout(r, LAG));
      await ctx.route("**/_serverFn/**", async (r) => {
        const id = new URL(r.request().url()).pathname.split("/").pop();
        if (late.includes(names.get(id))) await wait();
        return r.fallback();
      });
      await ctx.route(/\/assets\/TodayTiles/, async (r) => {
        if (late.includes("TodayTiles")) await wait();
        return r.continue();
      });
      const page = withTimeouts(await ctx.newPage());
      await page.goto(`${base}/admin`);
      await page.locator("[data-row]").first().waitFor();
      const seen = await places(page);
      if (seen.length !== 1) bad.push(`${at}: rows moved when ${what} came late: ${seen}`);

      if (what === "the door") {
        // الكتابة وحدها: لا متصفّحٌ يمرّر إلى الحقل، ولا إصبعٌ يتحرّك
        await page.evaluate(() => scrollTo(0, 300));
        const from = await page.evaluate(() => scrollY);
        await page
          .locator('[aria-labelledby="today-title"] input[type=search]')
          .evaluate((el, v) => {
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, v);
            el.dispatchEvent(new Event("input", { bubbles: true }));
          }, NAME);
        await page.waitForFunction(() => document.querySelectorAll("[data-row]").length === 1);
        await page.waitForTimeout(400);
        const { y, max } = await page.evaluate(() => ({
          y: scrollY,
          max: document.documentElement.scrollHeight - innerHeight,
        }));
        if (y < Math.min(from, max) - 1)
          bad.push(`${at}: typing in the search threw the page from ${from} to ${y}`);
        await page.locator("[data-row]").click();
        await page.getByRole("dialog").waitFor();
      }
      await ctx.close();
    }),
  );
  return bad;
}
