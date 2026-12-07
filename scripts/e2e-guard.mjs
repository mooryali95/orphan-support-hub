// CI1 وCI2: حدودٌ زمنية وانتظارٌ حتميّ مشتركان بين سكربتات e2e.
// - startWatchdog: مهلةٌ كلية للعملية؛ إن علق السكربت خرج برمز 1 بدل أن يعلّق CI ساعات.
// - withTimeouts: مهلةٌ لكلّ خطوة في الصفحة (انتظار عنصر أو تنقّل).
// - settle: انتظار حتميّ بدل networkidle: الصفحة حُمّلت، وعنصرٌ محدّد ظاهر، والخطوط جاهزة.

export const STEP_TIMEOUT_MS = Number(process.env.E2E_STEP_TIMEOUT_MS ?? 30_000);
export const NAV_TIMEOUT_MS = Number(process.env.E2E_NAV_TIMEOUT_MS ?? 60_000);

/** يُنهي العملية برمز 1 إن تجاوزت `minutes` (أو E2E_SCRIPT_TIMEOUT_MIN). */
export function startWatchdog(name, minutes) {
  const limit = Number(process.env.E2E_SCRIPT_TIMEOUT_MIN ?? minutes);
  const t = setTimeout(() => {
    console.error(`✗ ${name}: exceeded ${limit} min — aborting (CI1 watchdog)`);
    process.exit(1);
  }, limit * 60_000);
  t.unref();
  return t;
}

/** يضبط مهلة الخطوة والتنقّل على الصفحة ويعيدها. */
export function withTimeouts(page) {
  page.setDefaultTimeout(STEP_TIMEOUT_MS);
  page.setDefaultNavigationTimeout(NAV_TIMEOUT_MS);
  return page;
}

/** بديل networkidle: معلَمٌ ظاهر في الصفحة ثم جاهزية الخطوط. */
export async function settle(page, selector = "main, [role=main], h1") {
  await page.waitForLoadState("load");
  await page.locator(selector).first().waitFor({ state: "visible", timeout: STEP_TIMEOUT_MS });
  await page.evaluate(() => (document.fonts ? document.fonts.ready.then(() => true) : true));
}
