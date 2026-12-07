// Renders profile.html (built by build.py) to public/brand/kahatayn-profile.pdf, or .en.pdf with PROFILE_LANG=en.
const path = require("path");
const { chromium } = require(process.env.PW || "playwright");
const suffix = process.env.PROFILE_LANG === "en" ? ".en" : "";
const out = path.resolve(__dirname, `../../public/brand/kahatayn-profile${suffix}.pdf`);
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage();
  await p.goto("file://" + path.join(__dirname, "profile.html"));
  await p.evaluate(() => document.fonts.ready);
  await p.pdf({ path: out, preferCSSPageSize: true, printBackground: true });
  await b.close();
})();
