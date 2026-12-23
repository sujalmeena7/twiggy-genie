import test, { after } from "node:test";
import assert from "node:assert/strict";
import { start } from "./harness.js";
const { request, stop, url } = await start();
after(stop);
test(
  "A paused planner blocks competing writes for its user only",
  { timeout: 10000 },
  async () => {
    const app = await start({ pausePlanner: true });
    try {
      const a = (await app.request("eval/token", {})).token;
      const b = (await app.request("eval/token", {})).token;
      const chat = app.request("chat", { text: "order a dosa" }, a);
      await app.paused;
      const add = (t) =>
        app.request("tools/add_to_cart", { dish_id: "D0001" }, t);
      await assert.rejects(add(a), /Chat in progress/);
      await assert.rejects(
        app.request("reset", {}, a),
        /Wait for the current chat/,
      );
      assert.equal((await add(b)).total, 343);
      app.resume();
      assert.equal((await chat).at(-1).kind, "preview");
      assert.equal(
        (await app.request("me", undefined, a)).cart.items.length,
        1,
      );
    } finally {
      app.stop();
    }
  },
);
const fresh = async (p = {}) => (await request("eval/token", p)).token;
const tools =
  (t) =>
  (name, args = {}) =>
    request("tools/" + name, args, t);
const call = (path, headers, method = "GET", body) =>
  fetch(url + path, {
    method,
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });

test("Parallel independent carts and simultaneous additive writes stay isolated", async () => {
  const [a, b] = (await Promise.all([fresh(), fresh()])).map(tools);
  await Promise.all(
    Array.from({ length: 12 }, (_, i) =>
      i % 2
        ? a("add_to_cart", { dish_id: "D0001" })
        : b("add_to_cart", { dish_id: "D0005" }),
    ),
  );
  for (const [tool, id] of [
    [a, "D0001"],
    [b, "D0005"],
  ]) {
    const { items } = await tool("view_cart");
    assert.deepEqual(
      items.map((d) => [d.id, d.quantity]),
      [[id, 6]],
    );
  }
});
test("Two clients setting the same revision have one winner and cannot replay approval", async () => {
  const tool = tools(await fresh());
  const cart = await tool("add_to_cart", { dish_id: "D0001" });
  const { confirmation_id } = await tool("preview_order");
  const edits = await Promise.allSettled(
    [2, 3].map((quantity) =>
      tool("add_to_cart", {
        dish_id: "D0001",
        quantity,
        mode: "set",
        expected_revision: cart.revision,
      }),
    ),
  );
  assert.equal(edits.filter((e) => e.status === "fulfilled").length, 1);
  await assert.rejects(tool("place_order", { confirmation_id }));
  const preview = await tool("preview_order");
  const attempts = await Promise.allSettled(
    [1, 2].map(() =>
      tool("place_order", { confirmation_id: preview.confirmation_id }),
    ),
  );
  assert.equal(attempts.filter((e) => e.status === "fulfilled").length, 1);
  assert.equal((await tool("order_history")).orders.length, 1);
});
test("A second session of the same user cannot approve the first session's cart", async () => {
  const creds = { email: "parallel@example.org", password: "local-example" };
  const a = tools((await request("signup", creds)).token);
  const b = tools((await request("login", creds)).token);
  await a("add_to_cart", { dish_id: "D0001" });
  const { confirmation_id } = await a("preview_order");
  await assert.rejects(b("place_order", { confirmation_id }));
  assert.equal((await a("place_order", { confirmation_id })).order.total, 343);
});
test(
  "Cookie auth is browser-only and logout terminates existing streams",
  { timeout: 8000 },
  async () => {
    const web = { "X-Twiggy": "web" };
    const res = await call("/api/guest", web, "POST", {});
    assert.deepEqual(await res.json(), { authenticated: true });
    const cookie = res.headers.get("set-cookie").split(";")[0];
    const headers = { cookie, ...web };
    assert.equal((await call("/api/me", { cookie })).status, 401);
    assert.equal((await call("/mcp", headers, "POST", {})).status, 401);
    assert.equal(
      (await call("/api/me", { ...headers, "X-Account": "other" })).status,
      409,
    );
    const events = await call("/api/events", headers);
    const reader = events.body.getReader();
    assert.equal((await reader.read()).done, false);
    assert.equal((await call("/api/logout", headers, "POST", {})).status, 200);
    assert.equal((await call("/api/me", headers)).status, 401);
    assert.equal((await reader.read()).done, true);
  },
);
test("Legacy browser session rotates and keeps the guest cart", async () => {
  const token = await fresh();
  await tools(token)("add_to_cart", { dish_id: "D0001" });
  const web = { "X-Twiggy": "web" };
  const res = await call(
    "/api/migrate",
    { ...web, Authorization: "Bearer " + token },
    "POST",
    {},
  );
  const cookie = res.headers.get("set-cookie").split(";")[0];
  await assert.rejects(tools(token)("view_cart"));
  const me = await (await call("/api/me", { ...web, cookie })).json();
  assert.equal(me.cart.total, 343);
});
test("Allergy aliases and mixed unsupported allergies block both search and direct additions", async () => {
  const t = await fresh({ allergens: ["cashews"] });
  const menu = await tools(t)("get_menu", { restaurant_id: "R001" });
  assert.ok(
    menu.dishes.length &&
      menu.dishes.every((d) => !d.allergens.includes("tree_nut")),
  );
  await assert.rejects(tools(t)("add_to_cart", { dish_id: "D0003" }));
  const r = await request(
    "chat",
    { text: "I am allergic to peanuts and sesame, order a dosa" },
    t,
  );
  assert.equal(r.at(-1).kind, "clarify");
  assert.deepEqual((await tools(t)("search_restaurants")).restaurants, []);
  await assert.rejects(tools(t)("add_to_cart", { dish_id: "D0001" }));
});
