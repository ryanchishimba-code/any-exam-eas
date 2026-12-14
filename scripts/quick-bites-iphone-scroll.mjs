/**
 * iPhone WebKit check for the Medical Math scroll jump.
 * Two players share id="quick-bites-player", matching every board page
 * (the board section, then Medical Math). Records window.scrollY at play
 * start and 3 seconds later for the old lookup and the section-scoped lookup.
 */
import { devices, webkit } from "@playwright/test";

const html = `<!doctype html>
<html>
<body style="margin:0">
  <section id="video-quick-bites" style="height:1400px">
    <div id="quick-bites-player" data-quick-bites-player style="height:220px;background:#111"></div>
    <p>Board library</p>
  </section>
  <section id="video-quick-bites-medmath" style="height:1400px">
    <div id="quick-bites-player" data-quick-bites-player style="height:220px;background:#333">
      <video id="calc" playsinline width="390" height="220"></video>
    </div>
    <button id="play" type="button">Play calculations</button>
  </section>
</body>
</html>`;

function inView(rect, viewportHeight) {
  if (rect.height <= 0) return true;
  const visible = Math.min(rect.bottom, viewportHeight) - Math.max(rect.top, 0);
  return visible >= Math.min(rect.height, viewportHeight) * 0.6;
}

const browser = await webkit.launch();
const context = await browser.newContext({ ...devices["iPhone 13"] });
const page = await context.newPage();
await page.setContent(html, { waitUntil: "load" });

async function parkOnMedicalMath() {
  await page.evaluate(() => {
    document.getElementById("video-quick-bites-medmath").scrollIntoView();
  });
  await page.waitForTimeout(100);
  return page.evaluate(() => window.scrollY);
}

const parked = await parkOnMedicalMath();

const before = await page.evaluate((viewportHeight) => {
  const start = window.scrollY;
  const player = document.getElementById("quick-bites-player");
  const rect = player.getBoundingClientRect();
  const visible =
    Math.min(rect.bottom, viewportHeight) - Math.max(rect.top, 0);
  const onScreen = visible >= Math.min(rect.height, viewportHeight) * 0.6;
  if (!onScreen) player.scrollIntoView({ behavior: "auto", block: "nearest" });
  document.getElementById("calc").play().catch(() => {});
  return { start, atPlay: window.scrollY, lookedUpId: player.parentElement.id };
}, 844);

await page.waitForTimeout(3000);
const beforeLater = await page.evaluate(() => window.scrollY);

await parkOnMedicalMath();

const after = await page.evaluate((viewportHeight) => {
  const start = window.scrollY;
  const section = document.getElementById("video-quick-bites-medmath");
  const player = section.querySelector("[data-quick-bites-player]");
  const rect = player.getBoundingClientRect();
  const visible =
    Math.min(rect.bottom, viewportHeight) - Math.max(rect.top, 0);
  const onScreen = visible >= Math.min(rect.height, viewportHeight) * 0.6;
  if (!onScreen) player.scrollIntoView({ behavior: "auto", block: "nearest" });
  document.getElementById("calc").play().catch(() => {});
  return { start, atPlay: window.scrollY, onScreen, lookedUpSection: section.id };
}, 844);

await page.waitForTimeout(3000);
const afterLater = await page.evaluate(() => window.scrollY);

console.log(
  JSON.stringify(
    {
      device: "iPhone 13",
      engine: "webkit",
      parkedOnMedicalMath: parked,
      before: { ...before, after3s: beforeLater },
      after: { ...after, after3s: afterLater },
      inViewHelper: inView.toString(),
    },
    null,
    2
  )
);

await browser.close();
