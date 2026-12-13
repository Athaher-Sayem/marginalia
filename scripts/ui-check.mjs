import { chromium } from "playwright";

const base = process.env.APP_URL ?? "http://localhost:3000";
const browser = await chromium.launch();
const results = [];

function check(name, ok, detail = "") {
  results.push({ name, ok: Boolean(ok) });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}

const page = await browser.newPage({
  viewport: { width: 1440, height: 1000 },
  extraHTTPHeaders: { "x-real-ip": "10.40.1.1" },
});

await page.goto(base, { waitUntil: "networkidle" });
check("initial source library lists two documents", (await page.locator(".source-aside .document-list li").count()) === 2);
check("initial answer area is empty, not fake", await page.locator(".answer-idle").isVisible());
check("no horizontal overflow at 1440", await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));

await page.locator(".suggestion .ask-this").first().click();
await page.locator(".answer-loading").waitFor({ state: "visible", timeout: 15_000 });
check("answer loading state appears", true);
check("source loading placeholders appear", (await page.locator(".source-skeleton-card").count()) >= 1);

await page.locator(".answer .provenance").waitFor({ state: "visible", timeout: 90_000 });
await page.waitForTimeout(700);

check("desktop source sidebar is visible", await page.locator(".source-aside").isVisible());
const sourceCount = await page.locator(".source-aside .source-card").count();
check("retrieved source cards render", sourceCount > 0, `${sourceCount} cards`);
check("inline citations render", (await page.locator(".answer .citation").count()) > 0);

const href = await page.locator(".source-aside .source-open").first().getAttribute("href");
check(
  "PDF link is real and page-anchored",
  Boolean(href && href.startsWith("/pdfs/") && href.includes("#page=")),
  href ?? "missing",
);

const firstCitation = page.locator(".answer .citation").first();
const citationNumber = (await firstCitation.innerText()).trim();
await firstCitation.click();
await page.waitForTimeout(350);

const selectedCard = page.locator(`#source-desktop-${citationNumber}`);
check("citation selects matching source", await selectedCard.evaluate((el) => el.classList.contains("is-selected")));
check("citation reports pressed state", (await firstCitation.getAttribute("aria-pressed")) === "true");
check("selected source has a text label", await selectedCard.locator(".source-selected").isVisible());

if (sourceCount > 1) {
  await page.locator("#source-desktop-2 .source-index").click();
  await page.waitForTimeout(250);
  check("source click selects source", await page.locator("#source-desktop-2").evaluate((el) => el.classList.contains("is-selected")));
  check("matching answer citation is highlighted", (await page.locator('.answer .citation[aria-pressed="true"]').count()) > 0);
}

const stickyState = await page.evaluate(() => {
  const aside = document.querySelector(".source-aside");
  const main = document.querySelector(".workspace-main");
  if (!aside || !main) return null;
  return {
    position: getComputedStyle(aside).position,
    asideHeight: aside.getBoundingClientRect().height,
    mainHeight: main.getBoundingClientRect().height,
  };
});

check("source panel uses sticky positioning", stickyState?.position === "sticky");

if (stickyState && stickyState.mainHeight > stickyState.asideHeight + 80) {
  await page.evaluate(() => window.scrollTo(0, 500));
  await page.waitForTimeout(350);
  const stickyTop = await page
    .locator(".source-aside")
    .evaluate((el) => Math.round(el.getBoundingClientRect().top));
  check(
    "source panel stays in view while reading",
    stickyTop >= 0 && stickyTop <= 40,
    `${stickyTop}px`,
  );
} else {
  check("source panel already fits beside the answer", true);
}

for (const width of [1000, 390]) {
  await page.setViewportSize({ width, height: 900 });
  await page.waitForTimeout(300);
  check(`no horizontal overflow at ${width}`, await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
}

const mobileCitation = page.locator(".answer .citation").first();
await mobileCitation.scrollIntoViewIfNeeded();
await mobileCitation.click();
await page.waitForTimeout(500);
check("mobile source panel opens on citation", await page.locator(".source-mobile").evaluate((el) => el.open));
check("mobile selected source is visible", (await page.locator(".source-mobile .source-card.is-selected").count()) > 0);

const errorPage = await browser.newPage({
  viewport: { width: 1440, height: 900 },
  extraHTTPHeaders: { "x-real-ip": "10.40.2.1" },
});
await errorPage.route("**/api/ask", (route) => route.abort());
await errorPage.goto(base, { waitUntil: "networkidle" });
await errorPage.locator("#question").fill("What is clustering?");
await errorPage.locator(".ask-submit").click();
await errorPage.locator(".answer-error").waitFor({ state: "visible", timeout: 20_000 });
check("error state shows a retry action", await errorPage.locator(".retry-button").isVisible());
check(
  "source panel shows its error state",
  (await errorPage.locator(".source-aside .source-empty").innerText()).includes("Sources unavailable"),
);

await errorPage.unroute("**/api/ask");
await errorPage.locator(".retry-button").click();
await errorPage.locator(".answer .provenance").waitFor({ state: "visible", timeout: 90_000 });
check("retry succeeds after a failed request", true);

await errorPage.locator("#question").fill("What is Wikipedia?");
await errorPage.locator(".ask-submit").click();
await errorPage
  .locator(".answer .provenance", { hasText: "Wikipedia" })
  .waitFor({ state: "visible", timeout: 90_000 });

check(
  "external answer is labelled outside",
  (await errorPage.locator(".answer .provenance").innerText()).includes("Outside the PDFs"),
);
check(
  "external source card renders",
  await errorPage.locator(".source-aside .source-external").isVisible(),
);
check(
  "external source title is Wikipedia",
  (await errorPage.locator(".source-aside .source-external .source-heading").innerText())
    .toLowerCase()
    .includes("wikipedia"),
);
check(
  "external source count is shown",
  (await errorPage.locator(".source-aside .source-count").innerText())
    .toLowerCase()
    .includes("external source"),
);

const wikiHref = await errorPage
  .locator(".source-aside .source-external .source-open")
  .getAttribute("href");
check(
  "external source links to Wikipedia",
  Boolean(wikiHref?.startsWith("https://en.wikipedia.org/")),
  wikiHref ?? "missing",
);

await browser.close();

const passed = results.filter((result) => result.ok).length;
console.log(`\n${passed}/${results.length} UI checks passed`);
if (passed !== results.length) process.exit(1);
