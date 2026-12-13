import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";

const base = process.env.APP_URL ?? "http://localhost:3000";
await mkdir("docs/screenshots", { recursive: true });

const browser = await chromium.launch();

const modes = [
  {
    name: "home-desktop",
    viewport: { width: 1440, height: 1000 },
    deviceScaleFactor: 1,
    isMobile: false,
    hasTouch: false,
  },
  {
    name: "home-mobile",
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  },
];

for (const mode of modes) {
  const page = await browser.newPage({
    viewport: mode.viewport,
    deviceScaleFactor: mode.deviceScaleFactor,
    isMobile: mode.isMobile,
    hasTouch: mode.hasTouch,
    extraHTTPHeaders: { "x-real-ip": "10.20.30.40" },
  });

  await page.goto(base, { waitUntil: "networkidle" });
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  console.log(`${mode.name}: horizontal overflow = ${overflow}px (0 is correct)`);

  await page.screenshot({
    path: `docs/screenshots/${mode.name}.png`,
    fullPage: true,
  });

  await page.locator(".suggestion .ask-this").first().click();
  await page.waitForSelector(".answer .provenance", { timeout: 90_000 });
  await page.waitForTimeout(600);

  const provenance = (await page.locator(".answer .provenance").first().innerText()).replace(/\n/g, " ");
  console.log(`${mode.name}: provenance "${provenance}"`);

  await page.screenshot({
    path: `docs/screenshots/${mode.name}-answer.png`,
    fullPage: true,
  });

  if (!mode.isMobile) {
    await page.locator("#question").fill("What is Wikipedia?");
    await page.locator(".ask-submit").click();
    await page
      .locator(".answer .provenance", { hasText: "Wikipedia" })
      .waitFor({ state: "visible", timeout: 90_000 });
    await page.waitForTimeout(500);
    await page.screenshot({
      path: "docs/screenshots/home-desktop-outside.png",
      fullPage: true,
    });
  }

  if (mode.isMobile) {
    await page.locator(".source-mobile > summary").click();
    await page.waitForTimeout(400);
    await page.screenshot({
      path: "docs/screenshots/home-mobile-sources.png",
      fullPage: true,
    });
  }

  await page.close();
}

await browser.close();
console.log("screenshots written to docs/screenshots");
