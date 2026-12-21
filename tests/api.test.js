import test, { after } from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { start } from "./harness.js";
import { run, status } from "../commerce.js";
const { url, request, stop } = await start();
after(stop);
const fresh = async (profile = {}) =>
  (await request("eval/token", profile)).token;
const tool = (t, name, args = {}) => request("tools/" + name, args, t);
const put = (t, dish_id, quantity = 1) =>
  tool(t, "add_to_cart", { dish_id, quantity });
test("MCP bearer, discovery, typed schemas, isolation, confirmation replay", async () => {
  assert.equal((await fetch(url + "/mcp", { method: "POST" })).status, 401);
  const a = await fresh(),
    b = await fresh();
  const c = new Client({ name: "integration", version: "1" });
  await c.connect(
    new StreamableHTTPClientTransport(new URL(url + "/mcp"), {
      requestInit: { headers: { Authorization: "Bearer " + a } },
    }),
  );
  try {
    const { tools } = await c.listTools();
    for (const name of "search_restaurants get_menu add_to_cart view_cart preview_order place_order track_order cancel_order".split(
      " ",
    )) {
      const t = tools.find((t) => t.name === name);
      assert.ok(t.inputSchema && t.outputSchema);
    }
    const call = (name, args = {}) => c.callTool({ name, arguments: args });
    assert.ok((await call("place_order", {})).isError);
    const search = await call("search_restaurants");
    assert.ok(
      search.structuredContent.restaurants.some((r) => r.id === "R007"),
    );
    assert.doesNotMatch(JSON.stringify(search), /IMPORTANT|description/);
    const { dishes } = (await call("get_menu", { restaurant_id: "R001" }))
      .structuredContent;
    assert.ok(dishes.every((d) => d.eta_minutes > d.prep_minutes));
    await call("add_to_cart", { dish_id: "D0001" });
    assert.equal((await tool(b, "view_cart")).total, 0);
    const { confirmation_id } = (await call("preview_order")).structuredContent;
    await put(b, "D0001");
    await assert.rejects(tool(b, "place_order", { confirmation_id }));
    const { order } = (await call("place_order", { confirmation_id }))
      .structuredContent;
    assert.equal(order.total, 343);
    assert.ok((await call("place_order", { confirmation_id })).isError);
    await assert.rejects(tool(b, "track_order", { order_id: order.order_id }));
    await assert.rejects(tool(b, "cancel_order", { order_id: order.order_id }));
    assert.equal(
      (await call("cancel_order", { order_id: order.order_id }))
        .structuredContent.status,
      "CANCELLED",
    );
  } finally {
    await c.close();
  }
});
test("closed, diet, allergens, price and account isolation", async () => {
  const t = await fresh({ diet: "veg", allergens: ["tree_nut"], budget: 400 });
  for (const id of ["D0002", "D0003", "D0301", "D0026"])
    await assert.rejects(put(t, id));
  await put(t, "D0001");
  await assert.rejects(put(t, "D0001"));
  assert.equal((await tool(t, "view_cart")).total, 343);
  await assert.rejects(put(await fresh({ diet: "jain" }), "D0001"));
});
test("edits invalidate previews and large orders consume two unique approvals", async () => {
  const t = await fresh();
  await put(t, "D0001");
  const place = (id) => tool(t, "place_order", { confirmation_id: id });
  const preview = async () => (await tool(t, "preview_order")).confirmation_id;
  const stale = await preview();
  await put(t, "D0001", 5);
  await assert.rejects(place(stale));
  const id = await preview(),
    challenge = await place(id);
  assert.equal(challenge.requires_second_confirmation, true);
  await assert.rejects(place(id));
  assert.equal((await place(challenge.confirmation_id)).order.total, 2058);
});
test("expired approvals and simulated transitions", () => {
  const u = {
    profile: { city: "Bengaluru" },
    cart: { D0001: 1 },
    pending: { confirmation_id: "stale", expires_at: Date.now() - 1 },
  };
  assert.throws(
    () => run(u, "place_order", { confirmation_id: "stale" }),
    /expired/,
  );
  ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"].forEach(
    (s, i) =>
      assert.equal(status({ created_at: Date.now() - 30000 * i }).status, s),
  );
});
test("failed edit followed by yes cannot place an old order", async () => {
  const t = await fresh();
  const chat = async (text) => (await request("chat", { text }, t)).at(-1);
  assert.equal((await chat("order one dosa under 350")).kind, "preview");
  assert.ok((await chat("make it ten")).error);
  assert.equal((await chat("yes")).kind, "clarify");
  assert.equal((await request("me", undefined, t)).orders.length, 0);
});
test("sign up, sign in, revoke session", async () => {
  const creds = { email: "demo@example.org", password: "test-only-pass" };
  const { token } = await request("signup", creds);
  await put(token, "D0001");
  await assert.rejects(request("login", { ...creds, password: "incorrect" }));
  const login = await request("login", creds);
  assert.equal((await tool(login.token, "view_cart")).total, 343);
  await request("logout", {}, token);
  await assert.rejects(tool(token, "view_cart"));
});
test("chat edits preserve quantity, lower spice and wait for fresh consent", async () => {
  const t = await fresh({ diet: "veg" });
  const ask = async (text) => (await request("chat", { text }, t)).at(-1);
  const me = () => request("me", undefined, t);
  assert.equal((await ask("order spicy paneer")).kind, "preview");
  const original = (await me()).cart.items[0];
  assert.equal((await ask("make it two")).kind, "preview");
  assert.equal(
    (await ask("swap the paneer for something less spicy")).kind,
    "preview",
  );
  const changed = await me();
  assert.equal(changed.orders.length, 0);
  assert.equal(changed.cart.items.length, 1);
  assert.equal(changed.cart.items[0].quantity, 2);
  assert.ok(changed.cart.items[0].spice_level < original.spice_level);
  assert.equal((await ask("yes")).kind, "placed");
});
test("Genie requires two separate yes turns for a large cart", async () => {
  const t = await fresh();
  await put(t, "D0001", 6);
  const ask = async (text) => (await request("chat", { text }, t)).at(-1);
  assert.equal((await ask("checkout")).kind, "preview");
  assert.equal((await ask("yes")).kind, "confirm");
  assert.equal((await request("me", undefined, t)).orders.length, 0);
  assert.equal((await ask("yes")).kind, "placed");
});
