import { chromium } from "playwright";
import { start } from "./harness.js";
import { mkdirSync } from "node:fs";
mkdirSync("test-output", { recursive: true });
const server = await start();
let browser;
try {
  browser = await chromium.launch({ channel: "chrome" });
  const page = await browser.newPage({
    viewport: { width: 1360, height: 860 },
  });
  page.setDefaultTimeout(6000);
  page.on("pageerror", (e) => console.log(e.message));
  await page.goto(server.url);
  await page.locator(".tiles").waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: "test-output/home.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: "test-output/phone.png", fullPage: true });
  await page.locator(".tiles button").first().click();
  await page.locator(".pick").first().waitFor();
  await page.locator(".reasons").waitFor();
  await page.screenshot({ path: "test-output/picks.png" });
  await page.locator("article button").first().click();
  await page.locator(".bag sup").waitFor();
  await page.locator(".bag").click();
  await page.locator("dialog").getByText("Review order").click();
  await page.getByText("Yes, place order").click();
  await page.locator(".order").waitFor();
  await page.getByText("Cancel order").click();
  await page.getByText("CANCELLED", { exact: true }).waitFor();
  console.log("Browser checkout and cancellation passed");
} finally {
  await browser?.close();
  server.stop();
}
