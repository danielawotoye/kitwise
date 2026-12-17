/* ============================================================
   Kitwise: emergency kit planner
   ------------------------------------------------------------
   0. MONEY + SITE - affiliate tag, analytics code, site address.
                     Fill these in after you sign up (see README).
   1. CONSTANTS  - the numbers behind the kit. Tune these.
   2. STATE      - what the user picked, saved on this device.
   3. APIs       - Nominatim (place search) and the National
                   Weather Service (live alerts).
   4. ENGINE     - turns the household into a kit list.
   5. SCREENS    - icons, one function per screen, the tab bar and the router.
   6. EVENTS     - one click/change/submit listener for the whole app.
   ============================================================ */

/* ================= 0. MONEY + SITE ================= */

// Anything that still starts with "YOUR" counts as not set yet.
// Amazon Associates tracking ID, like "readykit-20". Not set: shop links still work, just earn nothing,
// and the commission sentence stays hidden.
const AMAZON_TAG = "YOURTAG-20";
// GoatCounter site code (free, no cookies). "readykit" sends counts to https://readykit.goatcounter.com
const GOATCOUNTER_CODE = "danielawo";  // dashboard: https://danielawo.goatcounter.com
// The live address, used in share links and the printed checklist.
const SITE_URL = "https://danielawotoye.github.io/ready/";

// What to search Amazon for, per item (keyed by the item's price key). Generic words, no brands.
// Items left out on purpose: medicine, baby formula and pet food (people should buy what they
// already use), paper maps (buy locally), and every no-cost reminder.
const SHOP_SEARCH = {
  water: "2.5 gallon drinking water jug", waterBag: "bottled water 24 pack 16.9 oz",
  cans: "canned soup 4 pack", pb: "peanut butter 16 oz", bars: "granola bars 12 count", trail: "trail mix 16 oz",
  opener: "manual can opener", diapers: "diapers", flashlight: "LED flashlight 2 pack",
  batteries: "AA batteries 24 pack", radio: "hand crank NOAA weather radio", powerbank: "portable phone power bank",
  firstaid: "first aid kit", masks: "N95 respirator masks", whistle: "emergency whistle", multitool: "multi tool",
  sheeting: "plastic sheeting and duct tape", wipes: "wet wipes", bags: "heavy duty trash bags with ties",
  blankets: "emergency mylar blankets", docs: "waterproof document pouch", warmers: "hand warmers",
  icemelt: "ice melt", tarp: "heavy duty tarp", bin: "waterproof storage bin", electrolytes: "electrolyte powder packets",
  fan: "battery operated fan", drybag: "dry bag", lantern: "battery lantern", cooler: "cooler",
};

/* ================= 1. CONSTANTS ================= */

// Water: 1 gallon per person per day (Ready.gov and Red Cross).
const WATER_GAL_PER_PERSON_DAY = 1;
// Ready.gov: "In very hot temperatures, water needs can double."
const HEAT_WATER_MULTIPLIER = 2;
// Pets: dogs drink about ½ to 1 oz per pound a day; we use the safe end (1 oz).
// Cats drink about 5 to 10 oz a day; we use 10.
const DOG_OZ_PER_LB_DAY = 1;
const CAT_OZ_PER_DAY = 10;
// ASPCA: pack 7 to 10 days of food and water for each pet. We use the low end, even for a 3-day kit.
const PET_MIN_DAYS = 7;
const OZ_PER_GAL = 128;
const LB_PER_GAL = 8.34;

// v2 interface numbers.
const DEFAULT_DAYS = 3;                      // the first answer people see
const EXTEND_DAYS = 14;                      // what "Make it 2 weeks" jumps to
const DAY_OPTIONS = [3, 7, 14];              // choices on the Tune screen
const DAY_LABELS = { 3: "3 days", 7: "1 week", 14: "2 weeks" };
const PAYCHECK_OPTIONS = [1, 2, 3, 4, 6];    // buying-plan splits ("Even split")
const SPARE_OPTIONS = [20, 40, 75, 150];     // quick picks for "I can spare $__ a paycheck"
const DEFAULT_SPARE = 40;
const PAY_EVERY = {                          // how often people get paid, in days (for "about N weeks")
  weekly:   { label: "Weekly",        days: 7 },
  biweekly: { label: "Every 2 weeks", days: 14 },
  twice:    { label: "Twice a month", days: 365 / 24 },
  monthly:  { label: "Monthly",       days: 365 / 12 },
};
const SETUP_STEPS = 4;
const SEARCH_GAP_MS = 1100;                  // Nominatim: max 1 request per second

// Calories per day by person type. Inside the ranges in USDA's Dietary Guidelines
// (adult women 1,600-2,400, men 2,000-3,000, kids 2-12 roughly 1,000-2,000; less after 60).
const CALORIES = { adults: 2000, older: 1800, kids: 1400 };
// Estimates (no official source gives a number). Shown as estimates in the app.
const DIAPERS_PER_BABY_DAY = 8;
const BATTERIES_PER_PERSON_DAY = 1;

const PEOPLE = {
  adults: { label: "Adults and teens", note: "13 and up" },
  older:  { label: "Older adults",     note: "65 and up" },
  kids:   { label: "Kids",             note: "2 to 12" },
  babies: { label: "Babies",           note: "under 2" },
};

const PETS = {
  dogS: { label: "Small dogs",  note: "under 25 lb", lb: 20 },
  dogM: { label: "Medium dogs", note: "25 to 60 lb", lb: 45 },
  dogL: { label: "Large dogs",  note: "over 60 lb",  lb: 85 },
  cats: { label: "Cats",        note: "",            lb: 0 },
};

// Threats. "match" decides which NWS alert names switch each one on.
const THREATS = {
  hurricane: { label: "Hurricanes",       match: /hurricane|tropical storm|storm surge/i },
  winter:    { label: "Snow and ice",     match: /winter|blizzard|ice storm|snow|freez|frost|wind chill|extreme cold|cold weather/i },
  heat:      { label: "Extreme heat",     match: /heat/i },
  flood:     { label: "Flooding",         match: /flood/i },
  outage:    { label: "Power outages",    match: /high wind|severe thunderstorm|extreme wind|ice storm|hurricane|tropical storm/i },
  tornado:   { label: "Tornadoes",        match: /tornado/i },
  wildfire:  { label: "Wildfire and smoke", match: /red flag|fire weather|fire warning|smoke|air quality/i },
  earthquake:{ label: "Earthquakes",      match: /earthquake/i },
};

// "What to do now" steps, shown in the alert banner. Each NWS alert uses the FIRST
// hazard whose pattern matches its name. Wording is ours; the advice is from the linked page.
const HAZARD_STEPS = [
  { id: "tornado", label: "Tornado", match: /tornado/i, url: "https://www.ready.gov/tornadoes", steps: [
    "Go to a basement, safe room or small interior room on the lowest floor, away from windows.",
    "Cover your head and neck with your arms, or with blankets or a mattress.",
    "A car or a highway overpass is not a safe place to shelter." ] },
  { id: "hurricane", label: "Hurricane", match: /hurricane|tropical storm|storm surge/i, url: "https://www.ready.gov/hurricanes", steps: [
    "Leave right away if officials order an evacuation. Take your go-bag.",
    "If you stay, shelter in an interior room away from windows and doors.",
    "Run generators, grills and camp stoves only outdoors, at least 20 feet from windows and doors." ] },
  { id: "flood", label: "Flooding", match: /flood/i, url: "https://www.ready.gov/floods", steps: [
    "Never walk, swim or drive through floodwater. Six inches of moving water can knock you down.",
    "Move to higher ground or a higher floor.",
    "Evacuate if officials tell you to, and stay off bridges over fast-moving water." ] },
  { id: "heat", label: "Extreme heat", match: /heat/i, url: "https://www.ready.gov/heat", steps: [
    "Drink plenty of water, even if you're not thirsty.",
    "Stay somewhere air-conditioned. Call 211 or your local emergency office to find a cooling center.",
    "Never leave people or pets in a closed car." ] },
  { id: "fire", label: "Wildfire and smoke", match: /red flag|fire|smoke|air quality/i, url: "https://www.ready.gov/wildfires", steps: [
    "Leave immediately if authorities tell you to evacuate.",
    "Keep smoke out: close windows and doors, and wear an N95 mask if you have one.",
    "Check air quality at airnow.gov and keep your phone charged." ] },
  { id: "winter", label: "Winter storm or cold", match: /winter|blizzard|ice storm|snow|wind chill|extreme cold|cold weather/i, url: "https://www.ready.gov/winter-weather", steps: [
    "Stay off the roads if you can. If you get stuck in your car, stay inside it.",
    "Limit time outside, dress in layers, and watch for signs of frostbite and hypothermia.",
    "Run generators only outdoors, and never heat your home with a gas stove or oven." ] },
  { id: "thunder", label: "Thunderstorm", match: /thunderstorm|lightning/i, url: "https://www.ready.gov/thunderstorms-lightning", steps: [
    "When thunder roars, go indoors: into a building or a car with a roof.",
    "Stay away from windows and doors.",
    "Avoid running water and anything plugged into an outlet." ] },
  { id: "wind", label: "High wind (power may go out)", match: /high wind|extreme wind/i, url: "https://www.ready.gov/power-outages", steps: [
    "If the power goes out, keep the fridge and freezer closed. A fridge keeps food cold about 4 hours, a full freezer about 48.",
    "Use generators only outdoors, away from windows. Never heat your home with a gas stove or oven.",
    "Unplug appliances and electronics so a power surge doesn't damage them." ] },
  { id: "quake", label: "Earthquake", match: /earthquake/i, url: "https://www.ready.gov/earthquakes", steps: [
    "Drop to your hands and knees, cover your head and neck, and hold on until the shaking stops.",
    "If you're inside, stay inside. Don't run outside or stand in a doorway.",
    "Expect aftershocks. Drop, cover and hold on again." ] },
];

const SOURCES = {
  ready:    { label: "Ready.gov",     url: "https://www.ready.gov/kit" },
  water:    { label: "Ready.gov",     url: "https://www.ready.gov/water" },
  redcross: { label: "Red Cross",     url: "https://www.redcross.org/get-help/how-to-prepare-for-emergencies/survival-kit-supplies.html" },
  pets:     { label: "vet guideline", url: "https://web4.lifelearn.com/?p=1837" },
  aspca:    { label: "ASPCA",         url: "https://www.aspca.org/pet-care/general-pet-care/disaster-preparedness" },
  usda:     { label: "USDA calorie guide", url: "https://www.fda.gov/media/112972/download" },
  cdcbaby:  { label: "CDC",           url: "https://www.cdc.gov/nutrition/emergencies-infant-feeding/checklist.html" },
};

// Default prices per pack. Rough big-box-store estimates; users can edit them.
const PRICES = {
  water: 4.5, waterBag: 6, cans: 7, pb: 3.5, bars: 7, trail: 8, opener: 5,
  formula: 6, diapers: 14, petfood: 2, leash: 15,
  flashlight: 12, batteries: 16, radio: 30, powerbank: 22, lantern: 20, cooler: 30,
  firstaid: 25, otc: 15, masks: 15,
  whistle: 6, multitool: 15, sheeting: 18, wipes: 5, bags: 9, blankets: 8, docs: 10, map: 6,
  warmers: 10, icemelt: 12, tarp: 15, bin: 12, electrolytes: 12, fan: 20, drybag: 15,
};

// Upkeep: how often to check each part of the kit.
const UPKEEP = [
  { id: "water",     label: "Stored water",            months: 6,  note: "Water you bottled yourself: replace every 6 months. Store-bought: go by the date on the bottle.", src: "water" },
  { id: "food",      label: "Food",                    months: 12, note: "Check use-by dates and swap out anything close.", src: "ready" },
  { id: "batteries", label: "Batteries and power banks", months: 6, note: "Test the flashlights and radio, and recharge power banks.", src: null },
  { id: "meds",      label: "First aid and medications", months: 12, note: "Replace expired meds and restock anything you used.", src: "ready" },
  { id: "whole",     label: "Whole kit review",        months: 12, note: "Re-think what your household needs once a year.", src: "ready" },
];

const STORAGE_KEY = "ready-plan-v1";
const NWS = "https://api.weather.gov";
const NOMINATIM = "https://nominatim.openstreetmap.org/search";

/* ================= 2. STATE ================= */

function defaultState() {
  return {
    people: { adults: 2, older: 0, kids: 0, babies: 0 },
    pets: { dogS: 0, dogM: 0, dogL: 0, cats: 0 },
    kit: "home",
    days: DEFAULT_DAYS,
    threats: [],
    location: null,                   // { lat, lon, label }
    alerts: null,                     // { items: [...], fetchedAt, label }
    have: {},
    prices: {},
    showMath: false,
    paychecks: 3,
    planBy: "spare",                  // "spare" (I can spare $__ a paycheck) or "split" (even split)
    spare: DEFAULT_SPARE,             // dollars per paycheck
    payEvery: "biweekly",             // key of PAY_EVERY
    upkeep: {},
    introSeen: false,                 // has the person seen the 3 intro slides?
    setupDone: false,                 // has the person finished the 4 setup screens?
    editPrices: false,                // price boxes are hidden until asked for
    openCats: {},                     // which kit-list categories are expanded
  };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultState();
    const saved = JSON.parse(raw);
    const d = defaultState();
    const merged = { ...d, ...saved, people: { ...d.people, ...saved.people }, pets: { ...d.pets, ...saved.pets } };
    // v1 saves have no setupDone and a 14-day default nobody chose. Start v2 at 3 days.
    if (!saved.setupDone) merged.days = DEFAULT_DAYS;
    return merged;
  } catch (e) {
    return defaultState();
  }
}

function saveState() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) { /* storage blocked: app still works */ }
}

let state = loadState();

/* ================= HELPERS ================= */

const $ = (id) => document.getElementById(id);
const roundMoney = (n) => "$" + Math.round(n).toLocaleString();
const plural = (n, one, many) => `${n} ${n === 1 ? one : many || one + "s"}`;
const priceOf = (key) => (typeof state.prices[key] === "number" ? state.prices[key] : PRICES[key]);

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function fmtTime(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return "";
  return d.toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" });
}

// src can be one key ("ready") or a list (["redcross", "usda"]).
function sourceLink(key) {
  const keys = Array.isArray(key) ? key : [key];
  return keys.map((k) => SOURCES[k]).filter(Boolean)
    .map((s) => ` <a href="${s.url}" target="_blank" rel="noopener">${s.label}</a>`).join(" ·");
}

const isSet = (v) => !!v && !/^YOUR/.test(v);
const affiliateOn = () => isSet(AMAZON_TAG);

// A plain Amazon search link. With a tag it's an affiliate link (Amazon requires the link to
// clearly go to Amazon, so no redirects or link shorteners).
function shopUrl(l) {
  const q = SHOP_SEARCH[l.price];
  if (!q || l.reminder) return "";
  return `https://www.amazon.com/s?k=${encodeURIComponent(q)}${affiliateOn() ? `&tag=${encodeURIComponent(AMAZON_TAG)}` : ""}`;
}

// Click tracking. FOR: knowing which features and items people actually use.
// Keeps the last 50 events in window.readyEvents (handy for testing), and sends them to
// GoatCounter only if GOATCOUNTER_CODE is set. No cookies, nothing personal.
const readyEvents = [];
window.readyEvents = readyEvents;
function track(name, detail) {
  readyEvents.push({ name, detail: detail || "", at: Date.now() });
  if (readyEvents.length > 50) readyEvents.shift();
  if (!isSet(GOATCOUNTER_CODE)) return;
  try {
    if (window.goatcounter && window.goatcounter.count) {
      window.goatcounter.count({ path: `event/${name}${detail ? "/" + detail : ""}`, title: name, event: true });
    }
  } catch (e) { /* counting must never break the app */ }
}
// Screen views. FOR: seeing which screens people open (Budget? Alerts?). Hash routes don't
// reload the page, so GoatCounter can't see them on its own. Sends only the screen name
// (never a share code), once per change. Example: opening Budget sends "/screen/budget".
let lastScreen = "";
function trackScreen(r) {
  const key = r.name === "cat" ? `cat/${r.arg}` : r.name;
  if (key === lastScreen) return;
  lastScreen = key;
  readyEvents.push({ name: "screen", detail: key, at: Date.now() });
  if (readyEvents.length > 50) readyEvents.shift();
  if (!isSet(GOATCOUNTER_CODE)) return;
  try {
    if (window.goatcounter && window.goatcounter.count) window.goatcounter.count({ path: `/screen/${key}`, title: key });
  } catch (e) { /* counting must never break the app */ }
}
function loadAnalytics() {
  if (!isSet(GOATCOUNTER_CODE)) return;
  const sc = document.createElement("script");
  sc.async = true;
  sc.src = "https://gc.zgo.at/count.js";
  sc.dataset.goatcounter = `https://${GOATCOUNTER_CODE}.goatcounter.com/count`;
  document.head.appendChild(sc);
}

// Share codes. FOR: putting a household in a link without a server.
// Example: {p:[2,0,0,0], d:[0,1,0,0], k:"home", n:3, t:["heat"]} -> JSON -> base64 -> "eyJwIjpb..."
// Only the household goes in the link: never the place, prices or checkmarks.
function encodeShare(st) {
  const P = st.people, D = st.pets;
  const data = { p: [P.adults, P.older, P.kids, P.babies], d: [D.dogS, D.dogM, D.dogL, D.cats], k: st.kit, n: st.days, t: st.threats };
  return btoa(JSON.stringify(data)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function decodeShare(code) {
  try {
    const b64 = code.replace(/-/g, "+").replace(/_/g, "/");
    const data = JSON.parse(atob(b64 + "===".slice((b64.length + 3) % 4)));
    const n4 = (a) => Array.isArray(a) && a.length === 4 && a.every((x) => Number.isInteger(x) && x >= 0 && x <= 20);
    if (!n4(data.p) || !n4(data.d) || !["home", "bag"].includes(data.k) || !DAY_OPTIONS.includes(data.n)) return null;
    const threats = Array.isArray(data.t) ? data.t.filter((t) => THREATS[t]) : [];
    if (data.p.reduce((a, b) => a + b, 0) + data.d.reduce((a, b) => a + b, 0) === 0) return null;
    return {
      people: { adults: data.p[0], older: data.p[1], kids: data.p[2], babies: data.p[3] },
      pets: { dogS: data.d[0], dogM: data.d[1], dogL: data.d[2], cats: data.d[3] },
      kit: data.k, days: data.n, threats,
    };
  } catch (e) {
    return null;
  }
}
const shareLink = () => `${SITE_URL}#/kit/${encodeShare(state)}`;

// Run fn as if `over` were the saved state (for showing someone else's kit), then put ours back.
function withState(over, fn) {
  const mine = state;
  state = { ...defaultState(), ...over, have: {}, prices: {}, location: null, alerts: null };
  try { return fn(); } finally { state = mine; }
}

/* ================= 3. APIs ================= */

// Turn "20052" or "Miami, FL" into coordinates. Only runs when the user presses Find
// (Nominatim's rules: no search-as-you-type, at most 1 request per second).
async function searchPlace(query) {
  const url = `${NOMINATIM}?format=jsonv2&addressdetails=1&countrycodes=us&limit=1&q=${encodeURIComponent(query)}`;
  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error("search-failed");
  const data = await res.json();
  if (!data.length) throw new Error("not-found");
  const a = data[0].address || {};
  const place = a.city || a.town || a.village || a.hamlet || a.suburb || a.county;
  const iso = a["ISO3166-2-lvl4"] || ""; // e.g. "US-DC"
  const st = iso.startsWith("US-") ? iso.slice(3) : a.state;
  const label = [place, st].filter(Boolean).join(", ") || data[0].display_name;
  return { lat: Number(data[0].lat), lon: Number(data[0].lon), label };
}

// Name a GPS position ("Arlington, VA") using the NWS points endpoint.
async function nameForPoint(lat, lon) {
  try {
    const res = await fetch(`${NWS}/points/${lat.toFixed(4)},${lon.toFixed(4)}`, { headers: { Accept: "application/geo+json" } });
    if (!res.ok) return "Your location";
    const data = await res.json();
    const rel = data.properties && data.properties.relativeLocation && data.properties.relativeLocation.properties;
    return rel ? `${rel.city}, ${rel.state}` : "Your location";
  } catch (e) {
    return "Your location";
  }
}

// Active weather alerts for a point. Only covers the US.
async function fetchAlerts(lat, lon) {
  const res = await fetch(`${NWS}/alerts/active?point=${lat.toFixed(4)},${lon.toFixed(4)}`, { headers: { Accept: "application/geo+json" } });
  if (res.status === 400 || res.status === 404) throw new Error("outside-us");
  if (!res.ok) throw new Error("nws-failed");
  const data = await res.json();
  const seen = new Set();
  return (data.features || [])
    .map((f) => f.properties || {})
    .filter((p) => p.event && !seen.has(p.event) && seen.add(p.event))
    .map((p) => ({
      event: p.event,
      headline: p.headline || "",
      severity: p.severity || "",
      ends: p.ends || p.expires || "",
      area: p.areaDesc || "",
      sender: p.senderName || "",
    }));
}

function alertLevel(event) {
  if (/warning/i.test(event)) return "warn";
  if (/watch/i.test(event)) return "watch";
  return "advisory";
}

// Alerts that haven't ended yet (matters when we show a saved copy offline).
function liveAlerts() {
  if (!state.alerts) return [];
  const now = Date.now();
  return state.alerts.items.filter((a) => !a.ends || new Date(a.ends).getTime() > now);
}

// Which threats the current alerts switch on, and which alert caused each.
function alertThreats() {
  const out = {};
  liveAlerts().forEach((a) => {
    Object.entries(THREATS).forEach(([key, t]) => {
      if (t.match.test(a.event) && !out[key]) out[key] = a.event;
    });
  });
  return out;
}

/* ================= 4. ENGINE ================= */

function computeKit() {
  const P = state.people;
  const days = state.kit === "bag" ? 3 : state.days;
  const humans = P.adults + P.older + P.kids + P.babies;
  const nonBaby = P.adults + P.older + P.kids;
  const grownUps = P.adults + P.older;
  const dogs = state.pets.dogS + state.pets.dogM + state.pets.dogL;
  const cats = state.pets.cats;
  const fromAlert = alertThreats();
  const picked = new Set(state.threats);
  const has = (t) => picked.has(t) || !!fromAlert[t];
  const isBag = state.kit === "bag";

  const lines = [];
  // need = how many units you need; per = units in one pack.
  function add(line) {
    const packs = line.reminder ? 0 : Math.ceil(line.need / line.per);
    const cost = line.reminder ? 0 : packs * priceOf(line.price);
    lines.push({ ...line, packs, cost });
  }
  function threatNote(t) {
    return fromAlert[t] ? `Added because of the ${fromAlert[t]} for your area.` : `Because you picked ${THREATS[t].label.toLowerCase()}.`;
  }
  const threatPriority = (t) => (fromAlert[t] ? 0 : 3);

  if (humans + dogs + cats === 0) return { lines, days, humans, totals: totalsFor(lines), fromAlert, waterGal: 0 };

  /* --- Water --- */
  const heatX = has("heat") ? HEAT_WATER_MULTIPLIER : 1;
  const humanGal = humans * WATER_GAL_PER_PERSON_DAY * heatX * days;
  const petOzDay = state.pets.dogS * PETS.dogS.lb + state.pets.dogM * PETS.dogM.lb + state.pets.dogL * PETS.dogL.lb;
  const petDays = Math.max(days, PET_MIN_DAYS);
  const petGal = ((petOzDay * DOG_OZ_PER_LB_DAY + cats * CAT_OZ_PER_DAY) / OZ_PER_GAL) * petDays;
  const waterGal = humanGal + petGal;
  const per = isBag ? 3.17 : 2.5; // 24 × 16.9 oz bottles = 3.17 gal
  let waterMath = `${humans} ${humans === 1 ? "person" : "people"} × 1 gal × ${days} days${heatX > 1 ? " × 2 for heat" : ""} = ${round1(humanGal)} gal`;
  if (petGal > 0) waterMath += `, plus ${round1(petGal)} gal for pets (dogs ~1 oz per lb a day, cats ~10 oz, for ${petDays} days: the ASPCA says pack at least a week for pets)`;
  waterMath += `. Total ${round1(waterGal)} gal ÷ ${per} gal per ${isBag ? "case" : "jug"}, rounded up.`;
  add({
    id: "water", cat: "Water and food", priority: -1, price: isBag ? "waterBag" : "water",
    name: "Water", need: waterGal, per, unit: isBag ? "case of 24 bottles" : "2.5-gallon jug",
    why: `One gallon per person per day, for drinking and keeping clean.${heatX > 1 ? " Doubled for heat." : ""}${petGal > 0 ? ` Pets get ${petDays} days of water.` : ""}`, src: petGal > 0 ? ["redcross", "aspca"] : "redcross",
    math: waterMath, flag: heatX > 1 && fromAlert.heat ? "alert" : "",
    extra: isBag ? `That's about ${Math.round(waterGal * LB_PER_GAL)} lb of water. Split it across bags if it's too heavy to carry.` : "",
  });

  /* --- Food --- */
  const calDay = P.adults * CALORIES.adults + P.older * CALORIES.older + P.kids * CALORIES.kids;
  const calTotal = calDay * days;
  if (calTotal > 0) {
    const mix = isBag
      ? [["bars", "Granola or protein bars", 200, 12, "box of 12", 0.6],
         ["pb", "Peanut butter, 16 oz jar", 2600, 1, "jar", 0.2],
         ["trail", "Trail mix, 16 oz bag", 2400, 1, "bag", 0.2]]
      : [["cans", "Canned meals or soup", 400, 4, "4-pack of cans", 0.45],
         ["pb", "Peanut butter, 16 oz jar", 2600, 1, "jar", 0.25],
         ["bars", "Granola or protein bars", 200, 12, "box of 12", 0.3]];
    mix.forEach(([id, name, cal, packSize, unit, share]) => {
      const units = Math.ceil((calTotal * share) / cal);
      add({
        id, cat: "Water and food", priority: 1, price: id, name, need: units, per: packSize, unit,
        why: id === "pb" ? "Lots of calories, no cooking. Swap for a nut-free spread if anyone's allergic." : "Food you can eat without cooking, since power or gas may be out.",
        src: ["redcross", "usda"],
        math: `${calDay.toLocaleString()} calories a day (USDA ranges) × ${days} days = ${calTotal.toLocaleString()}. ${Math.round(share * 100)}% from this = ${Math.round(calTotal * share).toLocaleString()} ÷ ${cal} per ${id === "cans" ? "can" : id === "bars" ? "bar" : id === "pb" ? "jar" : "bag"} = ${units}${packSize > 1 ? `, sold in ${packSize}s` : ""}. The split between foods is our estimate.`,
      });
    });
    if (!isBag) add({ id: "opener", cat: "Water and food", priority: 2, price: "opener", name: "Manual can opener", need: 1, per: 1, unit: "opener", why: "For the canned food when the power's out.", src: "ready" });
  }

  /* --- Babies and pets --- */
  if (P.babies > 0) {
    add({ id: "formula", cat: "Babies and pets", priority: 1, price: "formula", name: "Formula and bottles", need: days * P.babies, per: 1, unit: "day's supply",
      buy: `${days} days of your baby's usual formula${P.babies > 1 ? ", for each baby" : ""}`, why: "Stores may be closed or out of stock. Ready-to-feed formula needs no water. Price is a rough per-day estimate.", src: ["ready", "cdcbaby"] });
    const diapers = DIAPERS_PER_BABY_DAY * days * P.babies;
    add({ id: "diapers", cat: "Babies and pets", priority: 1, price: "diapers", name: "Diapers", need: diapers, per: 40, unit: "pack of 40",
      why: "Plus wipes and rash cream.", src: ["ready", "cdcbaby"], est: true,
      math: `About ${DIAPERS_PER_BABY_DAY} a day × ${days} days × ${P.babies} = ${diapers}, sold in 40s.` });
  }
  if (dogs + cats > 0) {
    const pets = dogs + cats;
    add({ id: "petfood", cat: "Babies and pets", priority: 1, price: "petfood", name: "Pet food", need: petDays * pets, per: 1, unit: "pet-day",
      buy: `${petDays} days of their usual food for ${plural(pets, "pet")}`,
      why: `The ASPCA says pack 7 to 10 days for pets, so this covers ${petDays} even if your kit is shorter. Their water is in the water line. Price is a rough per-day estimate.`, src: "aspca" });
    if (isBag) add({ id: "leash", cat: "Babies and pets", priority: 2, price: "leash", name: "Leash or carrier", need: pets, per: 1, unit: "each",
      why: "Shelters and hotels usually need pets leashed or crated.", src: null });
  }

  /* --- Light and power --- */
  if (nonBaby > 0) {
    add({ id: "flashlight", cat: "Light and power", priority: 2, price: "flashlight", name: "Flashlights", need: nonBaby, per: 2, unit: "2-pack",
      why: "One per person, so nobody's stuck in the dark.", src: "ready", math: `1 each × ${nonBaby} = ${nonBaby}, sold in pairs.` });
    const battX = has("outage") ? 2 : 1;
    const batts = BATTERIES_PER_PERSON_DAY * nonBaby * days * battX;
    add({ id: "batteries", cat: "Light and power", priority: 2, price: "batteries", name: "AA batteries", need: batts, per: 24, unit: "24-pack",
      why: `Spares for flashlights and the radio.${battX > 1 ? " Doubled for power outages." : ""}`, src: "ready", est: true,
      math: `1 a day × ${nonBaby} ${nonBaby === 1 ? "person" : "people"} × ${days} days${battX > 1 ? " × 2" : ""} = ${batts}, sold in 24s.` });
  }
  add({ id: "radio", cat: "Light and power", priority: 2, price: "radio", name: "Hand-crank NOAA weather radio", need: 1, per: 1, unit: "radio",
    why: "Gets emergency broadcasts when phones and power are down.", src: "ready" });
  if (grownUps > 0) add({ id: "powerbank", cat: "Light and power", priority: 3, price: "powerbank", name: "Phone power bank", need: grownUps, per: 1, unit: "power bank",
    why: "One per adult, kept charged.", src: "ready" });

  /* --- First aid and health --- */
  add({ id: "firstaid", cat: "First aid and health", priority: 2, price: "firstaid", name: "First aid kit", need: Math.max(1, humans), per: 4, unit: "kit (covers 4 people)",
    why: "Bandages, gauze, antiseptic, gloves.", src: "ready" });
  add({ id: "meds", cat: "First aid and health", priority: 1, reminder: true, name: "Prescription medications",
    buy: "Keep a 7-day supply of everyone's prescriptions", why: "Pharmacies may be closed after a disaster.", src: "redcross" });
  add({ id: "otc", cat: "First aid and health", priority: 3, price: "otc", name: "Basic medicine", need: 1, per: 1, unit: "set",
    why: "Pain reliever, anti-diarrhea medicine, antacids.", src: "ready" });
  if (nonBaby > 0) {
    const maskX = has("wildfire") ? days : 2;
    add({ id: "masks", est: true, cat: "First aid and health", priority: has("wildfire") ? threatPriority("wildfire") : 3, price: "masks", name: "N95 masks", need: nonBaby * maskX, per: 10, unit: "10-pack",
      why: has("wildfire") ? `One per person per day for smoke. ${threatNote("wildfire")}` : "Filters dust and smoke. Two each.", src: "ready",
      flag: fromAlert.wildfire ? "alert" : "", math: `${nonBaby} × ${maskX} = ${nonBaby * maskX}, sold in 10s.` });
  }

  /* --- Tools and sanitation --- */
  if (nonBaby > 0) add({ id: "whistle", cat: "Tools and sanitation", priority: 4, price: "whistle", name: "Whistles", need: nonBaby, per: 3, unit: "3-pack",
    why: "To signal for help. One each.", src: "ready" });
  add({ id: "multitool", cat: "Tools and sanitation", priority: 4, price: "multitool", name: "Multi-tool or wrench", need: 1, per: 1, unit: "tool",
    why: "To turn off gas or water if officials tell you to.", src: "ready" });
  if (!isBag) add({ id: "sheeting", cat: "Tools and sanitation", priority: 4, price: "sheeting", name: "Plastic sheeting and duct tape", need: 1, per: 1, unit: "set",
    why: "To seal a room if you're told to shelter in place.", src: "ready" });
  add({ id: "wipes", est: true, cat: "Tools and sanitation", priority: 3, price: "wipes", name: "Wet wipes", need: humans * days, per: 10, unit: "pack (about 10 person-days)",
    why: "For staying clean if water is short.", src: "ready", math: `${humans} × ${days} days = ${humans * days} person-days, about 10 per pack.` });
  add({ id: "bags", est: true, cat: "Tools and sanitation", priority: 4, price: "bags", name: "Garbage bags with ties", need: Math.max(1, humans) * days, per: 30, unit: "box of 30",
    why: "For trash and sanitation.", src: "ready" });
  add({ id: "blankets", cat: "Tools and sanitation", priority: 3, price: "blankets", name: "Emergency blankets", need: Math.max(1, humans), per: 4, unit: "4-pack",
    why: "Foil blankets that hold in body heat. One each.", src: "redcross" });
  add({ id: "docs", cat: "Tools and sanitation", priority: 3, price: "docs", name: "Waterproof pouch for documents", need: 1, per: 1, unit: "pouch",
    why: "Copies of IDs, insurance, leases, and a list of everyone's medications.", src: "redcross" });
  add({ id: "map", cat: "Tools and sanitation", priority: 4, price: "map", name: "Paper map of your area", need: 1, per: 1, unit: "map",
    why: "In case phones and GPS are down.", src: "ready" });
  add({ id: "cash", cat: "Tools and sanitation", priority: 3, reminder: true, name: "Cash", buy: "Some small bills", why: "Card readers don't work without power.", src: "redcross" });

  /* --- For your area (threat-specific) --- */
  const A = "For your area";
  if (has("winter")) {
    add({ id: "warmers", est: true, cat: A, priority: threatPriority("winter"), price: "warmers", name: "Hand warmers", need: Math.max(1, nonBaby) * days, per: 10, unit: "10-pack",
      why: `One per person per day. ${threatNote("winter")}`, flag: fromAlert.winter ? "alert" : "", src: null });
    if (!isBag) add({ id: "icemelt", cat: A, priority: threatPriority("winter"), price: "icemelt", name: "Ice melt", need: 1, per: 1, unit: "bag", why: threatNote("winter"), flag: fromAlert.winter ? "alert" : "", src: null });
    add({ id: "layers", cat: A, priority: threatPriority("winter"), reminder: true, name: "Extra layers", buy: "Hats, gloves and a warm blanket for everyone", why: threatNote("winter"), flag: fromAlert.winter ? "alert" : "", src: null });
  }
  if (has("hurricane")) {
    add({ id: "tarp", cat: A, priority: threatPriority("hurricane"), price: "tarp", name: "Heavy-duty tarp", need: 1, per: 1, unit: "tarp", why: `For roof or window damage. ${threatNote("hurricane")}`, flag: fromAlert.hurricane ? "alert" : "", src: null });
    add({ id: "bin", cat: A, priority: threatPriority("hurricane"), price: "bin", name: "Waterproof bin", need: 1, per: 1, unit: "bin", why: `Keeps meds and documents dry. ${threatNote("hurricane")}`, flag: fromAlert.hurricane ? "alert" : "", src: null });
    add({ id: "gas", cat: A, priority: threatPriority("hurricane"), reminder: true, name: "Full gas tank", buy: "Fill up when a storm is forecast", why: "Gas stations close or run out before landfall.", flag: fromAlert.hurricane ? "alert" : "", src: null });
  }
  if (has("heat")) {
    add({ id: "electrolytes", est: true, cat: A, priority: threatPriority("heat"), price: "electrolytes", name: "Electrolyte packets", need: Math.max(1, nonBaby) * days, per: 16, unit: "16-pack",
      why: `One per person per day. ${threatNote("heat")}`, flag: fromAlert.heat ? "alert" : "", src: null });
    add({ id: "fan", cat: A, priority: threatPriority("heat"), price: "fan", name: "Battery-powered fan", need: Math.max(1, humans), per: 2, unit: "fan (for 2 people)", why: threatNote("heat"), flag: fromAlert.heat ? "alert" : "", src: null });
    add({ id: "cooling", cat: A, priority: threatPriority("heat"), reminder: true, name: "Nearest cooling center", buy: "Look it up before you need it", why: "Your city or county lists them during heat waves.", flag: fromAlert.heat ? "alert" : "", src: null });
  }
  if (has("flood")) {
    add({ id: "drybag", cat: A, priority: threatPriority("flood"), price: "drybag", name: "Dry bag", need: 1, per: 1, unit: "bag", why: `Keeps phones, meds and papers dry. ${threatNote("flood")}`, flag: fromAlert.flood ? "alert" : "", src: null });
    add({ id: "high", cat: A, priority: threatPriority("flood"), reminder: true, name: "Move things up", buy: "Keep the kit and valuables off the floor", why: "Never walk or drive through floodwater.", flag: fromAlert.flood ? "alert" : "", src: null });
  }
  if (has("outage")) {
    add({ id: "lantern", cat: A, priority: threatPriority("outage"), price: "lantern", name: "Battery lantern", need: humans > 4 ? 2 : 1, per: 1, unit: "lantern", why: `Lights a whole room. Batteries are doubled too. ${threatNote("outage")}`, flag: fromAlert.outage ? "alert" : "", src: null });
    if (!isBag) add({ id: "cooler", cat: A, priority: 3, price: "cooler", name: "Cooler", need: 1, per: 1, unit: "cooler", why: "Keeps food and meds cold for a day or two.", flag: fromAlert.outage ? "alert" : "", src: null });
  }
  if (has("tornado")) {
    add({ id: "saferoom", cat: A, priority: threatPriority("tornado"), reminder: true, name: "Pick your safe spot", buy: "Lowest floor, interior room, no windows", why: threatNote("tornado"), flag: fromAlert.tornado ? "alert" : "", src: null });
    add({ id: "shoes", cat: A, priority: threatPriority("tornado"), reminder: true, name: "Shoes by every bed", buy: "Sturdy shoes and a flashlight", why: "For walking over glass and debris.", flag: fromAlert.tornado ? "alert" : "", src: null });
  }
  if (has("earthquake") && !has("tornado")) {
    add({ id: "shoes", cat: A, priority: 3, reminder: true, name: "Shoes by every bed", buy: "Sturdy shoes and a flashlight", why: `For walking over broken glass. ${threatNote("earthquake")}`, src: null });
  }
  if (has("wildfire")) {
    add({ id: "bagready", cat: A, priority: threatPriority("wildfire"), reminder: true, name: "Go-bag by the door", buy: "Keep it packed during fire season", why: `Evacuations can come with little warning. Masks are increased too. ${threatNote("wildfire")}`, flag: fromAlert.wildfire ? "alert" : "", src: null });
  }

  return { lines, days, humans, totals: totalsFor(lines), fromAlert, waterGal };
}

function totalsFor(lines) {
  const left = lines.filter((l) => !state.have[l.id]);
  return {
    cost: left.reduce((a, l) => a + l.cost, 0),
    itemsLeft: left.length,
    itemsAll: lines.length,
  };
}

function round1(n) { return Math.round(n * 10) / 10; }

// "Buy 19 × 2.5-gallon jug", or just "Buy 2" when items are sold one at a time.
function buyText(l) {
  if (l.buy) return l.buy;
  return l.per === 1 ? `Buy ${l.packs}` : `Buy ${l.packs} × ${l.unit}`;
}

// Spread purchases over paychecks, most urgent first. Two ways:
//  - "split": cut the total into N roughly even trips.
//  - "spare": you set aside the same amount every paycheck and buy each thing as soon as
//    what you've saved covers it. Example, $40 a paycheck: water $27 -> paycheck 1 ($27 <= $40),
//    radio $30 -> paycheck 2 ($57 <= $80), first aid $25 -> paycheck 3 ($82 > $80).
function buildPlan(kit) {
  const items = kit.lines.filter((l) => !state.have[l.id] && !l.reminder)
    .sort((a, b) => a.priority - b.priority || b.cost - a.cost);
  const total = items.reduce((a, l) => a + l.cost, 0);
  const plan = state.planBy === "split" ? splitPlan(items, total) : sparePlan(items, total);
  markDone(plan, kit);
  return plan;
}

function splitPlan(items, total) {
  const n = Math.max(1, state.paychecks);
  const target = total / n;
  const trips = Array.from({ length: n }, (_, i) => ({ items: [], total: 0, check: i + 1 }));
  let t = 0;
  items.forEach((it) => {
    if (t < n - 1 && trips[t].items.length && trips[t].total + it.cost > target * 1.1) t++;
    trips[t].items.push(it);
    trips[t].total += it.cost;
  });
  const used = trips.filter((tr) => tr.items.length);
  return { trips: used, total, target, checks: used.length };
}

function sparePlan(items, total) {
  const amt = Math.max(1, state.spare || DEFAULT_SPARE);
  const trips = [];
  let saved = 0;
  items.forEach((it) => {
    saved += it.cost;
    const check = Math.max(1, Math.ceil(saved / amt - 1e-9)); // first paycheck where savings cover it
    let tr = trips.at(-1);
    if (!tr || tr.check !== check) { tr = { items: [], total: 0, check }; trips.push(tr); }
    tr.items.push(it);
    tr.total += it.cost;
  });
  return { trips, total, target: amt, checks: trips.length ? trips.at(-1).check : 0 };
}

// Tag each trip with the kit sections that are fully bought after it ("Done after this: Water & food").
function markDone(plan, kit) {
  plan.trips.forEach((tr) => { tr.done = []; });
  activeSections(kit).forEach((sec) => {
    let last = -1;
    plan.trips.forEach((tr, i) => { if (tr.items.some((it) => it.cat === sec.cat)) last = i; });
    if (last >= 0) plan.trips[last].done.push(sec.short);
  });
}

// "about 6 weeks" / "about 3 months" for N paychecks.
function planTime(checks) {
  const days = checks * PAY_EVERY[state.payEvery || "biweekly"].days;
  if (checks <= 1) return "this paycheck";
  const weeks = Math.round(days / 7);
  return weeks <= 10 ? `about ${weeks} weeks` : `about ${Math.round(days / (365 / 12))} months`;
}

/* ================= 5. SCREENS ================= */

// Routes are the part of the address after "#": #/home, #/cat/water, #/kit/<share code> ...
// Links are plain <a href="#/list">, so the phone's Back button just works.
const ROUTES = ["intro", "setup", "home", "list", "cat", "budget", "alerts", "place", "more", "upkeep", "tune", "about", "kit"];
const TAB_FOR = { home: "home", list: "list", cat: "list", budget: "budget", alerts: "alerts", place: "alerts", more: "more", upkeep: "more", tune: "more", about: "more" };
const NO_TABS = ["intro", "setup", "kit"];
const FOOD_IDS = ["cans", "pb", "bars", "trail"];
const INTRO_STEPS = 3;

// The six parts of a kit: page address, the engine's category name, short name, colour and icon.
const SECTIONS = [
  { slug: "water",  cat: "Water and food",       short: "Water & food",   icon: "drop" },
  { slug: "power",  cat: "Light and power",      short: "Light & power",  icon: "bolt" },
  { slug: "aid",    cat: "First aid and health", short: "First aid",      icon: "cross" },
  { slug: "tools",  cat: "Tools and sanitation", short: "Tools & clean-up", icon: "wrench" },
  { slug: "family", cat: "Babies and pets",      short: "Babies & pets",  icon: "paw" },
  { slug: "area",   cat: "For your area",        short: "For your area",  icon: "pin" },
];
const UPKEEP_ICON = { water: "drop", food: "can", batteries: "bolt", meds: "cross", whole: "clipboard" };

const app = $("app");
let alertStatus = state.location && !navigator.onLine ? "offline" : ""; // "", loading, offline, error, outside
let locNote = null;   // message under the location box: { msg, err }
let locDraft = "";    // what's typed in the location box, kept across redraws
let locBusy = false;
let lastSearch = 0;
let shareNote = null;      // { msg, link } shown after tapping Share
let installPrompt = null;  // Chrome/Android's "install app" prompt, saved for our own button
let lastAnswer = null;     // last answer sentence, so a change can be read out to screen readers

const sayList = (parts) => (parts.length > 1 ? parts.slice(0, -1).join(", ") + " and " + parts[parts.length - 1] : parts[0] || "");

function route() {
  const [name = "", arg = ""] = location.hash.replace(/^#\/?/, "").split("/");
  return { name, arg, n: Math.max(1, Number(arg) || 1) };
}

function go(path) { location.hash = "#/" + path; }

/* ---------- icons ----------
   FOR: crisp icons at any size with no image files. Each is a 24x24 SVG drawn with lines
   (stroke), so it takes the colour of the text around it. Example: icon("drop"). */
const ICONS = {
  home: '<path d="M3 11l9-8 9 8"/><path d="M5 9.5V20h5v-6h4v6h5V9.5"/>',
  clipboard: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1"/><path d="M8.5 10.5l1.5 1.5 3-3M8.5 16h7"/>',
  wallet: '<path d="M4 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h10v3"/><circle cx="16" cy="13.5" r="1.2"/>',
  bell: '<path d="M6 17v-6a6 6 0 0 1 12 0v6l1.5 2h-15z"/><path d="M10 21.5h4"/>',
  grid: '<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/>',
  drop: '<path d="M12 3s6 6.6 6 11.2A6 6 0 0 1 6 14.2C6 9.6 12 3 12 3z"/><path d="M9.5 15a2.6 2.6 0 0 0 2.5 2.4"/>',
  bolt: '<path d="M13 2.5L5 13.5h6l-1 8 8-11h-6z"/>',
  cross: '<path d="M9.5 3.5h5v6h6v5h-6v6h-5v-6h-6v-5h6z"/>',
  wrench: '<path d="M14.5 5.5a4 4 0 0 0-5 5L3.5 16.5l3 3 6-6a4 4 0 0 0 5-5l-2.5 2.5-2.5-.5-.5-2.5z"/>',
  paw: '<path d="M12 13c2.8 0 5 3.2 5 5.2 0 1.6-1.6 1.8-5 1.8s-5-.2-5-1.8c0-2 2.2-5.2 5-5.2z"/><circle cx="6" cy="10" r="1.8"/><circle cx="9.5" cy="5.8" r="1.8"/><circle cx="14.5" cy="5.8" r="1.8"/><circle cx="18" cy="10" r="1.8"/>',
  pin: '<path d="M12 21s7-6.4 7-11.5a7 7 0 0 0-14 0C5 14.6 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  can: '<ellipse cx="12" cy="6" rx="6" ry="2.5"/><path d="M6 6v12c0 1.4 2.7 2.5 6 2.5s6-1.1 6-2.5V6M6 11c0 1.4 2.7 2.5 6 2.5s6-1.1 6-2.5"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4M8 14h2M14 14h2M8 17h2"/>',
  share: '<circle cx="18" cy="5.5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="18.5" r="2.5"/><path d="M8.2 10.8l7.6-4M8.2 13.2l7.6 4"/>',
  print: '<path d="M7 9V3.5h10V9"/><rect x="3.5" y="9" width="17" height="8" rx="2"/><path d="M7 14h10v6.5H7z"/>',
  install: '<path d="M12 3.5v11M7.5 10l4.5 4.5 4.5-4.5"/><path d="M4.5 16v3.5h15V16"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.8v.2"/>',
  sliders: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6"/><path d="M15.5 4.6a3.5 3.5 0 0 1 0 6.8M18 14.4c2.1.8 3.5 2.8 3.5 5.6"/>',
  chevron: '<path d="M9.5 6l6 6-6 6"/>',
  back: '<path d="M15 5.5L8.5 12l6.5 6.5"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  alert: '<path d="M12 3.5l9.5 17h-19z"/><path d="M12 10v4.5M12 17.3v.2"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5.5A1.5 1.5 0 0 0 14.5 4h-9A1.5 1.5 0 0 0 4 5.5v9A1.5 1.5 0 0 0 5.5 16H8"/>',
  cart: '<path d="M3 4h2.2l2.3 11h10.8l2.2-7.5H6.4"/><circle cx="9.5" cy="19" r="1.4"/><circle cx="17" cy="19" r="1.4"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14.6-4.5M4 4v4h4M4 13a8 8 0 0 0 14.6 4.5M20 20v-4h-4"/>',
  house: '<path d="M3.5 11L12 4l8.5 7"/><path d="M5.5 9.5V20h13V9.5M10 20v-5h4v5"/>',
  bag: '<path d="M7 8V6a5 5 0 0 1 10 0v2"/><rect x="4" y="8" width="16" height="13" rx="3"/><path d="M9 13h6"/>',
};
const icon = (name, cls = "ico") => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICONS[name] || ""}</svg>`;
// Kitwise logo: a home with a water drop (water first, safe at home).
const brandMark = () => `<span class="brand-mark" aria-hidden="true"><svg class="brand-logo" viewBox="24 30 152 142"><path class="bl-house" d="M38 98L100 44l62 54M56 90v68h88V90"/><path class="bl-drop" d="M100 92s20 22 20 37a20 20 0 0 1-40 0c0-15 20-37 20-37z"/></svg></span>`;

/* ---------- small pieces ---------- */

function describeHousehold() {
  const parts = [];
  const P = state.people;
  if (P.adults) parts.push(plural(P.adults, "adult"));
  if (P.older) parts.push(plural(P.older, "older adult"));
  if (P.kids) parts.push(plural(P.kids, "kid"));
  if (P.babies) parts.push(plural(P.babies, "baby", "babies"));
  const dogs = state.pets.dogS + state.pets.dogM + state.pets.dogL;
  if (dogs) parts.push(plural(dogs, "dog"));
  if (state.pets.cats) parts.push(plural(state.pets.cats, "cat"));
  return parts.length ? sayList(parts) : "nobody yet";
}

function startOfToday() { const t = new Date(); return new Date(t.getFullYear(), t.getMonth(), t.getDate()); }
function todayISO() { const t = new Date(); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`; }

function upkeepStatus(u) {
  const last = state.upkeep[u.id];
  if (!last) return { cls: "unset", text: "Not set yet" };
  const d = new Date(last + "T00:00:00");
  const due = new Date(d); due.setMonth(due.getMonth() + u.months);
  const days = Math.round((due - startOfToday()) / 86400000);
  const dueText = due.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  if (days < 0) return { cls: "late", text: `Overdue since ${dueText}` };
  if (days <= 30) return { cls: "soon", text: `Due ${dueText}, in ${plural(days, "day")}` };
  return { cls: "ok", text: `Next check ${dueText}` };
}

function counterRow(group, key, label, note, n) {
  return `<li class="counter">
    <span class="counter-label">${label}${note ? `<small>${note}</small>` : ""}</span>
    <span class="stepper">
      <button type="button" data-action="step" data-group="${group}" data-key="${key}" data-step="-1" aria-label="One fewer: ${label}">−</button>
      <output>${n}</output>
      <button type="button" data-action="step" data-group="${group}" data-key="${key}" data-step="1" aria-label="One more: ${label}">+</button>
    </span>
  </li>`;
}

const plainText = (html) => html.replace(/<[^>]+>/g, "");
const isStandalone = () => window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const kindLabel = () => (state.kit === "bag" ? "Go-bag" : "Home kit");
const daysLabel = (d) => DAY_LABELS[d] || plural(d, "day");

// Screen readers: say something out loud without moving focus (the live region sits outside #app).
function announce(text) {
  const el = $("announce");
  if (!el) return;
  el.textContent = "";
  setTimeout(() => { el.textContent = text; }, 50);
}

// Page header. tone "plain" sits on the page colour; any section slug paints it in that colour.
function pageHead({ title, sub = "", back = "", tone = "plain", ico = "" }) {
  return `<header class="phead t-${tone}">
    <div class="phead-row">
      ${back ? `<a class="back" href="${back}">${icon("back")}<span class="sr-only">Back</span></a>` : ""}
      ${ico ? `<span class="phead-ico">${icon(ico)}</span>` : ""}
    </div>
    <h1 tabindex="-1">${title}</h1>
    ${sub ? `<p class="phead-sub">${sub}</p>` : ""}
  </header>`;
}

function sectionStats(kit, sec) {
  const lines = kit.lines.filter((l) => l.cat === sec.cat);
  const left = lines.filter((l) => !state.have[l.id]);
  return { lines, total: lines.length, left: left.length, done: lines.length - left.length, cost: left.reduce((a, l) => a + l.cost, 0) };
}
const activeSections = (kit) => {
  const list = SECTIONS.filter((s) => kit.lines.some((l) => l.cat === s.cat));
  // Alert items jump to the front when a live alert added them.
  return Object.keys(kit.fromAlert).length ? [...list.filter((s) => s.slug === "area"), ...list.filter((s) => s.slug !== "area")] : list;
};

// The one-sentence answer. Only counts what's still left to buy.
function headline(kit) {
  if (!kit.lines.length) return `Add a person or pet to see your kit.`;
  const left = kit.lines.filter((l) => !state.have[l.id]);
  if (!left.length) return `You've got everything. Nice. Keep it fresh so it still works when you need it.`;
  const num = (n) => `<strong class="num">${n}</strong>`;
  const parts = [];
  if (left.some((l) => l.id === "water")) {
    const g = Math.ceil(kit.waterGal);
    parts.push(`${num(g)} ${g === 1 ? "gallon" : "gallons"} of water`);
  }
  if (left.some((l) => FOOD_IDS.includes(l.id))) parts.push(`food for ${num(kit.days)} days`);
  const other = left.filter((l) => l.id !== "water" && !FOOD_IDS.includes(l.id)).length;
  if (other) parts.push(`${num(other)} other ${other === 1 ? "thing" : "things"}`);
  const tail = kit.totals.cost > 0 ? `, about ${num(roundMoney(kit.totals.cost))}` : `. Nothing to buy.`;
  return `You need ${sayList(parts)}${tail}${kit.totals.cost > 0 ? "." : ""}`;
}

/* ---------- alerts ---------- */

function alertMeta() {
  const when = state.alerts && state.alerts.fetchedAt ? fmtTime(state.alerts.fetchedAt) : "";
  if (alertStatus === "loading") return "Checking now…";
  if (alertStatus === "offline") return when ? `You're offline. Showing what was active as of ${when}.` : "You're offline. Connect to check for alerts.";
  if (alertStatus === "error") return "Couldn't reach the National Weather Service. Try again in a minute.";
  if (alertStatus === "outside") return "Weather alerts only cover the US.";
  return when ? `Checked ${when}.` : "";
}

const worstLevel = (items) => (items.some((a) => alertLevel(a.event) === "warn") ? "warn" : items.some((a) => alertLevel(a.event) === "watch") ? "watch" : "advisory");

// Which hazards the active alerts point to (each alert -> first matching hazard),
// and whether any of them is a Warning (act now) or only a Watch/Advisory (get ready).
function activeHazards(items) {
  const out = new Map();
  items.forEach((a) => {
    const h = HAZARD_STEPS.find((x) => x.match.test(a.event));
    if (!h) return;
    const warn = alertLevel(a.event) === "warn";
    out.set(h.id, { h, warn: warn || (out.get(h.id) || {}).warn || false });
  });
  return [...out.values()].sort((a, b) => b.warn - a.warn); // warnings first
}

// <details> is a built-in show/hide box: no JavaScript needed to open or close it.
// Open for warnings, closed for watches and advisories.
function hazardSteps(items, onlyWarnings) {
  return activeHazards(items).filter((x) => !onlyWarnings || x.warn).map(({ h, warn }) => `
    <details class="steps ${warn ? "now" : ""}" ${warn ? "open" : ""}>
      <summary>${warn ? "Do this now" : "If it hits"}: ${esc(h.label)}</summary>
      <ol>${h.steps.map((t) => `<li>${esc(t)}</li>`).join("")}</ol>
      <p class="steps-src">From <a href="${h.url}" target="_blank" rel="noopener">Ready.gov</a>. Always follow local officials.</p>
    </details>`).join("");
}

// Home: a loud card only when an alert is active. Warning steps show right here.
function homeAlert() {
  const items = liveAlerts();
  if (!items.length || !state.location) return "";
  const lvl = worstLevel(items);
  const top = items.find((a) => alertLevel(a.event) === lvl) || items[0];
  return `<section class="banner ${lvl}" aria-labelledby="homeAlertTitle">
    <div class="banner-top">${icon("alert")}<div>
      <p class="banner-kicker">${plural(items.length, "active alert")} for ${esc(state.location.label)}</p>
      <h2 id="homeAlertTitle" class="alert-event">${esc(top.event)}${items.length > 1 ? ` <span class="more">+${items.length - 1} more</span>` : ""}</h2>
    </div></div>
    ${hazardSteps(items, true)}
    ${alertStatus && alertStatus !== "loading" ? `<p class="alert-meta">${alertMeta()}</p>` : ""}
    <a class="banner-link" href="#/alerts">See all alerts and what to do</a>
  </section>`;
}

/* ---------- intro: three slides on first launch ---------- */

const INTRO = [
  { art: "shelf", title: "Know exactly what to get", text: "Tell Kitwise who's at home. It works out the water, food and gear, in real store pack sizes." },
  { art: "wallet", title: "Spread the cost", text: "No need to spend $300 at once. Kitwise splits it over your paychecks, most urgent things first." },
  { art: "storm", title: "Ready when weather turns", text: "Live National Weather Service alerts add what you'd need and tell you what to do." },
];

// Illustrations drawn in SVG (shapes only, no image files).
function art(kind) {
  const A = {
    shelf: `<rect x="40" y="150" width="200" height="10" rx="5" fill="#fff" opacity=".9"/>
      <rect x="58" y="82" width="44" height="68" rx="10" fill="#38bdf8"/><rect x="70" y="70" width="20" height="14" rx="4" fill="#0284c7"/><path d="M66 100h28" stroke="#e0f2fe" stroke-width="5" stroke-linecap="round"/>
      <rect x="110" y="104" width="34" height="46" rx="6" fill="#fb923c"/><rect x="110" y="104" width="34" height="9" fill="#ea580c"/><rect x="110" y="141" width="34" height="9" fill="#ea580c"/>
      <rect x="150" y="98" width="52" height="52" rx="10" fill="#fff"/><path d="M170 112h12v10h10v12h-10v10h-12v-10h-10v-12h10z" fill="#e11d74"/>
      <rect x="208" y="120" width="18" height="30" rx="5" fill="#facc15"/><path d="M211 120l2-10h8l2 10z" fill="#fde68a"/>
      <circle cx="226" cy="60" r="16" fill="#facc15"/><circle cx="58" cy="50" r="8" fill="#fff" opacity=".5"/>`,
    wallet: `<rect x="62" y="76" width="140" height="92" rx="16" fill="#fb923c"/><rect x="62" y="76" width="140" height="26" rx="12" fill="#ea580c"/>
      <rect x="150" y="110" width="62" height="34" rx="12" fill="#fff"/><circle cx="168" cy="127" r="7" fill="#fb923c"/>
      <g fill="#facc15" stroke="#ca8a04" stroke-width="3"><ellipse cx="96" cy="66" rx="22" ry="8"/><ellipse cx="96" cy="56" rx="22" ry="8"/><ellipse cx="96" cy="46" rx="22" ry="8"/></g>
      <rect x="196" y="36" width="48" height="44" rx="8" fill="#fff"/><rect x="196" y="36" width="48" height="12" rx="6" fill="#e11d74"/><path d="M206 60h8M222 60h8M206 70h8" stroke="#6d28d9" stroke-width="4" stroke-linecap="round"/>
      <circle cx="48" cy="120" r="7" fill="#fff" opacity=".5"/>`,
    storm: `<path d="M74 108a30 30 0 0 1 26-46 38 38 0 0 1 72 6 26 26 0 0 1 4 52H82a20 20 0 0 1-8-12z" fill="#fff"/>
      <path d="M132 112l-18 30h16l-8 28 28-38h-16l10-20z" fill="#facc15" stroke="#ca8a04" stroke-width="3" stroke-linejoin="round"/>
      <rect x="182" y="96" width="56" height="94" rx="12" fill="#1e1b4b"/><rect x="188" y="106" width="44" height="74" rx="6" fill="#fff"/>
      <rect x="192" y="112" width="36" height="22" rx="5" fill="#e11d48"/><path d="M198 120h24M198 127h14" stroke="#fff" stroke-width="3" stroke-linecap="round"/>
      <path d="M194 146h32M194 156h24M194 166h28" stroke="#c4b5fd" stroke-width="4" stroke-linecap="round"/>
      <path d="M60 150l-6 14M84 150l-6 14M108 150l-6 14" stroke="#7dd3fc" stroke-width="4" stroke-linecap="round"/>`,
  };
  return `<svg class="art" viewBox="0 0 280 200" aria-hidden="true" focusable="false"><circle cx="140" cy="108" r="92" fill="rgba(255,255,255,.12)"/>${A[kind]}</svg>`;
}

function screenIntro(n) {
  const i = Math.min(INTRO_STEPS, n) - 1;
  const s = INTRO[i];
  return `<section class="intro">
    <div class="intro-top"><span class="brand-mini light">${brandMark()} Kitwise</span>
      <button type="button" class="link-btn light" data-action="intro-done">Skip</button></div>
    ${art(s.art)}
    <h1 tabindex="-1">${s.title}</h1>
    <p>${s.text}</p>
    <div class="dots" aria-hidden="true">${INTRO.map((_, k) => `<span class="dot ${k === i ? "on" : ""}"></span>`).join("")}</div>
    <p class="sr-only">Slide ${i + 1} of ${INTRO_STEPS}</p>
    ${i < INTRO_STEPS - 1
      ? `<a class="btn big white" href="#/intro/${i + 2}">Next</a>`
      : `<button type="button" class="btn big white" data-action="intro-done">Get started</button>`}
  </section>`;
}

/* ---------- setup: one question per screen ---------- */

function placeForm() {
  const status = locNote ? locNote.msg : state.location ? `Using <strong>${esc(state.location.label)}</strong>.` : "";
  return `<form class="loc-form" id="locForm">
      <label class="sr-only" for="locInput">City or ZIP code</label>
      <input type="text" id="locInput" placeholder="City or ZIP code" autocomplete="postal-code" enterkeyhint="search" value="${esc(locDraft)}">
      <button type="submit" class="btn" ${locBusy ? "disabled" : ""}>Find</button>
    </form>
    <button type="button" class="link-btn" data-action="geo">${icon("pin")} Use my location</button>
    <p class="loc-status ${locNote && locNote.err ? "is-error" : ""}" aria-live="polite">${status}</p>
    <p class="hint">Place search by <a href="https://nominatim.openstreetmap.org/" target="_blank" rel="noopener">Nominatim</a>, data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>.</p>`;
}

function screenSetup(n) {
  n = Math.min(SETUP_STEPS, n);
  const humans = state.people.adults + state.people.older + state.people.kids + state.people.babies;
  const petsTotal = Object.values(state.pets).reduce((a, b) => a + b, 0);
  const backHref = n > 1 ? `#/setup/${n - 1}` : state.setupDone ? "#/home" : "#/intro/3";
  const Q = {
    1: ["Who's in your household?", "Adults, kids and babies each need different things."],
    2: ["Any pets?", "Their water and food get added to your kit."],
    3: ["Where do you live?", "Kitwise checks the National Weather Service for alerts there and adds what you'd need. You can skip this."],
    4: ["What kind of kit?", "You can change this any time."],
  }[n];
  const body = {
    1: () => `<ul class="counters">${Object.entries(PEOPLE).map(([k, p]) => counterRow("people", k, p.label, p.note, state.people[k])).join("")}</ul>
      ${humans ? "" : `<p class="hint">Add at least one person to go on.</p>`}`,
    2: () => `<ul class="counters">${Object.entries(PETS).map(([k, p]) => counterRow("pets", k, p.label, p.note, state.pets[k])).join("")}</ul>`,
    3: () => placeForm(),
    4: () => `<div class="choices">
      <button type="button" class="choice" data-action="kit" data-kit="home" aria-pressed="${state.kit === "home"}">
        <span class="choice-ico t-water">${icon("house")}</span><span><strong>Home kit</strong><small>For riding things out where you live. Starts at ${DAY_LABELS[DEFAULT_DAYS]}, and you can extend it.</small></span></button>
      <button type="button" class="choice" data-action="kit" data-kit="bag" aria-pressed="${state.kit === "bag"}">
        <span class="choice-ico t-power">${icon("bag")}</span><span><strong>Go-bag</strong><small>What you grab if you have to leave. ${DAY_LABELS[DEFAULT_DAYS]}, lighter things you can carry.</small></span></button>
    </div>`,
  }[n]();
  const next = {
    1: humans ? `<a class="btn big" href="#/setup/2">Next</a>` : `<button type="button" class="btn big" disabled>Next</button>`,
    2: `<a class="btn big" href="#/setup/3">${petsTotal ? "Next" : "No pets"}</a>`,
    3: `<a class="btn big" href="#/setup/4">${state.location ? "Next" : "Skip for now"}</a>`,
    4: `<button type="button" class="btn big" data-action="finish">Show my kit</button>`,
  }[n];
  return `<section class="setup">
    <header class="setup-head">
      <div class="setup-row">
        <a class="back light" href="${backHref}">${icon("back")}<span class="sr-only">${n === 1 && state.setupDone ? "Cancel" : "Back"}</span></a>
        <span class="step">Step ${n} of ${SETUP_STEPS}</span>
      </div>
      <div class="bar" aria-hidden="true"><i style="width:${(n / SETUP_STEPS) * 100}%"></i></div>
      <h1 tabindex="-1">${Q[0]}</h1>
      <p>${Q[1]}</p>
    </header>
    <div class="sheet">${body}</div>
    <div class="setup-next">${next}</div>
  </section>`;
}

/* ---------- home ---------- */

function screenHome(kit) {
  const total = kit.lines.length;
  const done = kit.lines.filter((l) => state.have[l.id]).length;
  const plan = buildPlan(kit);
  const sts = UPKEEP.map(upkeepStatus);
  const late = sts.filter((s) => s.cls === "late").length;
  const soon = sts.filter((s) => s.cls === "soon").length;
  const fresh = late ? `<span class="warn-text">${plural(late, "check")} overdue</span>` : soon ? `${plural(soon, "check")} due soon`
    : sts.every((s) => s.cls === "unset") ? "Track when things expire" : "All up to date";
  const extend = state.kit === "home" && total
    ? (state.days < EXTEND_DAYS
        ? `<button type="button" class="chip-btn" data-action="days" data-days="${EXTEND_DAYS}">Make it ${DAY_LABELS[EXTEND_DAYS]}</button>`
        : `<button type="button" class="chip-btn" data-action="days" data-days="${DEFAULT_DAYS}">Back to ${DAY_LABELS[DEFAULT_DAYS]}</button>`)
    : "";
  const tiles = activeSections(kit).map((sec) => {
    const st = sectionStats(kit, sec);
    return `<a class="tile t-${sec.slug}" href="#/cat/${sec.slug}">
      ${icon(sec.icon, "ico tile-ico")}
      <strong>${sec.short}</strong>
      <span>${st.left ? `${st.left} of ${st.total} left` : "All set"}</span>
      <span class="tile-bar" aria-hidden="true"><i style="width:${st.total ? Math.round((st.done / st.total) * 100) : 0}%"></i></span>
    </a>`;
  }).join("");
  return `<section class="screen home">
    <div class="home-top">
      <span class="brand-mini">${brandMark()} Kitwise</span>
      <a class="place-pill" href="#/alerts">${icon("pin")}<span>${state.location ? esc(state.location.label) : "Add your place"}</span></a>
    </div>
    <h1 class="hello" tabindex="-1">Hello!<span>Let's get your ${state.kit === "bag" ? "go-bag" : "home kit"} ready.</span></h1>
    ${homeAlert()}
    <div class="answer-card">
      <p class="answer-for">${kindLabel()}, ${daysLabel(kit.days)}, for ${esc(describeHousehold())}</p>
      <p class="answer" id="answer">${headline(kit)}</p>
      ${total ? `<div class="meter" role="img" aria-label="${done} of ${total} items in your kit"><i style="width:${Math.round((done / total) * 100)}%"></i></div>
      <p class="answer-progress">${done} of ${total} items in your kit</p>` : ""}
      ${extend}
    </div>
    ${total ? `<div class="sec-head"><h2>Your kit</h2><a href="#/list">See all</a></div>
    <div class="tiles">${tiles}</div>
    <div class="sec-head"><h2>Next steps</h2></div>
    <div class="cards2">
      <a class="mini-card" href="#/budget"><span class="mini-ico t-tools">${icon("wallet")}</span><strong>Spread the cost</strong>
        <span>${plan.total > 0 ? (state.planBy === "split" ? `About ${roundMoney(plan.target)} a paycheck` : `${roundMoney(plan.target)} a paycheck, ${plan.checks <= 1 ? "one paycheck" : planTime(plan.checks)}`) : "Nothing left to buy"}</span></a>
      <a class="mini-card" href="#/upkeep"><span class="mini-ico t-family">${icon("calendar")}</span><strong>Keep it fresh</strong><span>${fresh}</span></a>
    </div>
    <div class="action-row">
      <button type="button" class="pill-btn" data-action="share">${icon("share")} Share this kit</button>
      ${installPrompt && !isStandalone() ? `<button type="button" class="pill-btn" data-action="install">${icon("install")} Install app</button>` : ""}
    </div>
    ${shareBox()}` : ""}
    <p class="fine">A planning tool, not official guidance. In an emergency, follow local officials.</p>
  </section>`;
}

function shareBox() {
  if (!shareNote) return "";
  return `<div class="share-note" role="status">${shareNote.msg}${shareNote.link ? `
    <label class="sr-only" for="shareLink">Share link</label><input type="text" id="shareLink" readonly value="${esc(shareNote.link)}">` : ""}</div>`;
}

/* ---------- my kit: every section, progress, print and copy ---------- */

function screenList(kit) {
  if (!kit.lines.length) return `<section class="screen">${pageHead({ title: "My kit" })}<p class="lede">Add a person or pet first and your kit shows up here. <a href="#/setup/1">Set up your household</a></p></section>`;
  const total = kit.lines.length;
  const done = kit.lines.filter((l) => state.have[l.id]).length;
  const pct = Math.round((done / total) * 100);
  const R = 34, C = 2 * Math.PI * R;
  const rows = activeSections(kit).map((sec) => {
    const st = sectionStats(kit, sec);
    return `<a class="row-card" href="#/cat/${sec.slug}">
      <span class="row-ico t-${sec.slug}">${icon(sec.icon)}</span>
      <span class="row-main"><strong>${sec.cat}</strong>
        <span>${st.left ? `${st.left} of ${st.total} left · ${roundMoney(st.cost)}` : "All set"}</span>
        <span class="row-bar t-${sec.slug}" aria-hidden="true"><i style="width:${Math.round((st.done / st.total) * 100)}%"></i></span></span>
      ${icon("chevron", "ico chev")}
    </a>`;
  }).join("");
  return `<section class="screen">
    ${pageHead({ title: "My kit", sub: `${kindLabel()}, ${daysLabel(kit.days)}, for ${esc(describeHousehold())}` })}
    <div class="progress-card">
      <svg class="ring" viewBox="0 0 80 80" aria-hidden="true" focusable="false">
        <circle cx="40" cy="40" r="${R}" class="ring-bg"/>
        <circle cx="40" cy="40" r="${R}" class="ring-fg" stroke-dasharray="${(C * pct) / 100} ${C}" transform="rotate(-90 40 40)"/>
        <text x="40" y="45" text-anchor="middle">${pct}%</text></svg>
      <div><strong>${done} of ${total} items</strong><span>${kit.totals.itemsLeft ? `${kit.totals.itemsLeft} left to buy, about ${roundMoney(kit.totals.cost)}` : "Nothing left to buy"}</span>
        <span class="hint">Tap a section, then tick what you already have.</span></div>
    </div>
    <div class="row-list">${rows}</div>
    <div class="action-row">
      <button type="button" class="pill-btn" data-action="print">${icon("print")} Print checklist</button>
      <button type="button" class="pill-btn" data-action="copy">${icon("copy")} Copy shopping list</button>
    </div>
    ${printSheet(kit)}
  </section>`;
}

// The whole checklist, hidden on screen and shown only when printing.
// Amazon's rules don't allow affiliate links on paper, so none are printed.
function printSheet(kit) {
  const secs = activeSections(kit);
  return `<div class="print-only print-sheet">
    <p><strong>Kitwise checklist</strong>: ${kindLabel().toLowerCase()}, ${daysLabel(kit.days)}, for ${esc(describeHousehold())}.</p>
    <p>Printed ${new Date().toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" })}. Make your own at ${SITE_URL}</p>
    ${secs.map((sec) => `<h2>${sec.cat}</h2><ul>${kit.lines.filter((l) => l.cat === sec.cat).map((l) => `
      <li><span class="box">${state.have[l.id] ? "✓" : ""}</span><strong>${esc(l.name)}</strong>: ${esc(buyText(l))}${l.reminder ? "" : ` (${roundMoney(l.cost)})`}</li>`).join("")}</ul>`).join("")}
    <p class="small">Quantities follow Ready.gov, Red Cross, USDA and ASPCA guidance where they give numbers. Prices are rough estimates.</p>
  </div>`;
}

/* ---------- one section of the kit ---------- */

// A list item. Shop links go straight to Amazon (Amazon requires that), never on medicine,
// formula, pet food, reminders or things you already have.
function itemRow(l) {
  const have = !!state.have[l.id];
  const buy = buyText(l);
  const price = state.editPrices
    ? `<label class="price">$<input type="number" min="0" step="0.5" value="${priceOf(l.price)}" data-price="${l.price}" aria-label="Price per ${esc(l.unit)} for ${esc(l.name)}"> each</label>`
    : "";
  const url = have ? "" : shopUrl(l);
  const shop = url ? `<a class="shop" href="${url}" target="_blank" rel="${affiliateOn() ? "sponsored noopener" : "noopener"}" data-shop="${l.id}">${icon("cart")} Find on Amazon<span class="sr-only"> (opens Amazon)</span></a>` : "";
  return `<div class="item ${have ? "is-have" : ""} ${l.reminder ? "is-reminder" : ""}">
    <label class="tick"><input type="checkbox" data-have="${l.id}" ${have ? "checked" : ""}><span class="tick-box" aria-hidden="true">${icon("check")}</span>
      <span class="sr-only">${l.reminder ? "Done" : "Already have"}: ${esc(l.name)}</span></label>
    <div class="item-main">
      <div class="item-name">${esc(l.name)}${l.flag === "alert" ? `<span class="item-flag">Alert</span>` : ""}</div>
      <div class="item-buy">${esc(buy)}</div>
      <div class="item-why">${esc(l.why)}${l.extra ? " " + esc(l.extra) : ""}${sourceLink(l.src)}</div>
      ${l.est ? `<div class="item-est">Amount is our estimate. No official source gives a number.</div>` : ""}
      ${state.showMath && l.math ? `<span class="item-math">${esc(l.math)}</span>` : ""}
      <div class="item-foot"><span class="item-cost">${l.reminder ? "No cost" : `<strong>${roundMoney(l.cost)}</strong>`}</span>${price}${shop}</div>
    </div>
  </div>`;
}

function screenCat(kit, slug) {
  const sec = SECTIONS.find((s) => s.slug === slug);
  if (!sec || !kit.lines.some((l) => l.cat === sec.cat)) { go("list"); return ""; }
  const st = sectionStats(kit, sec);
  const lines = st.lines;
  const hasLinks = lines.some((l) => !state.have[l.id] && shopUrl(l));
  return `<section class="screen cat-page">
    ${pageHead({ title: sec.cat, sub: st.left ? `${st.left} of ${st.total} left · about ${roundMoney(st.cost)}` : "All set", back: "#/list", tone: sec.slug, ico: sec.icon })}
    ${hasLinks || !affiliateOn() ? `<p class="disclosure">${affiliateOn()
      ? `<strong>How Kitwise stays free:</strong> if you buy through a "Find on Amazon" link, Kitwise earns a small commission at no extra cost to you. As an Amazon Associate I earn from qualifying purchases. Prices here are Kitwise's rough estimates, not store prices.`
      : `Prices here are Kitwise's rough estimates, not store prices.`}</p>` : ""}
    <div class="toolbar">
      <label class="toggle"><input type="checkbox" id="showMath" ${state.showMath ? "checked" : ""}> Show the math</label>
      <label class="toggle"><input type="checkbox" id="editPrices" ${state.editPrices ? "checked" : ""}> Edit prices</label>
      ${state.editPrices ? `<button type="button" class="link-btn" data-action="reset-prices">Reset prices</button>` : ""}
    </div>
    <div class="items">${lines.map(itemRow).join("")}</div>
  </section>`;
}

/* ---------- budget ---------- */

function screenBudget(kit) {
  const plan = buildPlan(kit);
  const parts = activeSections(kit).map((sec) => ({ sec, cost: sectionStats(kit, sec).cost })).filter((p) => p.cost > 0);
  const total = parts.reduce((a, p) => a + p.cost, 0);
  const R = 62, C = 2 * Math.PI * R;
  let off = 0;
  const segs = parts.map((p) => {
    const len = (p.cost / total) * C;
    const seg = `<circle cx="80" cy="80" r="${R}" class="seg-${p.sec.slug}" stroke-dasharray="${len} ${C - len}" stroke-dashoffset="${-off}" transform="rotate(-90 80 80)"/>`;
    off += len;
    return seg;
  }).join("");
  return `<section class="screen">
    ${pageHead({ title: "Budget", sub: plan.total > 0 ? `About ${roundMoney(plan.total)} left to buy` : "Nothing left to buy. You're set." })}
    ${total > 0 ? `<div class="donut-card">
      <svg class="donut" viewBox="0 0 160 160" role="img" aria-label="Where the money goes">
        <circle cx="80" cy="80" r="${R}" class="donut-bg"/>${segs}
        <text x="80" y="78" text-anchor="middle" class="donut-num">${roundMoney(total)}</text>
        <text x="80" y="98" text-anchor="middle" class="donut-sub">left to buy</text></svg>
      <ul class="legend">${parts.map((p) => `<li><span class="sw t-${p.sec.slug}" aria-hidden="true"></span><span>${p.sec.short}</span><strong>${roundMoney(p.cost)}</strong></li>`).join("")}</ul>
    </div>
    <div class="card">
      <h2>Spread it over paychecks</h2>
      <p class="hint">Don't have it all right now? The most urgent things come first: water, food and anything a live alert added.</p>
      <div class="seg plan-by" role="group" aria-label="How to plan">
        <button type="button" data-action="plan-by" data-by="spare" aria-pressed="${state.planBy !== "split"}">What I can spare</button>
        <button type="button" data-action="plan-by" data-by="split" aria-pressed="${state.planBy === "split"}">Even split</button>
      </div>
      ${state.planBy === "split" ? `
      <p class="q-small" id="splitLbl">Split it over</p>
      <div class="seg" role="group" aria-labelledby="splitLbl">
        ${PAYCHECK_OPTIONS.map((n) => `<button type="button" data-action="pay" data-pay="${n}" aria-pressed="${state.paychecks === n}">${n}</button>`).join("")}
      </div>
      <p class="hint">${state.paychecks === 1 ? "One trip" : `${state.paychecks} paychecks`}, about ${roundMoney(plan.target)} each.</p>` : `
      <p class="q-small" id="spareLbl">I can spare each paycheck</p>
      <div class="chips" role="group" aria-labelledby="spareLbl">
        ${SPARE_OPTIONS.map((n) => `<button type="button" class="chip" data-action="spare" data-spare="${n}" aria-pressed="${state.spare === n}">$${n}</button>`).join("")}
        <label class="price other-amt">Other $<input type="number" id="spareInput" min="1" step="1" inputmode="numeric" value="${SPARE_OPTIONS.includes(state.spare) ? "" : state.spare}" aria-label="Other amount per paycheck, in dollars"></label>
      </div>
      <p class="q-small" id="freqLbl">I get paid</p>
      <div class="chips" role="group" aria-labelledby="freqLbl">
        ${Object.entries(PAY_EVERY).map(([k, f]) => `<button type="button" class="chip" data-action="pay-every" data-every="${k}" aria-pressed="${state.payEvery === k}">${f.label}</button>`).join("")}
      </div>
      <p class="plan-sum"><strong>${plural(plan.checks, "paycheck")}</strong> at ${roundMoney(plan.target)} each: ${planTime(plan.checks)}.</p>`}
    </div>
    ${plan.trips.map((tr, i) => {
      const prev = i ? plan.trips[i - 1].check : 0;
      const saving = state.planBy !== "split" && tr.check - prev > 1;
      return `
      <div class="trip">
        <div class="trip-head"><h2>${plan.trips.length === 1 && state.planBy === "split" ? "One trip" : `Paycheck ${tr.check}`}</h2><span class="trip-total">${roundMoney(tr.total)}</span></div>
        ${saving ? `<p class="hint">Save ${roundMoney(plan.target)} from paychecks ${prev + 1} to ${tr.check}, then buy.</p>`
          : state.planBy !== "split" && Math.round(tr.total) > plan.target ? `<p class="hint">Uses ${roundMoney(tr.total - plan.target)} left over from earlier paychecks.</p>` : ""}
        <ul>${tr.items.map((it) => `<li><span>${esc(it.name)}</span><span class="muted">${esc(it.buy || `${it.packs} × ${it.unit}`)}, ${roundMoney(it.cost)}</span></li>`).join("")}</ul>
        ${tr.done.length ? `<p class="trip-done">${icon("check")}<span>Done after this: ${esc(tr.done.join(", "))}</span></p>` : ""}
      </div>`;
    }).join("")}` : ""}
  </section>`;
}

/* ---------- alerts ---------- */

function screenAlerts(kit) {
  const rank = { warn: 0, watch: 1, advisory: 2 };
  const items = [...liveAlerts()].sort((a, b) => rank[alertLevel(a.event)] - rank[alertLevel(b.event)]); // warnings first
  const added = Object.keys(alertThreats()).map((k) => THREATS[k].label.toLowerCase());
  const placeCard = `<div class="card place-card">
    <span class="row-ico t-area">${icon("pin")}</span>
    <div><strong>${state.location ? esc(state.location.label) : "No place set"}</strong>
      <span class="hint">${state.location ? alertMeta() : "Add where you live to get live National Weather Service alerts."}</span></div>
    <a class="link-btn" href="#/place">${state.location ? "Change" : "Add"}</a>
  </div>`;
  let body = "";
  if (state.location && items.length) {
    body = `<section class="banner ${worstLevel(items)}">
      <ul class="alert-list">${items.map((a) => `
        <li class="alert-item ${alertLevel(a.event)}">
          <div class="alert-event">${esc(a.event)}</div>
          <div class="alert-meta">${a.ends ? `Until ${esc(fmtTime(a.ends))}. ` : ""}${esc(a.sender)}</div>
        </li>`).join("")}</ul>
      ${hazardSteps(items)}
      ${added.length ? `<p class="banner-added">Your kit now includes extra supplies for ${added.join(" and ")}. <a href="#/cat/area">See them</a></p>` : ""}
      <p class="alert-meta">${alertMeta()}</p>
    </section>`;
  } else if (state.location) {
    body = `<div class="clear-card">
      <span class="clear-ico">${icon(alertStatus === "error" || alertStatus === "outside" ? "info" : "check")}</span>
      <h2>${alertStatus === "loading" ? "Checking…" : alertStatus === "error" || alertStatus === "outside" || alertStatus === "offline" ? "Can't check right now" : "All clear"}</h2>
      <p>${alertStatus ? alertMeta() : `No active alerts for ${esc(state.location.label)}. ${alertMeta()}`}</p>
    </div>`;
  }
  return `<section class="screen">
    ${pageHead({ title: "Alerts", sub: "Live from the National Weather Service" })}
    ${placeCard}
    ${body}
    ${state.location ? `<div class="action-row"><button type="button" class="pill-btn" data-action="refresh">${icon("refresh")} Check again</button>
      <a class="pill-btn" href="#/tune">${icon("sliders")} What your area faces</a></div>` : ""}
  </section>`;
}

function screenPlace() {
  return `<section class="screen">
    ${pageHead({ title: "Where you live", sub: "Used only to check weather alerts. It never leaves this device except to ask the weather service.", back: "#/alerts" })}
    <div class="card">${placeForm()}</div>
    <a class="btn big" href="#/alerts">Done</a>
  </section>`;
}

/* ---------- more ---------- */

function screenMore() {
  const rows = [
    ["#/setup/1", "users", "family", "Household", esc(describeHousehold())],
    ["#/tune", "sliders", "tools", "Tune your kit", `${kindLabel()}, ${daysLabel(state.kit === "bag" ? DEFAULT_DAYS : state.days)}, area risks`],
    ["#/upkeep", "calendar", "water", "Keep it fresh", "When to check water, food and batteries"],
    ["share", "share", "aid", "Share this kit", "Send your plan to family"],
    ["print", "print", "power", "Print checklist", "A paper copy for the fridge"],
    ...(isStandalone() ? [] : [["#/about", "install", "area", "Install the app", "Opens offline, like a real app"]]),
    ["#/about", "info", "plain", "About and sources", "Where the numbers come from, privacy"],
  ];
  return `<section class="screen">
    ${pageHead({ title: "More" })}
    <div class="menu">${rows.map(([to, ic, tone, title, sub]) => {
      const inner = `<span class="row-ico t-${tone}">${icon(ic)}</span><span class="row-main"><strong>${title}</strong><span>${sub}</span></span>${icon("chevron", "ico chev")}`;
      return to.startsWith("#") ? `<a class="row-card" href="${to}">${inner}</a>` : `<button type="button" class="row-card" data-action="${to}">${inner}</button>`;
    }).join("")}</div>
    ${shareBox()}
  </section>`;
}

function screenUpkeep() {
  return `<section class="screen">
    ${pageHead({ title: "Keep it fresh", sub: "A kit only helps if it still works. Put in when you last checked each part and Kitwise tells you when it's due.", back: "#/more" })}
    ${UPKEEP.map((u) => {
      const s = upkeepStatus(u);
      return `<div class="card upkeep-row">
        <div class="upkeep-top"><span class="row-ico t-${{ water: "water", food: "power", batteries: "tools", meds: "aid", whole: "family" }[u.id]}">${icon(UPKEEP_ICON[u.id])}</span>
          <div><h2>${u.label}</h2><p class="hint">${u.note}${sourceLink(u.src)}</p></div></div>
        <span class="pill ${s.cls}">${s.text}</span>
        <div class="upkeep-ctrls">
          <label><span class="sr-only">Last checked: ${u.label}</span><input type="date" data-upkeep="${u.id}" value="${state.upkeep[u.id] || ""}" max="${todayISO()}"></label>
          <button type="button" class="btn quiet" data-action="checked" data-checked="${u.id}">Checked today</button>
        </div>
      </div>`;
    }).join("")}
  </section>`;
}

function screenTune() {
  const isBag = state.kit === "bag";
  const fa = alertThreats();
  return `<section class="screen">
    ${pageHead({ title: "Tune your kit", back: "#/more" })}
    <div class="card">
      <h2>Kit type</h2>
      <div class="seg" role="group" aria-label="Kit type">
        <button type="button" data-action="kit" data-kit="home" aria-pressed="${!isBag}">Home kit</button>
        <button type="button" data-action="kit" data-kit="bag" aria-pressed="${isBag}">Go-bag</button>
      </div>
      <p class="hint">${isBag ? "A go-bag is what you grab if you have to leave. It covers 3 days and leaves out heavy stuff." : "A home kit is for riding things out where you live. The Red Cross suggests 2 weeks."}</p>
    </div>
    <div class="card">
      <h2>Days to cover</h2>
      <div class="seg" role="group" aria-label="Days to cover">
        ${DAY_OPTIONS.map((d) => `<button type="button" data-action="days" data-days="${d}" ${isBag ? "disabled" : ""} aria-pressed="${isBag ? d === DEFAULT_DAYS : state.days === d}">${DAY_LABELS[d]}</button>`).join("")}
      </div>
    </div>
    <div class="card">
      <h2>What your area usually faces</h2>
      <p class="hint">Pick any that apply. Live alerts get added on top of these.</p>
      <div class="chips">${Object.entries(THREATS).map(([k, t]) => {
        const on = state.threats.includes(k) || !!fa[k];
        return `<button type="button" class="chip ${fa[k] ? "from-alert" : ""}" data-action="threat" data-threat="${k}" aria-pressed="${on}" ${fa[k] ? `title="Switched on by the ${esc(fa[k])}"` : ""}>${t.label}</button>`;
      }).join("")}</div>
    </div>
    <div class="card">
      <h2>Where you live</h2>
      <p class="hint">${state.location ? `Checking alerts for <strong>${esc(state.location.label)}</strong>.` : "Not set. Add it to get live weather alerts."}</p>
      <a class="link-btn" href="#/place">${state.location ? "Change place" : "Add place"}</a>
    </div>
  </section>`;
}

function installHelp() {
  if (isStandalone()) return `<p>You're using the installed app.</p>`;
  if (installPrompt) return `<p><button type="button" class="btn" data-action="install">Install Kitwise</button></p>`;
  if (/iPhone|iPad|iPod/.test(navigator.userAgent)) return `<p>On iPhone or iPad: open Kitwise in Safari, tap the Share button, then <strong>Add to Home Screen</strong>.</p>`;
  return `<p>In your browser's menu, choose <strong>Install app</strong> or <strong>Add to Home screen</strong>. On iPhone, use Safari's Share button, then Add to Home Screen.</p>`;
}

function screenAbout() {
  return `<section class="screen about">
    ${pageHead({ title: "About and sources", back: state.setupDone ? "#/more" : "#/setup/1" })}
    <div class="card">
      <p>Kitwise is a planning tool, not official guidance. In an emergency, follow instructions from local officials.</p>
    </div>
    <div class="card">
      <h2>Where the numbers come from</h2>
      <ul class="about-list">
        <li>Water: one gallon per person per day, doubled in extreme heat. <a href="${SOURCES.ready.url}" target="_blank" rel="noopener">Ready.gov</a>, <a href="${SOURCES.redcross.url}" target="_blank" rel="noopener">Red Cross</a>.</li>
        <li>Home kit up to 2 weeks, go-bag 3 days, 7 days of prescriptions. <a href="${SOURCES.redcross.url}" target="_blank" rel="noopener">Red Cross</a>.</li>
        <li>Calories per person: inside the ranges in USDA's Dietary Guidelines. <a href="${SOURCES.usda.url}" target="_blank" rel="noopener">USDA calorie guide</a>.</li>
        <li>Pets: at least 7 days of food and water. <a href="${SOURCES.aspca.url}" target="_blank" rel="noopener">ASPCA</a>. Daily pet water: a <a href="${SOURCES.pets.url}" target="_blank" rel="noopener">vet guideline</a>.</li>
        <li>"What to do now" steps during alerts: Ready.gov's page for each hazard.</li>
      </ul>
      <p><strong>Estimates:</strong> the split between foods, diapers per day, batteries, masks, wipes, trash bags, hand warmers and electrolytes. No official source gives a number for these, so they're marked in your list. All prices are rough, and you can edit them.</p>
      <p>Weather alerts come from the <a href="https://www.weather.gov/" target="_blank" rel="noopener">National Weather Service</a> and cover the US only. Place search uses <a href="https://nominatim.openstreetmap.org/" target="_blank" rel="noopener">Nominatim</a>, data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>.</p>
    </div>
    <div class="card">
      <h2>Install it like an app</h2>
      ${installHelp()}
      <p>Once installed, Kitwise opens without a connection and shows the last weather alerts it saw, with the time it checked.</p>
    </div>
    <div class="card">
      <h2>Money and privacy</h2>
      <p>${affiliateOn()
        ? `Kitwise is free. Some list items have "Find on Amazon" links. If you buy through one, Kitwise earns a small commission at no extra cost to you. As an Amazon Associate I earn from qualifying purchases. What goes in your kit comes from the sources above, never from what pays.`
        : `Kitwise is free. What goes in your kit comes from the sources above.`}</p>
      <p>Your plan is saved on this device only. There are no accounts. Share links carry your household (how many people and pets, kit type, days), never your place.${isSet(GOATCOUNTER_CODE)
        ? ` Kitwise counts anonymous visits and button taps with <a href="https://www.goatcounter.com/" target="_blank" rel="noopener">GoatCounter</a>: no cookies and nothing that identifies you.`
        : ` Kitwise doesn't track you.`}</p>
      <p>Kitwise is an independent student project. It is not affiliated with FEMA, Ready.gov or the American Red Cross.</p>
    </div>
  </section>`;
}

/* ---------- a kit someone shared ---------- */

function screenShared(code) {
  const shared = decodeShare(code);
  if (!shared) {
    return `<section class="screen solo">
      ${pageHead({ title: "That kit link didn't work", sub: "It may have been cut off when it was copied. You can set up your own kit in about a minute." })}
      <a class="btn big" href="#/setup/1">Set up my kit</a>
    </section>`;
  }
  const v = withState(shared, () => {
    const kit = computeKit();
    return { kit, who: describeHousehold(), answer: headline(kit) };
  });
  const items = v.kit.lines.filter((l) => !l.reminder);
  return `<section class="screen solo">
    <div class="home-top"><span class="brand-mini">${brandMark()} Kitwise</span></div>
    <h1 class="hello" tabindex="-1">A kit someone shared with you</h1>
    <div class="answer-card">
      <p class="answer-for">${shared.kit === "bag" ? "Go-bag" : "Home kit"}, ${daysLabel(v.kit.days)}, for ${esc(v.who)}</p>
      <p class="answer">${v.answer}</p>
    </div>
    <p class="lede">Use their household as a starting point, or set up your own.${state.setupDone ? " Using theirs replaces your household. Your checkmarks and dates stay." : ""}</p>
    <div class="stack-btns">
      <button type="button" class="btn big" data-action="use-shared" data-code="${esc(code)}">Use this household</button>
      <a class="btn big quiet" href="#/setup/1">Set up my own</a>
    </div>
    <details class="shared-list card">
      <summary>See what's on their list (${items.length} items)</summary>
      <ul>${items.map((l) => `<li><strong>${esc(l.name)}</strong> <span>${esc(buyText(l))}</span></li>`).join("")}</ul>
    </details>
  </section>`;
}

/* ---------- tab bar ---------- */

function tabBar(active) {
  const hot = liveAlerts().length > 0 && !!state.location;
  const tabs = [["home", "Home", "home"], ["list", "My kit", "clipboard"], ["budget", "Budget", "wallet"], ["alerts", "Alerts", "bell"], ["more", "More", "grid"]];
  return `<nav class="tabbar" aria-label="Main">${tabs.map(([r, label, ic]) => `
    <a href="#/${r}" class="tab ${active === r ? "on" : ""}" ${active === r ? 'aria-current="page"' : ""}>
      <span class="tab-ico">${icon(ic)}${r === "alerts" && hot ? '<span class="tab-dot" aria-hidden="true"></span>' : ""}</span>
      <span class="tab-label">${label}${r === "alerts" && hot ? '<span class="sr-only">, active alerts</span>' : ""}</span>
    </a>`).join("")}</nav>`;
}

/* ---------- the router + redraw ---------- */

// Remember which button or box had focus, so keyboard users don't get thrown to the top.
function focusKey(el) {
  if (!el || !app.contains(el)) return null;
  if (el.id) return "#" + el.id;
  return Object.keys(el.dataset).length ? JSON.stringify(el.dataset) : null;
}
function findByKey(key) {
  if (!key) return null;
  if (key[0] === "#") return document.getElementById(key.slice(1));
  return [...app.querySelectorAll("[data-action],[data-have],[data-price],[data-upkeep]")].find((el) => JSON.stringify(el.dataset) === key) || null;
}

function startRoute() { return state.setupDone ? "home" : state.introSeen ? "setup/1" : "intro/1"; }

function render() {
  const r = route();
  if (r.name === "plan") { go("budget"); return; } // old links
  if (!ROUTES.includes(r.name)) { go(startRoute()); return; }
  if (!state.setupDone && !["intro", "setup", "about", "kit", "place"].includes(r.name)) { go(startRoute()); return; }

  trackScreen(r);
  const keep = focusKey(document.activeElement);
  const kit = computeKit();
  const body = {
    intro: () => screenIntro(r.n),
    setup: () => screenSetup(r.n),
    home: () => screenHome(kit),
    list: () => screenList(kit),
    cat: () => screenCat(kit, r.arg),
    budget: () => screenBudget(kit),
    alerts: () => screenAlerts(kit),
    place: () => screenPlace(),
    more: () => screenMore(),
    upkeep: () => screenUpkeep(),
    tune: () => screenTune(),
    about: () => screenAbout(),
    kit: () => screenShared(r.arg),
  }[r.name]();
  if (route().name !== r.name || route().arg !== r.arg) return; // a screen redirected

  const tabs = !NO_TABS.includes(r.name) && state.setupDone;
  app.innerHTML = body + (tabs ? tabBar(TAB_FOR[r.name]) : "");
  document.body.classList.toggle("has-tabs", tabs);
  document.body.dataset.screen = r.name;
  const f = findByKey(keep);
  if (f) {
    f.focus({ preventScroll: true });
    if (f.type === "text") f.setSelectionRange(f.value.length, f.value.length);
  }
  // Read the new answer out loud when something the person did changed it.
  if (r.name === "home") {
    const now = plainText(headline(kit));
    if (lastAnswer !== null && now !== lastAnswer) announce(now);
    lastAnswer = now;
  } else lastAnswer = null;
  saveState();
}

window.addEventListener("hashchange", () => {
  locNote = null;
  shareNote = null;
  track("view", route().name);
  render();
  window.scrollTo(0, 0);
  const h = app.querySelector("h1");
  if (h) h.focus({ preventScroll: true });
});

/* ================= 6. EVENTS ================= */

// Event delegation: ONE listener on #app catches every click, even on buttons
// that were drawn after the page loaded. Each button says what it does in data-action.

async function refreshAlerts() {
  if (!state.location) return;
  if (!navigator.onLine) { alertStatus = "offline"; render(); return; }
  alertStatus = "loading";
  render();
  try {
    const items = await fetchAlerts(state.location.lat, state.location.lon);
    state.alerts = { items, fetchedAt: new Date().toISOString() };
    alertStatus = "";
  } catch (e) {
    alertStatus = e.message === "outside-us" ? "outside" : navigator.onLine ? "error" : "offline";
    if (alertStatus === "outside") state.alerts = { items: [], fetchedAt: new Date().toISOString() };
  }
  render();
}

async function setLocation(loc) {
  state.location = loc;
  state.alerts = null;
  locNote = null;
  await refreshAlerts();
}

// Only runs when the person presses Find (Nominatim's rules: no search-as-you-type, 1 request per second).
async function findPlace() {
  const q = locDraft.trim();
  if (!q) { locNote = { msg: "Type a city or ZIP code first.", err: true }; render(); return; }
  if (Date.now() - lastSearch < SEARCH_GAP_MS) return;
  lastSearch = Date.now();
  locBusy = true;
  locNote = { msg: "Looking that up…" };
  render();
  try {
    const loc = await searchPlace(q);
    locDraft = "";
    locBusy = false;
    await setLocation(loc);
  } catch (err) {
    locBusy = false;
    locNote = { err: true, msg: err.message === "not-found"
      ? `Couldn't find "${esc(q)}" in the US. Try a ZIP code or "City, ST".`
      : "Couldn't search right now. Check your connection and try again." };
    render();
  }
}

function useGps() {
  if (!navigator.geolocation) { locNote = { msg: "This browser can't share your location. Type a city or ZIP instead.", err: true }; render(); return; }
  locNote = { msg: "Finding you…" };
  render();
  navigator.geolocation.getCurrentPosition(async (pos) => {
    const lat = pos.coords.latitude, lon = pos.coords.longitude;
    const label = await nameForPoint(lat, lon);
    await setLocation({ lat, lon, label });
  }, () => { locNote = { msg: "Location is off for this site. Type a city or ZIP instead.", err: true }; render(); }, { timeout: 10000, maximumAge: 600000 });
}

// Share this kit. FOR: one tap to send your plan to family. Uses the phone's share sheet
// (Web Share API) when there is one, otherwise copies the link.
async function shareKit() {
  const link = shareLink();
  const text = `Our emergency kit plan from Kitwise: ${plainText(headline(computeKit()))}`;
  track("share", "tap");
  if (navigator.share) {
    try {
      await navigator.share({ title: "Our emergency kit", text, url: link });
      track("share", "sheet");
      return;
    } catch (e) {
      if (e && e.name === "AbortError") return; // they closed the share sheet
    }
  }
  try {
    await navigator.clipboard.writeText(link);
    shareNote = { msg: "Link copied. Paste it in a text or email." };
    track("share", "copied");
  } catch (e) {
    shareNote = { msg: "Copy this link:", link };
  }
  render();
  if (shareNote && shareNote.link) { const i = $("shareLink"); if (i) { i.focus(); i.select(); } }
}

async function installApp() {
  if (!installPrompt) return;
  installPrompt.prompt();
  try {
    const choice = await installPrompt.userChoice;
    track("install", choice && choice.outcome);
  } catch (e) { /* ignore */ }
  installPrompt = null;
  render();
}

// The copied list never carries affiliate links: Amazon doesn't allow them in texts or emails.
function copyList(btn) {
  const kit = computeKit();
  const rows = kit.lines.filter((l) => !state.have[l.id]).map((l) => `- ${l.name}: ${(l.buy || `${l.packs} × ${l.unit}`)}${l.reminder ? "" : ` (${roundMoney(l.cost)})`}`);
  const text = `Kitwise shopping list\n${rows.join("\n")}\nTotal: ${roundMoney(kit.totals.cost)}`;
  const label = btn.innerHTML;
  const done = () => { btn.textContent = "Copied"; setTimeout(() => { if (btn.isConnected) btn.innerHTML = label; }, 1500); };
  if (navigator.clipboard) navigator.clipboard.writeText(text).then(done, () => window.prompt("Copy this:", text));
  else window.prompt("Copy this:", text);
}

function printChecklist() {
  track("print");
  const doPrint = () => { try { window.print(); } catch (e) { /* some embedded viewers block printing */ } };
  if (route().name === "list") doPrint();
  else { go("list"); setTimeout(doPrint, 300); }
}

const ACTIONS = {
  step(b) {
    const group = state[b.dataset.group];
    group[b.dataset.key] = Math.max(0, Math.min(20, (group[b.dataset.key] || 0) + Number(b.dataset.step)));
    render();
    const info = (b.dataset.group === "people" ? PEOPLE : PETS)[b.dataset.key];
    announce(`${info.label}: ${group[b.dataset.key]}`);
  },
  kit(b) { state.kit = b.dataset.kit; render(); },
  days(b) { if (!b.disabled) { state.days = Number(b.dataset.days); track("days", String(state.days)); render(); } },
  threat(b) {
    const k = b.dataset.threat;
    if (alertThreats()[k]) return; // switched on by a live alert, can't turn off
    state.threats = state.threats.includes(k) ? state.threats.filter((t) => t !== k) : [...state.threats, k];
    render();
  },
  pay(b) { state.paychecks = Number(b.dataset.pay); render(); },
  "plan-by"(b) { state.planBy = b.dataset.by; track("plan-by", state.planBy); render(); },
  spare(b) { state.spare = Number(b.dataset.spare); render(); },
  "pay-every"(b) { state.payEvery = b.dataset.every; render(); },
  checked(b) { state.upkeep[b.dataset.checked] = todayISO(); render(); },
  refresh() { refreshAlerts(); },
  geo() { useGps(); },
  copy(b) { track("copy-list"); copyList(b); },
  share() { shareKit(); },
  install() { installApp(); },
  print() { printChecklist(); },
  "reset-prices"() { state.prices = {}; render(); },
  "intro-done"() { state.introSeen = true; saveState(); go("setup/1"); },
  finish() { state.setupDone = true; state.introSeen = true; track("setup-done", state.kit); saveState(); go("home"); },
  "use-shared"(b) {
    const shared = decodeShare(b.dataset.code);
    if (!shared) return;
    Object.assign(state, shared, { setupDone: true, introSeen: true });
    track("share", "used");
    saveState();
    go("home");
  },
};

function bindEvents() {
  app.addEventListener("click", (e) => {
    const shop = e.target.closest("a[data-shop]");
    if (shop) { track("shop", shop.dataset.shop); return; } // let the link open normally
    const b = e.target.closest("[data-action]");
    if (b && ACTIONS[b.dataset.action]) ACTIONS[b.dataset.action](b);
  });

  app.addEventListener("input", (e) => { if (e.target.id === "locInput") locDraft = e.target.value; });

  app.addEventListener("submit", (e) => {
    e.preventDefault();
    if (e.target.id === "locForm") findPlace();
  });

  app.addEventListener("change", (e) => {
    const t = e.target;
    if (t.id === "showMath") state.showMath = t.checked;
    else if (t.id === "editPrices") state.editPrices = t.checked;
    else if (t.dataset.have) state.have[t.dataset.have] = t.checked;
    else if (t.dataset.price) {
      const v = parseFloat(t.value);
      if (!isNaN(v) && v >= 0) state.prices[t.dataset.price] = v;
    } else if (t.dataset.upkeep) state.upkeep[t.dataset.upkeep] = t.value;
    else if (t.id === "spareInput") {
      const v = Math.round(parseFloat(t.value));
      if (!(v >= 1)) return;
      state.spare = v;
    }
    else return;
    render();
  });

  // "Skip to main content" for keyboard users: jump to the screen's heading.
  const skip = $("skip");
  if (skip) skip.addEventListener("click", (e) => {
    e.preventDefault();
    const h = app.querySelector("h1");
    if (h) h.focus();
  });

  // Chrome and Android offer to install PWAs. Save the offer and show our own "Install app" button.
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    installPrompt = e;
    if (["home", "about"].includes(route().name)) render();
  });
  window.addEventListener("appinstalled", () => { installPrompt = null; track("install", "done"); });

  window.addEventListener("online", refreshAlerts);
}

/* ================= START ================= */
bindEvents();
loadAnalytics();
render();
if (state.location && state.setupDone) refreshAlerts();
