import test, { after } from "node:test";
import assert from "node:assert/strict";
import { start } from "./harness.js";
import { constraints, normalize } from "../language.js";
const { request, stop, url } = await start();
after(stop);
async function guest(profile = {}) {
  const { token } = await request("eval/token", profile);
  return {
    me: () => request("me", undefined, token),
    chat: async (text) => {
      const r = (await request("chat", { text }, token)).at(-1);
      assert.ok(!r.error, r.error);
      return r;
    },
    tool: (name, args = {}) => request("tools/" + name, args, token),
  };
}
for (const [text, profile, limit] of [
  ["order paneer I am lactose intolerant", {}, "dairy"],
  ["order paneer I can’t have dairy", {}, "dairy"],
  ["order chicken, I'm eggetarian", {}, "eggetarian"],
  ["order a dosa, spend at most 200", {}, 200],
  ["order 2 dosas, 500 max", {}, 500],
  ["order a dosa for 200 or less", {}, 200],
  ["order a dosa, don't spend more than 200", {}, 200],
  ["order a dosa, my limit is 200", {}, 200],
  ["order paneer", { allergens: ["dairy"] }, "dairy"],
  ["order chicken", { diet: "eggetarian" }, "eggetarian"],
  ["order a dosa", { budget: 200 }, 200],
])
  test("Reject incompatible request: " + text, async () => {
    const { chat, me } = await guest(profile);
    const r = await chat(text);
    assert.equal(r.kind, "alternative");
    assert.ok(
      r.options.every((d) =>
        limit === "dairy"
          ? !d.allergens.includes("dairy")
          : limit === "eggetarian"
            ? d.veg_type !== "nonveg"
            : d.price * r.servings <= limit,
      ),
    );
    assert.equal((await chat("yes")).kind, "clarify");
    const state = await me();
    assert.equal(state.cart.total, 0);
    assert.equal(state.orders.length, 0);
  });
test("A new intolerance blocks even a direct preview of an earlier selection", async () => {
  const { chat, me, tool } = await guest();
  await chat("order paneer");
  await chat("I can't have dairy");
  assert.equal((await chat("checkout")).kind, "refuse");
  await assert.rejects(tool("preview_order"), /preferences/);
  await chat("yes");
  assert.equal((await me()).orders.length, 0);
});
test("Rating and quantity are independent", async () => {
  const { chat, me } = await guest();
  assert.equal(
    (await chat("order a dosa rated 4.5 or higher")).kind,
    "preview",
  );
  const [d] = (await me()).cart.items;
  assert.ok(d.rating >= 4.5);
  assert.equal(d.quantity, 1);
});
test("Partial removal and nonexistent swap sources preserve remaining dishes", async () => {
  const { chat, me } = await guest();
  await chat("order two dosas");
  await chat("remove one dosa");
  const cart = (await me()).cart;
  assert.equal(cart.items[0].quantity, 1);
  assert.equal((await chat("swap the paneer for idli")).kind, "clarify");
  assert.deepEqual((await me()).cart, cart);
});
test("Order history is read-only and distinct from reorder", async () => {
  const { chat, me } = await guest();
  await chat("order dosa");
  const placed = await chat("yes");
  for (const q of ["show my last order", "what was my last order?"]) {
    assert.equal((await chat(q)).order.order_id, placed.order.order_id);
    assert.equal((await me()).cart.total, 0);
  }
  assert.equal((await chat("reorder")).kind, "preview");
});
test("Unsupported lists and compound requests never select an unrelated dish", async () => {
  const { chat, me } = await guest();
  await chat("show dosa");
  await chat("show me sushi");
  assert.equal((await chat("first")).kind, "clarify");
  assert.equal((await chat("order a dosa and sushi")).kind, "clarify");
  assert.equal((await me()).cart.total, 0);
  assert.equal((await chat("order a dosa and paneer")).kind, "preview");
  assert.equal((await me()).cart.items.length, 2);
});
test("Show more pages do not repeat IDs and retain requested servings", async () => {
  const { chat, me } = await guest();
  const first = await chat("show 2 dosas");
  const more = await chat("show more options");
  assert.ok(more.options.length);
  assert.ok(
    more.options.every((d) => !first.options.some((x) => x.id === d.id)),
  );
  await chat("first");
  const [item] = (await me()).cart.items;
  assert.equal(item.id, more.options[0].id);
  assert.equal(item.quantity, 2);
});
test("Cheapest and fastest consider all open venues, Explore honors chat budget", async () => {
  const { chat, tool } = await guest();
  const { restaurants } = await tool("search_restaurants");
  assert.equal(
    (await chat("show cheapest food")).options[0].price,
    Math.min(...restaurants.map((r) => r.min_price)),
  );
  assert.equal(
    (await chat("show fastest food")).options[0].eta_minutes,
    Math.min(...restaurants.map((r) => r.eta_minutes)),
  );
  await chat("budget ab 200");
  const filtered = await tool("search_restaurants");
  assert.ok(
    filtered.restaurants.length &&
      filtered.restaurants.every((r) => r.min_price <= 200),
  );
});
test("The tighter explicit cap wins in the same message", () => {
  assert.equal(constraints(normalize("under 300, budget 500")).budget, 299);
});
test("A stale browser profile cannot overwrite newer restrictions", async () => {
  const headers = { "X-Twiggy": "web", "Content-Type": "application/json" };
  const res = await fetch(url + "/api/guest", {
    headers,
    method: "POST",
    body: "{}",
  });
  headers.cookie = res.headers.get("set-cookie").split(";")[0];
  const save = (body) =>
    fetch(url + "/api/profile", {
      method: "PUT",
      headers,
      body: JSON.stringify(body),
    });
  assert.ok((await save({ profile_revision: 0, allergens: ["dairy"] })).ok);
  assert.equal(
    (await save({ profile_revision: 0, address: "Old tab" })).status,
    409,
  );
  const state = await (await fetch(url + "/api/me", { headers })).json();
  assert.deepEqual(state.profile.allergens, ["dairy"]);
  assert.equal(state.profile_revision, 1);
});
