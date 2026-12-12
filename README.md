# Kitwise

A free web app that tells a household exactly what to put in an emergency kit: how much water, food, light, first aid, and baby and pet supplies to get, priced in real store pack sizes and adjusted for live National Weather Service alerts where they live.

**Live:** https://danielawotoye.github.io/ready/

- Three intro slides, four one-question setup screens, then a one-sentence answer.
- App layout: Home, My kit, Budget, Alerts and More tabs; a colored page for each part of the kit.
- Live NWS alerts add the right supplies and show "what to do now" steps from Ready.gov.
- Spread the cost over paychecks, track when things expire, print a checklist, share your kit.
- Installable on phones, and works offline. No accounts; your plan stays on your device.
- Quantities come from Ready.gov, the American Red Cross, USDA, CDC and ASPCA where they give numbers. Estimates are labeled in the app.

Kitwise is an independent student project. It is not affiliated with FEMA, Ready.gov or the American Red Cross.

## Files

| File | What it is |
|---|---|
| `index.html` | The page shell, SEO and social-preview tags |
| `app.js` | Everything the app does: numbers at the top, then state, APIs, the kit engine, screens, events |
| `style.css` | Look (Poppins, violet + section colours), light and dark themes, print layout |
| `sw.js` | Service worker (offline) |
| `manifest.json`, `icon-*.png` | Installable-app settings and icons |
| `og-image.png` | The picture that shows when the link is shared |
| `sitemap.xml`, `404.html` | For search engines, and a redirect for bad links |
| `tests/run.js` | Automated tests |

## After you sign up for programs

At the top of `app.js`:

```js
const AMAZON_TAG = "YOURTAG-20";      // your Amazon Associates tracking ID, e.g. "readykit-20"
const GOATCOUNTER_CODE = "YOURCODE";  // your GoatCounter code, e.g. "readykit"
```

Anything still starting with `YOUR` counts as "not set". While the tag isn't set, shop links work but earn nothing, and the commission disclosure stays hidden. Once it's set, the disclosure and Amazon's required sentence show up automatically.

## Deploying an update

1. Bump the version in **two** places so phones don't mix old and new files:
   - `index.html`: `style.css?v=7` and `app.js?v=7` → `?v=8`
   - `sw.js`: `const CACHE = "ready-v7"` → `"ready-v8"`, and the two `?v=` entries in `CORE`
2. Commit to `main`. GitHub Pages rebuilds in about a minute.
3. If a phone shows a blank page or the old look: hard refresh, or clear the site's data once.

## Running the tests

```bash
npm i -D playwright axe-core
npx playwright install chromium
node tests/run.js
```

The tests stub out weather, place search, Amazon and analytics, so they run offline. They check light and dark mode, phone widths, large text, contrast, an accessibility audit, offline mode, alerts, sharing, printing, affiliate links and the disclosure. Screenshots land in `tests/shots/`.

## Icons and pictures

All icons and the intro illustrations are drawn in code (SVG) in `app.js`, so there are no image files to manage and no licences to track.
