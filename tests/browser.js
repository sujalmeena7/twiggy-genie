import { chromium } from "playwright";
import { start } from "./harness.js";
import { mkdirSync } from "node:fs";
import assert from "node:assert/strict";
mkdirSync("test-output", { recursive: true });
const server = await start();
let browser;
try {
  browser = await chromium.launch({
    channel: "chrome",
    args: ["--disable-gpu"],
  });
  const context = await browser.newContext({
    viewport: { width: 1360, height: 860 },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(25000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(server.url);
  await page.locator(".tiles").waitFor();
  const cookie = (await page.context().cookies()).find(
    (c) => c.name === "twiggy",
  );
  assert.ok(
    cookie?.httpOnly && cookie.sameSite === "Strict" && cookie.path === "/api",
  );
  assert.equal(await page.evaluate(() => localStorage.getItem("twiggy")), null);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
  await page.screenshot({ path: "test-output/home.png" });
  for (const name of ["Explore", "Orders", "Ask Genie"]) {
    await page.locator("nav").getByText(name).click();
    await page.waitForTimeout(350);
    assert.equal(await page.locator("nav [aria-current]").innerText(), name);
    assert.equal(await page.locator(".tab-fill").count(), 1);
    if (name === "Explore") {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.locator(".venue-icon svg").first().waitFor();
      await page.getByLabel("Sort restaurants").selectOption("eta");
      const minutes = (
        await page.locator(".venue-stats span:last-child").allTextContents()
      ).map(Number.parseFloat);
      assert.ok(minutes.length > 1);
      assert.deepEqual(
        minutes,
        minutes.toSorted((a, b) => a - b),
      );
      await page
        .getByLabel("Cuisine", { exact: true })
        .selectOption("South Indian");
      const labels = await page.locator(".restaurant small").allTextContents();
      assert.ok(
        labels.length &&
          labels.every((label) => label.startsWith("South Indian")),
      );
      await page.getByLabel("Search restaurants and dishes").fill("dosa");
      await page.waitForResponse("**/api/tools/search_restaurants");
      await page.locator(".restaurant").first().click();
      await page.locator(".dish-title").first().waitFor();
      assert.ok(
        (await page.locator(".dish-title").allTextContents()).every((label) =>
          /dosa/i.test(label),
        ),
      );
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: "test-output/phone.png", fullPage: true });
  // Hold a real offline request until the waiting UI has completed one cycle.
  const pending = page.waitForRequest("**/api/chat");
  const { promise, resolve } = Promise.withResolvers();
  await page.route(
    "**/api/chat",
    async (route) => {
      await promise;
      await route.continue();
    },
    { times: 1 },
  );
  await page.locator(".tiles button").first().click();
  await pending;
  try {
    await page.waitForFunction(() => {
      const dots = [...document.querySelectorAll(".dots i")];
      const heights = dots.map((dot) => dot.getBoundingClientRect().top);
      return (
        dots.length === 3 && Math.max(...heights) - Math.min(...heights) > 4
      );
    });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.waitForFunction(() =>
      [...document.querySelectorAll(".dots i")].every(
        (dot) => getComputedStyle(dot).animationName === "none",
      ),
    );
    await page.emulateMedia({ reducedMotion: "no-preference" });
    const quote = page.locator(".food-quote span");
    await quote.waitFor();
    const first = await quote.textContent();
    await page.waitForTimeout(350);
    await page.screenshot({ path: "test-output/thinking.png" });
    await page.waitForFunction((previous) => {
      const next = document.querySelector(".food-quote span")?.textContent;
      return next && next !== previous;
    }, first);
  } finally {
    resolve();
  }
  await page.locator(".pick").first().waitFor();
  await page.locator(".reasons").waitFor();
  await page.locator(".thinking").waitFor({ state: "detached" });
  await page.waitForTimeout(450);
  await page.screenshot({ path: "test-output/picks.png" });
  await page.locator("article button").first().click();
  await page.locator(".bag sup").waitFor();
  await page.getByRole("button", { name: "Add one", exact: true }).click();
  await page.locator('.bag[aria-label="Cart, 2 items"]').waitFor();
  await page.getByRole("button", { name: "Remove one", exact: true }).click();
  await page.locator('.bag[aria-label="Cart, 1 item"]').waitFor();
  await page.locator(".bag").click();
  await page.locator("dialog").getByText("Compare swaps").click();
  await page.locator(".swap-choice button").first().waitFor();
  await page.waitForTimeout(550);
  await page.screenshot({ path: "test-output/swaps.png" });
  await page.locator(".swap-choice button").first().click();
  await page.getByText("Yes, place order").click();
  await page.locator(".order").waitFor();
  await page.getByText("Cancel order").click();
  await page.getByText("CANCELLED", { exact: true }).waitFor();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  await page.locator(".tiles").waitFor();
  await page.locator("nav").getByText("Orders").click();
  await page.getByText("My orders").waitFor();
  assert.equal(
    await page
      .locator(".workspace main")
      .evaluate((el) => getComputedStyle(el).transform),
    "none",
  );
  assert.deepEqual(errors, []);
  console.log("Browser checkout and cancellation passed");
  const second = await page.context().newPage();
  second.setDefaultTimeout(25000);
  await second.goto(server.url);
  await page.locator("nav").getByText("Ask Genie").click();
  await second.locator(".prefs").click();
  await page.locator(".prefs").click();
  await page.locator('input[value="dairy"]').check();
  await page.getByText("Save preferences").click();
  await page.locator("dialog").waitFor({ state: "hidden" });
  await second.waitForFunction(
    () => document.querySelector('dialog input[value="dairy"]')?.checked,
  );
  await second.locator('input[name="address"]').fill("Sample address");
  await second.getByText("Save preferences").click();
  await second.locator("dialog").waitFor({ state: "hidden" });
  await page.waitForFunction(async () => {
    const { profile } = await (
      await fetch("/api/me", { headers: { "X-Twiggy": "web" } })
    ).json();
    return (
      profile.address === "Sample address" &&
      profile.allergens.includes("dairy")
    );
  });
  await page.locator(".prefs").click();
  await page.waitForFunction(
    () =>
      document.querySelector('dialog input[name="address"]')?.value ===
      "Sample address",
  );
  await page.keyboard.press("Escape");
  async function ask(tab, text) {
    const box = tab.locator("textarea");
    await box.fill(text);
    const response = tab.waitForResponse("**/api/chat");
    await box.press("Enter");
    return JSON.parse(
      (await (await response).text()).trim().split("\n").at(-1),
    );
  }
  assert.ok((await ask(page, "show dosa")).turn);
  assert.ok((await ask(second, "show idli")).turn);
  assert.match((await ask(page, "first")).error, /another tab/);
  assert.equal((await ask(second, "first")).kind, "preview");
  console.log("Cross-tab profile and recommendation isolation passed");
  const mobile = await browser.newPage({
    viewport: { width: 390, height: 844 },
  });
  mobile.setDefaultTimeout(25000);
  await mobile.goto(server.url);
  assert.equal(
    (
      await ask(
        mobile,
        "order two masala dosas, one paneer butter masala and a brownie under ₹800",
      )
    ).kind,
    "budget",
  );
  await mobile.getByRole("button", { name: "Review ₹556 meal" }).waitFor();
  assert.equal((await ask(mobile, "budget ab 900")).kind, "meal");
  await mobile.getByRole("button", { name: "Add meal", exact: true }).click();
  await mobile.getByText("Yes, place order").waitFor();
  assert.ok(
    await mobile.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  assert.equal((await ask(mobile, "yes")).kind, "placed");
  console.log("Mobile combined meal, revised budget and consent passed");
} finally {
  await browser?.close();
  server.stop();
}
