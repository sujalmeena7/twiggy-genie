import { chromium } from "playwright";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const base = new URL(process.argv[2]);
assert.ok(base.protocol === "https:" && !base.username && !base.password);
const url = base.origin;
const status = await fetch(url + "/healthz", {
  redirect: "error",
  signal: AbortSignal.timeout(20000),
});
assert.equal(status.status, 200);
assert.equal((await status.json()).status, "ok");
const auth = await fetch(url + "/api/eval/token", {
  method: "POST",
  redirect: "error",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    diet: "veg",
    allergens: ["peanut"],
    budget: 900,
    city: "Bengaluru",
  }),
});
assert.equal(auth.status, 200);
const { token } = await auth.json();
assert.ok(token);
const client = new Client({ name: "twiggy-remote-smoke", version: "1" });
let browser;
try {
  await client.connect(
    new StreamableHTTPClientTransport(new URL("/mcp", base), {
      requestInit: {
        headers: { Authorization: "Bearer " + token },
        redirect: "error",
      },
    }),
  );
  const { tools } = await client.listTools();
  assert.ok(tools.some((t) => t.name === "plan_meal"));
  const call = async (name, args = {}) => {
    const result = await client.callTool({ name, arguments: args });
    assert.ok(!result.isError, name);
    return result.structuredContent;
  };
  const { choices } = await call("suggest_now");
  assert.ok(
    choices.length &&
      choices.every(
        (d) =>
          d.veg_type === "veg" &&
          !d.allergens.includes("peanut") &&
          d.price <= 900,
      ),
  );
  const quote = await call("plan_meal", {
    lines: [
      { query: "dosa", quantity: 1 },
      { query: "idli", quantity: 1 },
    ],
  });
  assert.ok(quote.affordable);
  const cart = await call("add_to_cart", {
    dish_id: quote.items[0].id,
    additional_items: [{ dish_id: quote.items[1].id, quantity: 1 }],
    expected_revision: quote.revision,
  });
  assert.equal(cart.items.length, 2);
  assert.equal(cart.total, quote.total);
  const preview = await call("preview_order");
  assert.equal(cart.total, preview.total);
  assert.equal((await call("order_history")).orders.length, 0);
  const placed = await call("place_order", {
    confirmation_id: preview.confirmation_id,
  });
  assert.equal(placed.order.total, cart.total);
  const order_id = placed.order.order_id;
  assert.equal((await call("track_order", { order_id })).order_id, order_id);
  assert.equal((await call("cancel_order", { order_id })).status, "CANCELLED");
  console.log(
    "HTTPS health and remote MCP checkout passed",
    tools.length,
    "tools",
  );
  browser = await chromium.launch({
    channel: "chrome",
    args: ["--disable-gpu"],
  });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(20000);
  await page.goto(url);
  const input = page.getByRole("textbox", { name: "Ask Genie" });
  await input.fill(
    "order two masala dosas, one paneer butter masala and a brownie under 800",
  );
  await input.press("Enter");
  await page.getByRole("button", { name: "Review ₹556 meal" }).click();
  await page.getByRole("button", { name: "Add meal", exact: true }).click();
  await page.getByText("Yes, place order").click();
  await page.getByText("Cancel order").click();
  await page.getByText("CANCELLED", { exact: true }).waitFor();
  const cookie = (await page.context().cookies()).find(
    (c) => c.name === "twiggy",
  );
  assert.ok(cookie?.secure && cookie.httpOnly);
  console.log(
    "Fresh Chrome guest, secure cookie and simulated cancellation passed",
  );
} finally {
  await browser?.close();
  await client.close();
  await fetch(url + "/api/logout", {
    method: "POST",
    headers: { Authorization: "Bearer " + token },
    redirect: "error",
  });
}
