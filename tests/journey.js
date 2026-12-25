import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { start } from "./harness.js";

const server = await start();
let browser;
try {
  mkdirSync("test-output", { recursive: true });
  browser = await chromium.launch({
    channel: "chrome",
    args: ["--disable-gpu"],
  });
  const page = await browser.newPage({
    viewport: { width: 360, height: 800 },
    hasTouch: true,
    isMobile: true,
    reducedMotion: "reduce",
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(25000);
  await page.addInitScript(() => {
    window.SpeechRecognition = class {
      start() {
        window.recorder = this;
      }
      abort() {
        this.onend();
      }
    };
  });
  await page.goto(server.url);
  const box = page.getByRole("textbox", { name: "Ask Genie" });
  await box.fill("order");
  const mic = page.getByRole("button", { name: "Voice input" });
  await mic.click();
  await page.evaluate(() => window.recorder.onerror({ error: "not-allowed" }));
  await page.getByText(/Microphone blocked/).waitFor();
  assert.equal(await box.inputValue(), "order");
  await mic.click();
  await page.getByRole("button", { name: "Stop listening" }).click();
  await page.evaluate(() =>
    window.recorder.onresult({ results: [[{ transcript: "ignore this" }]] }),
  );
  assert.equal(await box.inputValue(), "order");
  await mic.click();
  await page.evaluate(() =>
    window.recorder.onresult({ results: [[{ transcript: "a dosa" }]] }),
  );
  await page.waitForFunction(() => document.querySelector("textarea")?.value === "order a dosa");
  assert.equal(await box.inputValue(), "order a dosa");
  assert.equal(await page.locator(".reply").count(), 0);
  assert.ok(await box.evaluate((el) => el === document.activeElement));
  await page.keyboard.press("Enter");
  const yes = page.getByRole("button", { name: "Yes, place order" });
  await yes.waitFor();
  async function tabTo(target) {
    for (let i = 0; i < 45; i++) {
      if (await target.evaluate((el) => el === document.activeElement)) return;
      await page.keyboard.press("Tab");
    }
    throw Error("Control unreachable by Tab");
  }
  const bag = page.locator(".bag");
  await tabTo(bag);
  await page.keyboard.press("Enter");
  await page.getByRole("dialog", { name: "Cart" }).waitFor();
  await page.keyboard.press("Escape");
  await page.locator("dialog").waitFor({ state: "hidden" });
  assert.ok(await bag.evaluate((el) => el === document.activeElement));
  await tabTo(yes);
  await page.keyboard.press("Enter");
  const tracker = page.locator(".journey [aria-current=step]");
  for (const [index, label] of [
    "Placed",
    "Accepted",
    "Cooking",
    "On the way",
    "Delivered",
  ].entries()) {
    await tracker.filter({ hasText: label }).waitFor({ timeout: 42000 });
    assert.equal(await tracker.innerText(), label);
    assert.equal(
      await page.getByText("Cancel order", { exact: true }).count(),
      index < 2 ? 1 : 0,
    );
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    console.log("Tracked", label);
    if (index === 0) {
      await page.getByText("Live · Simulation").waitFor();
      await page.context().setOffline(true);
      await page.getByText("Reconnecting…").waitFor();
      await page.context().setOffline(false);
      await page.getByText("Live · Simulation").waitFor();
      console.log("Live stream reconnected");
    }
    if (index === 2)
      await page
        .locator(".order")
        .screenshot({ path: "test-output/tracking.png" });
  }
  await page.route(
    "**/api/chat",
    (route) =>
      route.fulfill({
        contentType: "application/x-ndjson",
        body: '{"delta":"partial"}\n',
      }),
    { times: 1 },
  );
  await box.fill("check my order");
  await box.press("Enter");
  await page.getByText(/Connection interrupted/).waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "Mobile keyboard checkout, simulated voice and live delivery passed",
  );
} finally {
  await browser?.close();
  server.stop();
}
