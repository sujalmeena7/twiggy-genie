import { chromium } from "playwright";
import assert from "node:assert/strict";
import { start } from "./harness.js";
import { mkdirSync } from "node:fs";
mkdirSync("test-output", { recursive: true });
const server = await start();
let browser;
const failures = [];
try {
  browser = await chromium.launch({
    channel: "chrome",
    args: ["--disable-gpu"],
  });
  for (const [width, height] of [
    [680, 686],
    [320, 640],
    [768, 900],
    [1366, 820],
    [414, 896],
    [390, 844],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height },
      reducedMotion: "reduce",
    });
    page.setDefaultTimeout(18000);
    page.on("pageerror", (e) => failures.push(e.message));
    const btn = (name) => page.getByRole("button", { name, exact: true });
    async function check(step) {
      await page.waitForTimeout(350);
      const errors = await page.evaluate(() => {
        const out = [];
        if (document.documentElement.scrollWidth > innerWidth + 1)
          out.push("overflow");
        for (const e of document.querySelectorAll(
          "button,input,textarea,select,dialog[open],.reply,.order,article",
        )) {
          const r = e.getBoundingClientRect();
          if (!r.width || !r.height) continue;
          if (
            r.x < -2 ||
            r.right > innerWidth + 2 ||
            (e.scrollWidth > e.clientWidth + 3 &&
              e.matches("button,dialog,article,.reply"))
          )
            out.push(
              e.tagName +
                " " +
                e.className +
                " " +
                Math.round(r.x) +
                "-" +
                Math.round(r.right),
            );
        }
        return out;
      });
      if (errors.length) failures.push([width, step, errors]);
      if (width === 320 || width === 768 || errors.length)
        await page.screenshot({
          path: "test-output/ui-" + width + "-" + step + ".png",
        });
    }
    await page.goto(server.url);
    const input = page.getByRole("textbox", { name: "Ask Genie" });
    await input.waitFor();
    await check("home");
    await input.click();
    assert.equal(
      await input.evaluate((el) => getComputedStyle(el).outlineStyle),
      "none",
    );
    assert.ok(
      await input.evaluate((el) =>
        el.closest(".composer").matches(":focus-within"),
      ),
    );
    await page.keyboard.press("Tab");
    await page.keyboard.press("Shift+Tab");
    assert.ok(
      await input.evaluate(
        (el) =>
          document.activeElement === el &&
          getComputedStyle(el).outlineStyle === "none",
      ),
    );
    if (width === 680)
      await page.screenshot({ path: "test-output/focused.png" });
    await page.locator(".prefs").click();
    await page.locator("dialog").waitFor();
    await check("prefs");
    await page.keyboard.press("Escape");
    await input.fill(
      "order two masala dosas, one paneer butter masala and a brownie under 800",
    );
    await input.press("Enter");
    await btn("Review ₹556 meal").waitFor();
    await check("budget");
    await btn("Review ₹556 meal").click();
    await btn("Add meal").waitFor();
    await check("quote");
    await btn("Add meal").click();
    await btn("Yes, place order").waitFor();
    await check("preview");
    await page.locator(".bag").click();
    const dialog = page.locator("dialog");
    await dialog.getByText("Review order").waitFor();
    await check("cart");
    await dialog.getByLabel("Add one").first().click();
    await dialog
      .getByText(/budget/i)
      .first()
      .waitFor();
    await check("blocked");
    await dialog.getByRole("alert").click();
    await dialog.getByLabel("Add one").last().click();
    await page.locator('.bag[aria-label="Cart, 4 items"]').waitFor();
    await page.keyboard.press("Escape");
    await btn("Review updated cart").waitFor();
    assert.equal(await btn("Yes, place order").count(), 0);
    await btn("Review updated cart").click();
    await btn("Yes, place order").waitFor();
    assert.match(await page.locator(".reply").last().innerText(), /₹656 total/);
    await btn("Yes, place order").click();
    await btn("Cancel order").waitFor();
    await check("tracking");
    if (
      await page
        .locator(".tracking-title")
        .evaluate(
          (e) =>
            e.getBoundingClientRect().top <
            document.querySelector("nav").getBoundingClientRect().bottom,
        )
    )
      failures.push([width, "tracking heading clipped"]);
    await btn("Cancel order").click();
    await page.getByText("CANCELLED", { exact: true }).waitFor();
    await page.locator("nav").getByText("Orders").click();
    await page.getByText("CANCELLED", { exact: true }).waitFor();
    await check("orders");
    await page.locator("nav").getByText("Explore").click();
    await page.locator(".restaurant").first().waitFor();
    await check("explore");
    await page.locator(".restaurant").first().click();
    await page.locator(".dish-title").first().waitFor();
    await check("menu");
    await page.close();
    console.log(
      width,
      failures.filter((f) => f[0] === width),
    );
  }
  assert.deepEqual(failures, []);
} finally {
  await browser?.close();
  server.stop();
}
