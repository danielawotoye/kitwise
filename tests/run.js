// Ready test suite. Run from the repo folder:  node tests/run.js
// Needs Node and Playwright (npm i -D playwright && npx playwright install chromium).
// Optional: npm i -D axe-core  (adds the accessibility audit).
// Weather alerts, place search, fonts, Amazon and analytics are stubbed, so it runs offline.
const { chromium } = require("playwright");
const http = require("http");
const fs = require("fs");
const path = require("path");

const SITE = path.join(__dirname, "..");
const SHOTS = path.join(__dirname, "shots");
const PORT = 8099;
const BASE = `http://localhost:${PORT}/`;
fs.mkdirSync(SHOTS, { recursive: true });
let AXE = null;
try { AXE = fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8"); } catch (e) { /* optional */ }

const MIME = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".json": "application/json", ".png": "image/png", ".xml": "application/xml" };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split("?")[0]);
  if (p === "/") p = "/index.html";
  const f = path.join(SITE, p);
  if (!f.startsWith(SITE) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end("nope"); return; }
  res.writeHead(200, { "Content-Type": MIME[path.extname(f)] || "text/plain" });
  res.end(fs.readFileSync(f));
});

const results = [];
const ok = (name, cond, extra) => { results.push({ name, pass: !!cond, extra }); console.log((cond ? "PASS " : "FAIL ") + name + (extra && !cond ? "  -> " + extra : "")); };
const errors = [];
const inHours = (h) => new Date(Date.now() + h * 3600e3).toISOString();
const ALERTS = {
  none: [],
  loud: [
    { event: "Heat Advisory", ends: inHours(6), senderName: "NWS Sterling VA" },
    { event: "Flood Watch", ends: inHours(10), senderName: "NWS Sterling VA" },
    { event: "Severe Thunderstorm Warning", ends: inHours(2), senderName: "NWS Sterling VA" },
  ],
};

// Text-vs-background contrast check (WCAG AA 4.5:1) on every visible piece of text.
const CONTRAST_SCAN = () => {
  const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const [r, g, b, a = 1] = m[1].split(",").map(Number); return { r, g, b, a }; };
  const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const bgOf = (el) => {
    const layers = [];
    for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c && c.a > 0) { layers.push(c); if (c.a === 1) break; } }
    let base = { r: 255, g: 255, b: 255 };
    const root = parse(getComputedStyle(document.body).backgroundColor);
    if (root && root.a === 1) base = root;
    for (const c of layers.reverse()) base = { r: c.r * c.a + base.r * (1 - c.a), g: c.g * c.a + base.g * (1 - c.a), b: c.b * c.a + base.b * (1 - c.a) };
    return base;
  };
  const bad = [];
  document.querySelectorAll("#app *, .topbar *").forEach((el) => {
    if (!el.offsetParent) return;
    if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) return;
    const fg = parse(getComputedStyle(el).color); if (!fg) return;
    const [L1, L2] = [lum(fg), lum(bgOf(el))].sort((a, b) => b - a);
    const ratio = (L1 + 0.05) / (L2 + 0.05);
    if (ratio < 4.5 && !el.closest("[disabled]") && parseFloat(getComputedStyle(el).opacity) === 1) bad.push(`${el.tagName.toLowerCase()}.${el.className} "${el.textContent.trim().slice(0, 28)}" ${ratio.toFixed(2)}`);
  });
  return bad;
};

// opts.tag / opts.goat swap the placeholder IDs in app.js, to test "after sign-up" behaviour.
async function newCtx(browser, scheme, alertsKey, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: scheme, ...(opts.ctx || {}) });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
  await ctx.route(/amazon\.com/, (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<title>Amazon stub</title>" }));
  await ctx.route(/gc\.zgo\.at/, (r) => r.fulfill({ status: 200, contentType: "text/javascript",
    body: "window.__gc=[];window.goatcounter={count:function(o){window.__gc.push(o)}};" }));
  await ctx.route(/nominatim\.openstreetmap\.org/, (r) => r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" },
    body: JSON.stringify([{ lat: "38.8977", lon: "-77.0365", display_name: "Washington", address: { city: "Washington", "ISO3166-2-lvl4": "US-DC" } }]) }));
  await ctx.route(/api\.weather\.gov/, (r) => r.fulfill({ status: 200, contentType: "application/geo+json", headers: { "access-control-allow-origin": "*" },
    body: JSON.stringify({ features: ALERTS[alertsKey].map((p) => ({ properties: p })) }) }));
  if (opts.tag || opts.goat) {
    await ctx.route(/\/app\.js/, (r) => {
      let src = fs.readFileSync(path.join(SITE, "app.js"), "utf8");
      if (opts.tag) src = src.replace('const AMAZON_TAG = "YOURTAG-20"', `const AMAZON_TAG = "${opts.tag}"`);
      if (opts.goat) src = src.replace('const GOATCOUNTER_CODE = "YOURCODE"', `const GOATCOUNTER_CODE = "${opts.goat}"`);
      r.fulfill({ status: 200, contentType: "text/javascript", body: src });
    });
  }
  return ctx;
}

const txt = async (page, sel) => (await page.locator(sel).first().innerText()).replace(/\s+/g, " ").trim();

async function runSetup(page, { withPlace } = {}) {
  await page.goto(BASE);
  await page.waitForURL(/#\/intro\/1/); await page.waitForTimeout(150);
  await page.click("button:has-text('Skip')");
  await page.waitForURL(/#\/setup\/1/); await page.waitForTimeout(150);
  await page.click("text=Next");
  await page.click("text=No pets");
  if (withPlace) {
    await page.fill("#locInput", "20052");
    await page.click("#locForm button[type=submit]");
    await page.waitForSelector("text=Using");
    await page.waitForTimeout(200);
    await page.click("a.btn.big:has-text('Next')");
  } else {
    await page.click("text=Skip for now");
  }
  await page.click("button.choice[data-kit='home']");
  await page.click("text=Show my kit");
  await page.waitForURL(/#\/home/); await page.waitForTimeout(150);
}

async function axeCheck(page, label) {
  if (!AXE) return;
  await page.addScriptTag({ content: AXE });
  const v = await page.evaluate(async () => (await axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } }))
    .violations.map((x) => `${x.id}: ${x.nodes.map((n) => n.target.join(" ")).slice(0, 2).join(", ")}`));
  ok(`${label} axe accessibility audit`, v.length === 0, v.join(" | "));
}

(async () => {
  await new Promise((r) => server.listen(PORT, r));
  const browser = await chromium.launch();

  for (const scheme of ["light", "dark"]) {
    /* ===== A. Core flow, no alerts, placeholder IDs ===== */
    {
      const ctx = await newCtx(browser, scheme, "none", { ctx: { permissions: ["clipboard-read", "clipboard-write"] } });
      const page = await ctx.newPage();
      page.on("pageerror", (e) => errors.push(`[${scheme}] ${e.message}`));
      await page.goto(BASE);
      await page.waitForURL(/#\/intro\/1/); await page.waitForTimeout(150);
      ok(`[${scheme}] first load shows the intro`, (await txt(page, "h1")) === "Know exactly what to get");
      await page.screenshot({ path: `${SHOTS}/${scheme}-0-intro.png` });
      ok(`[${scheme}] intro contrast`, (await page.evaluate(CONTRAST_SCAN)).length === 0, (await page.evaluate(CONTRAST_SCAN)).join(" | "));
      await axeCheck(page, `[${scheme}] intro`);
      await page.click("a:has-text('Next')");
      await page.waitForURL(/#\/intro\/2/); await page.waitForTimeout(150);
      await page.click("a:has-text('Next')");
      await page.waitForURL(/#\/intro\/3/); await page.waitForTimeout(150);
      ok(`[${scheme}] intro slide 3`, (await txt(page, "h1")) === "Ready when weather turns");
      await page.click("button:has-text('Get started')");
      await page.waitForURL(/#\/setup\/1/); await page.waitForTimeout(150);
      await page.reload();
      ok(`[${scheme}] intro is only shown once`, /#\/setup\/1/.test(page.url()));
      ok(`[${scheme}] no tab bar during setup`, (await page.locator(".tabbar").count()) === 0);
      await page.screenshot({ path: `${SHOTS}/${scheme}-1-setup1.png` });
      ok(`[${scheme}] setup contrast`, (await page.evaluate(CONTRAST_SCAN)).length === 0);
      await axeCheck(page, `[${scheme}] setup1`);

      await page.click("button[aria-label='One more: Adults and teens']");
      ok(`[${scheme}] stepper change is announced`, (await page.waitForFunction(() => document.getElementById("announce").textContent.includes("Adults and teens: 3")).catch(() => null)) !== null);
      await page.click("button[aria-label='One fewer: Adults and teens']");
      await page.click("text=Next");
      await page.click("text=No pets");
      await page.click("#locForm button[type=submit]");
      ok(`[${scheme}] empty search message`, (await txt(page, ".loc-status")).includes("Type a city"));
      await page.fill("#locInput", "20052");
      await page.click("#locForm button[type=submit]");
      await page.waitForSelector(".loc-status strong");
      ok(`[${scheme}] place found`, (await txt(page, ".loc-status")).includes("Washington, DC"));
      await page.click("a.btn.big:has-text('Next')");
      await page.screenshot({ path: `${SHOTS}/${scheme}-1b-setup4.png` });
      await axeCheck(page, `[${scheme}] setup4`);
      await page.click("text=Show my kit");
      await page.waitForURL(/#\/home/); await page.waitForTimeout(150);
      await page.waitForTimeout(250);

      const answer = await txt(page, ".answer");
      ok(`[${scheme}] answer (2 adults, 3 days)`, answer === "You need 6 gallons of water, food for 3 days and 18 other things, about $302.", answer);
      ok(`[${scheme}] no banner without alerts`, (await page.locator(".banner").count()) === 0);
      ok(`[${scheme}] tab bar with Home active`, (await page.locator(".tabbar a[aria-current='page']").innerText()).includes("Home"));
      ok(`[${scheme}] a tile per section (4 for 2 adults, no pets, no area risks)`, (await page.locator(".tiles .tile").count()) === 4);
      ok(`[${scheme}] place pill shows the place`, (await txt(page, ".place-pill")).includes("Washington, DC"));
      ok(`[${scheme}] setup-done tracked`, await page.evaluate(() => window.readyEvents.some((e) => e.name === "setup-done")));
      await page.screenshot({ path: `${SHOTS}/${scheme}-2-home.png`, fullPage: true });
      ok(`[${scheme}] home contrast`, (await page.evaluate(CONTRAST_SCAN)).length === 0, (await page.evaluate(CONTRAST_SCAN)).join(" | "));
      await axeCheck(page, `[${scheme}] home`);

      await page.click("text=Make it 2 weeks");
      ok(`[${scheme}] extend to 2 weeks`, (await txt(page, ".answer")) === "You need 28 gallons of water, food for 14 days and 18 other things, about $501.");
      ok(`[${scheme}] new answer is announced`, (await page.waitForFunction(() => document.getElementById("announce").textContent.includes("28 gallons")).catch(() => null)) !== null);
      await page.click("text=Back to 3 days");

      // Share
      await page.click("button[data-action=share]");
      await page.waitForSelector(".share-note");
      const clip = await page.evaluate(() => navigator.clipboard.readText());
      ok(`[${scheme}] share copies a kit link`, /^https:\/\/danielawotoye\.github\.io\/kitwise\/#\/kit\/[A-Za-z0-9_-]+$/.test(clip), clip);
      ok(`[${scheme}] share note shown`, (await txt(page, ".share-note")).includes("Link copied"));
      ok(`[${scheme}] share link has no place in it`, !Buffer.from(clip.split("/kit/")[1].replace(/-/g, "+").replace(/_/g, "/"), "base64").toString().includes("Washington"));

      // List: shop links, disclosure, estimates, tracking
      await page.click(".tabbar a:has-text('My kit')"); await page.waitForTimeout(150);
      await page.waitForURL(/#\/list/); await page.waitForTimeout(150);
      ok(`[${scheme}] my kit lists sections`, (await page.locator(".row-list .row-card").count()) === 4);
      await page.screenshot({ path: `${SHOTS}/${scheme}-3a-mykit.png`, fullPage: true });
      ok(`[${scheme}] my kit contrast`, (await page.evaluate(CONTRAST_SCAN)).length === 0, (await page.evaluate(CONTRAST_SCAN)).join(" | "));
      await axeCheck(page, `[${scheme}] my kit`);
      await page.click("a.row-card:has-text('Water and food')");
      await page.waitForURL(/#\/cat\/water/); await page.waitForTimeout(150);
      ok(`[${scheme}] disclosure without tag says prices are estimates, no commission claim`,
        (await txt(page, ".disclosure")) === "Prices here are Kitwise's rough estimates, not store prices.");
      const waterHref = await page.locator(".item:has-text('2.5-gallon jug') a.shop").getAttribute("href");
      ok(`[${scheme}] water has an Amazon search link, untagged`, waterHref.startsWith("https://www.amazon.com/s?k=") && !waterHref.includes("tag="), waterHref);
      ok(`[${scheme}] untagged link is not marked sponsored`, (await page.locator(".item:has-text('2.5-gallon jug') a.shop").getAttribute("rel")) === "noopener");
      const [popup] = await Promise.all([page.waitForEvent("popup"), page.click(".item:has-text('2.5-gallon jug') a.shop")]);
      await popup.close();
      ok(`[${scheme}] shop click tracked`, await page.evaluate(() => window.readyEvents.some((e) => e.name === "shop" && e.detail === "water")));
      await page.goto(BASE + "#/cat/aid");
      ok(`[${scheme}] no shop link on medicine or prescriptions`, (await page.locator(".item:has-text('Basic medicine') a.shop, .item:has-text('Prescription medications') a.shop").count()) === 0);
      await page.goto(BASE + "#/cat/power");
      await page.check("input[data-have='radio']");
      ok(`[${scheme}] no shop link on items you already have`, (await page.locator(".item:has-text('NOAA weather radio') a.shop").count()) === 0);
      await page.uncheck("input[data-have='radio']");
      await page.click("#showMath");
      await page.click("#editPrices");
      ok(`[${scheme}] math and price boxes on demand`, (await page.locator(".item-math").count()) > 0 && (await page.locator("input[data-price]").count()) > 0);
      await page.screenshot({ path: `${SHOTS}/${scheme}-3-list.png`, fullPage: true });
      ok(`[${scheme}] list contrast`, (await page.evaluate(CONTRAST_SCAN)).length === 0, (await page.evaluate(CONTRAST_SCAN)).join(" | "));
      await axeCheck(page, `[${scheme}] list`);

      await page.click("#editPrices");
      await page.click("#showMath");
      // Copy list never carries affiliate links (Amazon: no links in texts/emails)
      await page.goto(BASE + "#/list");
      await page.click("button[data-action=copy]");
      await page.waitForTimeout(150);
      const copied = await page.evaluate(() => navigator.clipboard.readText());
      ok(`[${scheme}] copied shopping list has no Amazon links`, copied.startsWith("Kitwise shopping list") && !/amazon/i.test(copied));

      // Print: every category shows, shop links and controls hide
      await page.emulateMedia({ media: "print" });
      ok(`[${scheme}] print shows the whole checklist`, (await page.locator(".print-sheet").isVisible()) && (await page.locator(".print-sheet li").count()) === 22);
      ok(`[${scheme}] print has no Amazon links`, (await page.locator(".print-sheet a").count()) === 0 && !/amazon/i.test(await page.locator(".print-sheet").innerText()));
      ok(`[${scheme}] print hides the tab bar and screen bits`, !(await page.locator(".tabbar").isVisible()) && !(await page.locator(".row-list").isVisible()));
      await page.screenshot({ path: `${SHOTS}/${scheme}-4-print.png`, fullPage: true });
      await page.emulateMedia({ media: "screen" });
      ok(`[${scheme}] checklist hidden on screen`, !(await page.locator(".print-sheet").isVisible()));

      // Budget, upkeep, tune, alerts, more, about
      await page.click(".tabbar a:has-text('Budget')"); await page.waitForTimeout(150);
      ok(`[${scheme}] budget donut has a slice per section`, (await page.locator(".donut circle[class^='seg-']").count()) === 4);
      ok(`[${scheme}] budget total matches answer`, (await page.locator(".donut-num").textContent()) === "$302");
      ok(`[${scheme}] budget screen view counted (name only)`, await page.evaluate(() => (window.__gc || []).some((o) => o.path === "/screen/budget")));
      // "What I can spare" is the default: $40 every 2 weeks.
      const sum = async () => (await txt(page, ".plan-sum"));
      ok(`[${scheme}] spare mode is default`, (await page.getAttribute("button[data-by='spare']", "aria-pressed")) === "true");
      ok(`[${scheme}] $40 a paycheck -> 8 paychecks, ~4 months`, (await sum()) === "8 paychecks at $40 each: about 4 months.", await sum());
      const tripsOk = await page.evaluate(() => { // every trip is affordable: money spent so far <= paycheck number x $/paycheck
        let spent = 0, good = true;
        document.querySelectorAll(".trip").forEach((t) => {
          spent += Number(t.querySelector(".trip-total").textContent.replace(/[$,]/g, ""));
          const n = Number(t.querySelector("h2").textContent.replace(/\D/g, ""));
          if (spent > n * 40 + 2) good = false; // +2: trip totals are rounded
        });
        return good;
      });
      ok(`[${scheme}] no trip costs more than what's been saved`, tripsOk);
      ok(`[${scheme}] a trip says which section is done`, (await page.locator(".trip-done").count()) >= 1);
      await page.click("button[data-spare='75']"); await page.click("button[data-every='weekly']");
      ok(`[${scheme}] $75 weekly -> 5 paychecks, ~5 weeks`, (await sum()) === "5 paychecks at $75 each: about 5 weeks.", await sum());
      await page.fill("#spareInput", "100"); await page.press("#spareInput", "Enter"); await page.locator("#spareInput").blur(); await page.waitForTimeout(100);
      ok(`[${scheme}] custom $100 -> 4 paychecks`, (await sum()).startsWith("4 paychecks at $100"), await sum());
      await page.screenshot({ path: `${SHOTS}/${scheme}-4a-budget-spare.png`, fullPage: true });
      ok(`[${scheme}] spare mode contrast`, (await page.evaluate(CONTRAST_SCAN)).length === 0, (await page.evaluate(CONTRAST_SCAN)).join(" | "));
      await axeCheck(page, `[${scheme}] budget spare`);
      await page.click("button[data-by='split']");
      await page.click("button[data-pay='2']");
      ok(`[${scheme}] plan splits in 2`, (await page.locator(".trip").count()) === 2);
      await page.screenshot({ path: `${SHOTS}/${scheme}-4b-budget.png`, fullPage: true });
      ok(`[${scheme}] budget contrast`, (await page.evaluate(CONTRAST_SCAN)).length === 0, (await page.evaluate(CONTRAST_SCAN)).join(" | "));
      await axeCheck(page, `[${scheme}] budget`);
      await page.click(".tabbar a:has-text('Alerts')"); await page.waitForTimeout(150);
      ok(`[${scheme}] alerts page: all clear`, (await txt(page, ".clear-card")).includes("No active alerts for Washington, DC"));
      await axeCheck(page, `[${scheme}] alerts`);
      await page.click(".tabbar a:has-text('More')"); await page.waitForTimeout(150);
      ok(`[${scheme}] more menu`, (await page.locator(".menu .row-card").count()) >= 6);
      await page.screenshot({ path: `${SHOTS}/${scheme}-4c-more.png`, fullPage: true });
      await axeCheck(page, `[${scheme}] more`);
      await page.click("a.row-card:has-text('Keep it fresh')"); await page.waitForTimeout(150);
      await page.click("button[data-checked='water']");
      ok(`[${scheme}] upkeep checked today`, (await page.locator(".pill.ok").count()) === 1);
      await axeCheck(page, `[${scheme}] upkeep`);
      await page.goto(BASE + "#/tune");
      await page.click("button[data-threat='hurricane']");
      ok(`[${scheme}] threat chip toggles`, (await page.locator("button[data-threat='hurricane'][aria-pressed='true']").count()) === 1);
      await page.click("button[data-threat='hurricane']");
      await axeCheck(page, `[${scheme}] tune`);
      await page.goto(BASE + "#/about");
      const about = await txt(page, ".screen");
      ok(`[${scheme}] about: no commission claim before sign-up`, !about.includes("As an Amazon Associate") && about.includes("anonymous visits") && about.includes("no cookies"));
      ok(`[${scheme}] about: not affiliated with FEMA/Ready.gov`, about.includes("not affiliated with FEMA, Ready.gov"));
      ok(`[${scheme}] about: install help`, about.includes("Add to Home"));
      ok(`[${scheme}] about contrast`, (await page.evaluate(CONTRAST_SCAN)).length === 0);
      await axeCheck(page, `[${scheme}] about`);

      // Skip link
      await page.goto(BASE + "#/home");
      await page.reload();
      await page.evaluate(() => document.activeElement && document.activeElement.blur());
      await page.keyboard.press("Tab");
      ok(`[${scheme}] skip link is first tab stop and visible`, (await page.evaluate(() => document.activeElement.id)) === "skip" && (await page.locator("#skip").boundingBox()).y >= 0);
      await page.keyboard.press("Enter");
      ok(`[${scheme}] skip link jumps to the heading`, (await page.evaluate(() => document.activeElement.tagName)) === "H1");

      // Phone widths + big text: nothing scrolls sideways
      for (const [w, big] of [[360, false], [360, true]]) {
        await page.setViewportSize({ width: w, height: 740 });
        await page.evaluate((b) => { document.documentElement.style.fontSize = b ? "150%" : ""; }, big);
        for (const h of ["#/home", "#/list", "#/cat/water", "#/budget", "#/alerts", "#/place", "#/more", "#/upkeep", "#/tune", "#/setup/1", "#/setup/3", "#/about"]) {
          await page.evaluate((x) => (location.hash = x), h);
          await page.waitForTimeout(60);
          const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
          ok(`[${scheme}] ${w}px${big ? " + 150% text" : ""}: no sideways scroll on ${h}`, over <= 0, `overflow ${over}px`);
        }
        if (big) await page.screenshot({ path: `${SHOTS}/${scheme}-5-bigtext-home.png`, fullPage: true });
      }
      await ctx.close();
    }

    /* ===== B. Opening a shared link, in a fresh browser ===== */
    {
      const ctx = await newCtx(browser, scheme, "none");
      const page = await ctx.newPage();
      page.on("pageerror", (e) => errors.push(`[${scheme}/shared] ${e.message}`));
      const code = Buffer.from(JSON.stringify({ p: [2, 0, 1, 0], d: [0, 1, 0, 0], k: "home", n: 7, t: ["heat"] })).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
      await page.goto(BASE + "#/kit/" + code);
      await page.waitForSelector("h1:has-text('A kit someone shared with you')");
      ok(`[${scheme}] shared link opens without setup`, true);
      const shAnswer = await txt(page, ".answer");
      ok(`[${scheme}] shared kit shows their answer`, /^You need \d+ gallons of water, food for 7 days/.test(shAnswer), shAnswer);
      ok(`[${scheme}] shared kit describes household`, (await txt(page, ".answer-for")).includes("2 adults, 1 kid and 1 dog"));
      ok(`[${scheme}] no tab bar on a shared kit`, (await page.locator(".tabbar").count()) === 0);
      await page.screenshot({ path: `${SHOTS}/${scheme}-6-shared.png`, fullPage: true });
      ok(`[${scheme}] shared contrast`, (await page.evaluate(CONTRAST_SCAN)).length === 0);
      await axeCheck(page, `[${scheme}] shared`);
      await page.click("text=Use this household");
      await page.waitForURL(/#\/home/); await page.waitForTimeout(150);
      ok(`[${scheme}] using a shared household lands on the same answer`, (await txt(page, ".answer")) === shAnswer);
      await page.goto(BASE + "#/kit/not-a-real-code");
      ok(`[${scheme}] broken share link explains itself`, (await txt(page, "h1")).includes("didn't work"));
      await ctx.close();
    }

    /* ===== C. Active alerts ===== */
    {
      const ctx = await newCtx(browser, scheme, "loud");
      const page = await ctx.newPage();
      page.on("pageerror", (e) => errors.push(`[${scheme}/alerts] ${e.message}`));
      await runSetup(page, { withPlace: true });
      await page.waitForSelector(".banner");
      ok(`[${scheme}] home alert card is warn level and names the warning`, (await txt(page, ".banner.warn .alert-event")).startsWith("Severe Thunderstorm Warning"));
      ok(`[${scheme}] home shows only the warning's steps, open`, (await page.locator(".banner details.steps").count()) === 1 && (await page.locator(".banner details.steps[open] summary").innerText()).includes("Do this now: Thunderstorm"));
      ok(`[${scheme}] alerts tab has a dot`, (await page.locator(".tabbar .tab-dot").count()) === 1);
      ok(`[${scheme}] water doubles for heat (12 gal)`, (await txt(page, ".answer")).startsWith("You need 12 gallons of water"));
      await page.screenshot({ path: `${SHOTS}/${scheme}-7-home-alert.png`, fullPage: true });
      ok(`[${scheme}] alert contrast`, (await page.evaluate(CONTRAST_SCAN)).length === 0, (await page.evaluate(CONTRAST_SCAN)).join(" | "));
      await axeCheck(page, `[${scheme}] alerts`);
      await page.click(".banner-link");
      await page.waitForURL(/#\/alerts/); await page.waitForTimeout(150);
      ok(`[${scheme}] alerts page lists all 3 with steps`, (await page.locator(".banner .alert-item").count()) === 3 && (await page.locator(".banner details.steps").count()) === 3 && (await page.locator(".banner details.steps[open]").count()) === 1);
      await page.screenshot({ path: `${SHOTS}/${scheme}-7b-alerts.png`, fullPage: true });
      ok(`[${scheme}] alerts page contrast`, (await page.evaluate(CONTRAST_SCAN)).length === 0, (await page.evaluate(CONTRAST_SCAN)).join(" | "));
      await axeCheck(page, `[${scheme}] alerts page`);
      await page.click(".banner-added a");
      await page.waitForURL(/#\/cat\/area/); await page.waitForTimeout(150);
      ok(`[${scheme}] area page shows alert items flagged`, (await page.locator(".item-flag").count()) > 0);
      await page.goto(BASE + "#/list");
      ok(`[${scheme}] "For your area" listed first during an alert`, (await txt(page, ".row-card")).startsWith("For your area"));
      await ctx.close();
    }

    /* ===== D. Pets get 7 days ===== */
    {
      const ctx = await newCtx(browser, scheme, "none");
      const page = await ctx.newPage();
      await page.goto(BASE + "#/setup/1");
      await page.waitForSelector("text=Who's in your household?");
      await page.click("text=Next");
      await page.click("button[aria-label='One more: Medium dogs']");
      await page.click("a.btn.big:has-text('Next')");
      await page.click("text=Skip for now");
      await page.click("text=Show my kit");
      ok(`[${scheme}] dog adds 7 days of water (9 gal)`, (await txt(page, ".answer")).startsWith("You need 9 gallons of water"));
      await page.goto(BASE + "#/cat/family");
      ok(`[${scheme}] pet food 7 days, no shop link`, (await txt(page, ".item:has-text('Pet food') .item-buy")).startsWith("7 days") && (await page.locator(".item:has-text('Pet food') a.shop").count()) === 0);
      await ctx.close();
    }
  }

  /* ===== E. After sign-up: tag + GoatCounter set ===== */
  {
    const ctx = await newCtx(browser, "light", "none", { tag: "readytest-20", goat: "readytest" });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => errors.push(`[tagged] ${e.message}`));
    await runSetup(page);
    ok("tagged: GoatCounter script loads", (await page.locator("script[src='https://gc.zgo.at/count.js']").count()) === 1);
    await page.goto(BASE + "#/cat/water");
    const disc = await txt(page, ".disclosure");
    ok("tagged: disclosure has Amazon's required sentence", disc.includes("As an Amazon Associate I earn from qualifying purchases."));
    const discBox = await page.locator(".disclosure").boundingBox();
    const firstShop = await page.locator("a.shop").first().boundingBox();
    ok("tagged: disclosure is on the first screen, above any shop link", discBox.y + discBox.height < 844 && discBox.y < firstShop.y);
    const a = page.locator(".item:has-text('2.5-gallon jug') a.shop");
    ok("tagged: link carries the tag", (await a.getAttribute("href")).includes("tag=readytest-20"));
    ok("tagged: link marked sponsored", (await a.getAttribute("rel")) === "sponsored noopener");
    const [popup] = await Promise.all([page.waitForEvent("popup"), a.click()]);
    await popup.close();
    const gc = await page.evaluate(() => window.__gc || []);
    ok("tagged: shop click sent to GoatCounter", gc.some((o) => o.path === "event/shop/water" && o.event === true), JSON.stringify(gc));
    await page.screenshot({ path: `${SHOTS}/tagged-list.png`, fullPage: true });
    await page.goto(BASE + "#/about");
    const about = await txt(page, ".screen");
    ok("tagged: about has disclosure + analytics note", about.includes("As an Amazon Associate") && about.includes("GoatCounter"));
    await ctx.close();
  }

  /* ===== F. SEO, manifest, preview image ===== */
  {
    const ctx = await newCtx(browser, "light", "none");
    const page = await ctx.newPage();
    await page.goto(BASE);
    const meta = await page.evaluate(() => ({
      desc: document.querySelector("meta[name=description]")?.content,
      ogImg: document.querySelector("meta[property='og:image']")?.content,
      tw: document.querySelector("meta[name='twitter:card']")?.content,
      canon: document.querySelector("link[rel=canonical]")?.href,
      ld: JSON.parse(document.querySelector("script[type='application/ld+json']").textContent)["@type"],
    }));
    ok("SEO: description, canonical, structured data", meta.desc && meta.canon === "https://danielawotoye.github.io/kitwise/" && meta.ld === "WebApplication");
    ok("SEO: social preview tags", meta.ogImg === "https://danielawotoye.github.io/kitwise/og-image.png" && meta.tw === "summary_large_image");
    const img = await page.request.get(BASE + "og-image.png");
    ok("preview image is served", img.ok() && (await img.body()).length > 10000);
    ok("sitemap is served", (await page.request.get(BASE + "sitemap.xml")).ok());
    const man = await (await page.request.get(BASE + "manifest.json")).json();
    ok("manifest: id, shortcuts, maskable icon", man.id && man.shortcuts.length === 2 && man.icons.some((i) => i.purpose === "maskable"));
    await ctx.close();
  }

  /* ===== G. Offline ===== */
  {
    const ctx = await newCtx(browser, "light", "loud");
    const page = await ctx.newPage();
    await runSetup(page, { withPlace: true });
    await page.waitForSelector(".banner");
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await page.waitForSelector(".banner");
    await page.waitForTimeout(400);
    ok("service worker cache is ready-v8", (await page.evaluate(async () => (await caches.keys()).join(","))) === "ready-v8");
    await ctx.setOffline(true);
    await page.reload();
    await page.waitForSelector(".answer", { timeout: 8000 });
    ok("offline reload works", true);
    await page.waitForSelector(".banner");
    ok("offline shows saved alerts 'as of'", (await txt(page, ".banner")).includes("as of"));
    await page.goto(BASE + "#/list");
    ok("offline deep route works", (await txt(page, "h1")).includes("My kit"));
    await ctx.close();
  }

  /* ===== H. Old saves still load ===== */
  {
    const ctx = await newCtx(browser, "light", "none");
    const page = await ctx.newPage();
    await page.addInitScript(() => {
      if (!localStorage.getItem("ready-plan-v1")) localStorage.setItem("ready-plan-v1", JSON.stringify({ setupDone: true, people: { adults: 3, older: 0, kids: 1, babies: 0 }, pets: { dogS: 0, dogM: 0, dogL: 0, cats: 0 }, kit: "home", days: 7, threats: ["winter"], have: { radio: true }, prices: { water: 5 }, paychecks: 2, upkeep: {}, openCats: {} }));
    });
    await page.goto(BASE);
    await page.waitForURL(/#\/home/); await page.waitForTimeout(150);
    ok("older save loads straight to home (no intro) with its settings", (await txt(page, ".answer-for")).includes("1 week, for 3 adults and 1 kid"));
    await page.goto(BASE + "#/plan");
    await page.waitForURL(/#\/budget/); await page.waitForTimeout(150);
    ok("old #/plan links land on Budget", true);
    await ctx.close();
  }

  await browser.close();
  server.close();
  console.log("\nJS errors:", errors.length ? errors : "none");
  const failed = results.filter((r) => !r.pass);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  if (failed.length) { console.log("FAILED:"); failed.forEach((f) => console.log(" - " + f.name + (f.extra ? "  -> " + f.extra : ""))); }
  process.exit(failed.length || errors.length ? 1 : 0);
})();
