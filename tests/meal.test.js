import { start } from "./harness.js";
import assert from "node:assert/strict";
import { test, after } from "node:test";
const { request, stop } = await start();
after(stop);
async function session(profile = {}) {
  const { token } = await request("eval/token", profile);
  const tool = (name, args = {}) => request("tools/" + name, args, token);
  const ask = async (text) => (await request("chat", { text }, token)).at(-1);
  return { tool, ask };
}
const lines = [
  { query: "dosa", quantity: 1 },
  { query: "idli", quantity: 1 },
];
test("failed meal batches preserve existing cart, revision and preview", async () => {
  const { tool } = await session({ budget: 600 });
  const {
    items: [a, b],
  } = await tool("plan_meal", { lines });
  const original = await tool("add_to_cart", { dish_id: a.id });
  const preview = await tool("preview_order");
  for (const last of [
    { dish_id: "D9999", quantity: 1 },
    { dish_id: b.id, quantity: 1 },
    { dish_id: a.id, quantity: 99 },
  ]) {
    await assert.rejects(
      tool("add_to_cart", { dish_id: b.id, additional_items: [last] }),
    );
    assert.deepEqual(await tool("view_cart"), original);
  }
  assert.equal(
    (await tool("place_order", { confirmation_id: preview.confirmation_id }))
      .order.total,
    original.total,
  );
});
test("late conflicting item rejects entire batch, including a previously safe line", async () => {
  const { tool } = await session();
  const {
    items: [safe, unsafe],
  } = await tool("plan_meal", {
    lines: [lines[0], { query: "paneer butter masala", quantity: 1 }],
  });
  assert.ok(unsafe.allergens.includes("dairy"));
  assert.ok(!safe.allergens.includes("dairy"));
  const guest = await session({ allergens: ["dairy"] });
  await assert.rejects(
    guest.tool("add_to_cart", {
      dish_id: safe.id,
      additional_items: [{ dish_id: unsafe.id, quantity: 1 }],
    }),
  );
  assert.equal((await guest.tool("view_cart")).items.length, 0);
});
test("meal cannot overwrite a concurrent edit or exceed combined quantity", async () => {
  const { tool, ask } = await session();
  const {
    items: [a, b],
    revision,
  } = await tool("plan_meal", { lines });
  assert.equal((await ask("show dosa and idli")).kind, "meal");
  const cart = await tool("add_to_cart", { dish_id: a.id });
  await assert.rejects(
    tool("add_to_cart", {
      expected_revision: revision,
      dish_id: a.id,
      additional_items: [{ dish_id: b.id, quantity: 1 }],
    }),
  );
  await assert.rejects(
    tool("plan_meal", { lines: [{ query: "dosa", quantity: 99 }, lines[0]] }),
  );
  assert.notEqual((await ask("add meal")).kind, "preview");
  assert.deepEqual(await tool("view_cart"), cart);
});
test("reordering a meal recreates both lines and waits for new consent", async () => {
  const { tool, ask } = await session();
  assert.equal((await ask("order dosa and idli")).kind, "preview");
  assert.equal((await ask("yes")).kind, "placed");
  assert.equal((await ask("reorder")).kind, "preview");
  assert.equal((await tool("view_cart")).items.length, 2);
  assert.equal((await tool("order_history")).orders.length, 1);
});
