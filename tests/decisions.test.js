import test, { after } from "node:test";
import assert from "node:assert/strict";
import { start } from "./harness.js";
import { mealPeriod } from "../mealtime.js";
import { run } from "../commerce.js";

const { request, stop, url } = await start();
after(stop);
test("An older tab cannot select a newer swap or consume its checkout", async () => {
  const headers = { "X-Twiggy": "web", "content-type": "application/json" };
  const post = (path, body) =>
    fetch(url + "/api/" + path, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    });
  const guest = await post("guest", {});
  headers.cookie = guest.headers.get("set-cookie").split(";")[0];
  const chat = async (text, turn) => {
    const response = await post("chat", { text, turn });
    return JSON.parse((await response.text()).trim().split("\n").at(-1));
  };
  assert.ok((await post("tools/add_to_cart", { dish_id: "D0001" })).ok);
  const first = await chat("Can you make it cheaper?");
  const latest = await chat("Can you make it cheaper?");
  assert.ok(latest.turn && first.turn !== latest.turn);
  const choice = "mujhe pehla wala kar do";
  assert.match((await chat(choice, first.turn)).error, /another tab/);
  const preview = await chat(choice, latest.turn);
  assert.equal(preview.kind, "preview");
  assert.match((await chat("yes", first.turn)).error, /another tab/);
  assert.ok((await chat("yes", preview.turn)).order.order_id);
});
async function guest(profile = {}) {
  const { token } = await request("eval/token", profile);
  return {
    tool: (name, args = {}) => request("tools/" + name, args, token),
    chat: async (text) => (await request("chat", { text }, token)).at(-1),
    me: () => request("me", undefined, token),
  };
}
test("Swaps preserve quantities and show the exact cart outcome before approval", async () => {
  const { tool, chat, me } = await guest({
    diet: "veg",
    allergens: ["peanut"],
    budget: 750,
  });
  const before = await tool("add_to_cart", { dish_id: "D0001", quantity: 2 });
  const r = await chat("Can you make it cheaper?");
  assert.equal(r.kind, "comparison");
  assert.deepEqual((await me()).cart, before);
  const choices = r.comparison.choices;
  assert.ok(choices.length);
  for (const c of choices) {
    assert.equal(c.saved, before.total - 2 * c.price);
    assert.ok(
      c.saved > 0 &&
        c.new_total < before.total &&
        c.veg_type === "veg" &&
        !c.allergens.includes("peanut"),
    );
  }
  const result = await chat("first");
  assert.equal(result.kind, "preview");
  assert.equal(result.checks.budget, 750);
  const state = await me();
  assert.equal(state.orders.length, 0);
  assert.equal(state.cart.items.length, 1);
  assert.equal(state.cart.items[0].quantity, 2);
  assert.equal(state.cart.total, choices[0].new_total);
  assert.equal(state.cart.eta_minutes, choices[0].new_eta);
});
test("No speed claim when an unchanged item determines ETA", async () => {
  const { tool } = await guest();
  await tool("add_to_cart", { dish_id: "D0001" });
  await tool("add_to_cart", { dish_id: "D0005" });
  const result = await tool("compare_swaps", {
    dish_id: "D0001",
    goal: "faster",
  });
  assert.deepEqual(result.choices, []);
});
test("An intervening edit invalidates a swap", async () => {
  const { tool, chat, me } = await guest();
  await tool("add_to_cart", { dish_id: "D0001" });
  assert.equal((await chat("Compare swaps for item 1")).kind, "comparison");
  const latest = await tool("add_to_cart", { dish_id: "D0005" });
  assert.equal((await chat("Use swap 1")).kind, "clarify");
  assert.deepEqual((await me()).cart, latest);
});
test("IST recommendations respect remaining budget and exclude allergens", async () => {
  assert.equal(mealPeriod(new Date("2026-12-23T02:30Z")).label, "Breakfast");
  assert.equal(mealPeriod(new Date("2026-12-23T14:30Z")).label, "Dinner");
  const { chat, tool, me } = await guest({
    diet: "veg",
    budget: 550,
    allergens: ["tree_nut"],
  });
  const cart = await tool("add_to_cart", { dish_id: "D0001" });
  const r = await chat("What should I eat right now?");
  assert.equal(r.kind, "options");
  assert.ok(
    r.options.length &&
      r.options.every(
        (d) =>
          d.price + cart.total <= 550 &&
          d.veg_type === "veg" &&
          !d.allergens.includes("tree_nut"),
      ),
  );
  assert.deepEqual((await me()).cart, cart);
});
test("All cities and dietary profiles yield only compliant picks and swaps", () => {
  let reviewed = 0;
  for (const city of [
    "Bengaluru",
    "Mumbai",
    "Chennai",
    "Pune",
    "Hyderabad",
    "Delhi",
  ])
    for (const diet of ["veg", "eggetarian", "nonveg", "jain"]) {
      const u = {
        orders: [],
        memory: {},
        profile: {
          city,
          diet,
          budget: 500,
          allergens: ["peanut", "shellfish"],
        },
        cart: {},
      };
      const { choices } = run(u, "suggest_now", {});
      assert.ok(choices.length);
      for (const d of choices) {
        u.cart = { [d.id]: 1 };
        const swaps = run(u, "compare_swaps", { dish_id: d.id, goal: "any" });
        for (const item of [d, ...swaps.choices]) {
          assert.ok(
            item.price <= 500 &&
              !item.allergens.some((a) => u.profile.allergens.includes(a)),
          );
          if (diet === "jain") assert.ok(item.jain_friendly);
          if (diet === "jain" || diet === "veg")
            assert.equal(item.veg_type, "veg");
          if (diet === "eggetarian") assert.notEqual(item.veg_type, "nonveg");
          reviewed++;
        }
      }
    }
  assert.ok(reviewed >= 72);
});
test("A restaurant name cannot override an unavailable dish", async () => {
  const { chat, me } = await guest();
  assert.equal(
    (await chat("order paneer from Chaat Hub 1")).kind,
    "alternative",
  );
  assert.equal((await me()).cart.items.length, 0);
});
test("Questions about cancellation do not cancel orders", async () => {
  const { chat, me } = await guest();
  await chat("order a dosa");
  await chat("yes");
  await chat("cancel order fee kya hai?");
  assert.equal((await me()).orders[0].status, "PLACED");
});
