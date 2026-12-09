// The proof bar, run in a real browser against the production build (npm run build && npm run preview).
//   node scripts/e2e.cjs [base-url]
// For every screen, on a desktop and on an iPhone 13:
//   accessibility  axe-core, WCAG 2 A/AA and best practice: no serious or critical violations
//   one action     at most one filled (accent) button on screen
//   titles         no heading ends in a period
//   no pills       nothing rounded into a capsule except switches and thin meters
//   no eyebrows    no small capitals label sitting on top of a page title
//   no emoji       none in the visible text
//   console        no script errors
// Then: deep links reopen the screen, Back steps out of it, a tap on the map opens a place in under 400 ms.
const path = require("path");
const { chromium, devices } = require("playwright");

const BASE = process.argv[2] || "http://localhost:4173";
const AXE = path.join(__dirname, "..", "node_modules", "axe-core", "axe.min.js");

const SCREENS = [
  ["home", "/"],
  ["place", "/?pin=42.0308,-93.6319&v=42.0308,-93.6319,12"],
  ["plant", "/?plant=echinacea-purpurea"],
  ["taxon", "/?taxon=48662"],
  ["design", "/?tab=design&design=echinacea-purpurea"],
  ["design-empty", "/?tab=design"],
  ["identify", "/?tab=identify"],
  ["library", "/?tab=library"],
  ["saved", "/?tab=saved"],
  ["about", "/?about=1"],
  ["soil", "/?lens=soil&v=41.6,-93.6,13"],
  ["plants", "/?lens=plants&v=37.77,-122.42,11"],
];

const audit = () => {
  const vis = (el) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none" && Number(cs.opacity) > 0.05;
  };
  const accent = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim();
  const probe = document.createElement("span");
  probe.style.color = accent;
  document.body.appendChild(probe);
  const accentRgb = getComputedStyle(probe).color;
  probe.remove();
  const out = { filled: [], periods: [], pills: [], eyebrows: [], emoji: [] };
  for (const el of document.querySelectorAll("button, a, [role=button]")) {
    if (vis(el) && getComputedStyle(el).backgroundColor === accentRgb) out.filled.push(el.textContent.trim().slice(0, 40));
  }
  for (const h of document.querySelectorAll("h1, h2, h3, h4")) {
    if (vis(h) && /\.\s*$/.test(h.textContent)) out.periods.push(h.textContent.trim());
    const prev = h.previousElementSibling;
    if (prev && vis(prev)) {
      const cs = getComputedStyle(prev);
      if (cs.textTransform === "uppercase" && parseFloat(cs.fontSize) < 14) out.eyebrows.push(prev.textContent.trim());
    }
  }
  for (const el of document.querySelectorAll("body *")) {
    if (el.closest("svg, .leaflet-pane, .switch, .sheet-handle")) continue;
    const r = el.getBoundingClientRect();
    if (r.height < 10 || r.width < r.height * 1.6 || !vis(el)) continue;
    const cs = getComputedStyle(el);
    const rad = parseFloat(cs.borderTopLeftRadius);
    const painted = (cs.backgroundColor !== "rgba(0, 0, 0, 0)" && cs.backgroundColor !== "transparent") || parseFloat(cs.borderTopWidth) > 0;
    if (painted && rad >= r.height / 2 - 0.5) out.pills.push(`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 40)}`);
  }
  const text = document.body.innerText;
  const m = text.match(/\p{Extended_Pictographic}/gu);
  if (m) out.emoji = [...new Set(m.filter((c) => !"©®™".includes(c)))];
  return out;
};

(async () => {
  const browser = await chromium.launch();
  let failures = 0;
  const fail = (msg) => {
    failures++;
    console.log(`  FAIL ${msg}`);
  };
  for (const [device, opts] of [["desktop", { viewport: { width: 1440, height: 900 } }], ["iPhone 13", devices["iPhone 13"]]]) {
    console.log(`\n${device}`);
    const ctx = await browser.newContext({ ...opts, permissions: [] });
    for (const [name, url] of SCREENS) {
      const page = await ctx.newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("console", (m) => m.type() === "error" && !/Failed to load resource|net::|status of (4|5)\d\d/.test(m.text()) && errors.push(m.text()));
      await page.goto(BASE + url, { waitUntil: "load" });
      await page.waitForTimeout(3500);
      await page.addScriptTag({ path: AXE });
      const axe = await page.evaluate(async () =>
        (await window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "best-practice"], resultTypes: ["violations"] })).violations
          .map((v) => ({ id: v.id, impact: v.impact, n: v.nodes.length })));
      const a = await page.evaluate(audit);
      const serious = axe.filter((v) => v.impact === "serious" || v.impact === "critical");
      const label = `${name.padEnd(13)}`;
      const problems = [];
      if (serious.length) problems.push(`axe: ${serious.map((v) => `${v.id}(${v.n})`).join(", ")}`);
      if (a.filled.length > 1) problems.push(`${a.filled.length} filled actions: ${a.filled.join(" | ")}`);
      if (a.periods.length) problems.push(`titles with periods: ${a.periods.join(" | ")}`);
      if (a.pills.length) problems.push(`pills: ${[...new Set(a.pills)].slice(0, 4).join(", ")}`);
      if (a.eyebrows.length) problems.push(`eyebrows: ${a.eyebrows.join(" | ")}`);
      if (a.emoji.length) problems.push(`emoji: ${a.emoji.join(" ")}`);
      if (errors.length) problems.push(`console: ${errors[0].slice(0, 160)}`);
      if (problems.length) problems.forEach((p) => fail(`${label} ${p}`));
      else console.log(`  ok   ${label} axe minor ${axe.length}, filled ${a.filled.length}`);
      await page.close();
    }

    // Deep link, Back, and the time from a tap on the map to an open place.
    const page = await ctx.newPage();
    await page.goto(`${BASE}/?tab=library`);
    await page.waitForTimeout(1500);
    await page.locator(".rows .row-btn").first().click();
    await page.waitForTimeout(400);
    const withPlant = page.url();
    if (!/[?&]plant=/.test(withPlant)) fail(`deep link: opening a plant did not put it in the URL (${withPlant})`);
    await page.goBack();
    await page.waitForTimeout(400);
    if (/[?&]plant=/.test(page.url()) || !(await page.locator("h1", { hasText: "Plants" }).count())) fail("Back did not return to the plant list");
    else console.log("  ok   deep link and Back");
    await page.goto(`${BASE}/`);
    await page.waitForTimeout(2000);
    const box = await page.locator(".map").boundingBox();
    const t0 = Date.now();
    await page.mouse.click(box.x + box.width * 0.6, box.y + box.height * 0.45);
    await page.locator("article.page .lead, article.page .skeleton").first().waitFor({ timeout: 2000 });
    const ms = Date.now() - t0;
    if (ms > 400) fail(`a tap on the map took ${ms} ms to open the place`);
    else console.log(`  ok   tap to place in ${ms} ms`);
    await page.close();
    await ctx.close();
  }
  await browser.close();
  console.log(failures ? `\n${failures} failure(s)` : "\nProof bar passed");
  process.exit(failures ? 1 : 0);
})();
