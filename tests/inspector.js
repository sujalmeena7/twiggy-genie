import { start } from "./harness.js";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { writeFileSync, mkdirSync, unlinkSync } from "node:fs";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";

const server = await start();
const trace = [];
const config = "test-output/" + randomUUID() + ".json";
const cli =
  "node_modules/@modelcontextprotocol/inspector/clients/launcher/build/index.js";
async function invoke(name, args = {}) {
  const flags = name
    ? [
        "--method",
        "tools/call",
        "--tool-name",
        name,
        ...Object.entries(args).flatMap(([key, v]) => [
          "--tool-arg",
          key + "=" + (typeof v === "object" ? JSON.stringify(v) : v),
        ]),
      ]
    : ["--method", "tools/list"];
  const { stdout } = await promisify(execFile)(
    process.execPath,
    [cli, "--cli", "--config", config, "--server", "twiggy", ...flags],
    { timeout: 20000, windowsHide: true },
  ).catch((e) => {
    throw Error(
      "Inspector failed for " + (name || "discovery") + " (" + e.code + ")",
    );
  });
  let r;
  try {
    r = JSON.parse(stdout);
  } catch {
    throw Error("Expected Inspector JSON");
  }
  assert.ok(!r.isError);
  trace.push(name || "tools/list");
  return r.structuredContent || r;
}
try {
  mkdirSync("test-output", { recursive: true });
  const { token } = await server.request("eval/token", {
    diet: "veg",
    allergens: ["peanut"],
    budget: 500,
  });
  writeFileSync(
    config,
    JSON.stringify({
      mcpServers: {
        twiggy: {
          type: "http",
          url: server.url + "/mcp",
          headers: { Authorization: "Bearer " + token },
        },
      },
    }),
    { mode: 0o600 },
  );
  const { tools } = await invoke();
  const meal = await invoke("plan_meal", {
    lines: [
      { query: "dosa", quantity: 1 },
      { query: "rasmalai", quantity: 1 },
    ],
  });
  assert.equal(meal.items.length, 2);
  assert.equal((await invoke("view_cart")).total, 0);
  const picks = await invoke("suggest_now");
  assert.ok(
    picks.choices.length &&
      picks.choices.every(
        (d) => d.veg_type === "veg" && !d.allergens.includes("peanut"),
      ),
  );
  assert.ok(
    tools.length >= 8 && tools.every((t) => t.inputSchema && t.outputSchema),
  );
  const { restaurants } = await invoke("search_restaurants", {
    cuisine: "South Indian",
  });
  assert.ok(restaurants.some((r) => r.id === "R001"));
  const { dishes } = await invoke("get_menu", { restaurant_id: "R001" });
  assert.ok(dishes.some((d) => d.id === "D0001"));
  await invoke("add_to_cart", { dish_id: "D0001" });
  const cart = await invoke("view_cart");
  assert.equal(cart.items.length, 1);
  const swaps = await invoke("compare_swaps", {
    dish_id: "D0001",
    goal: "cheaper",
  });
  assert.ok(
    swaps.choices.length &&
      swaps.choices.every((d) => d.saved > 0 && d.new_total < cart.total),
  );
  const preview = await invoke("preview_order");
  assert.ok(preview.confirmation_id && preview.total === cart.total);
  // Simulated yes in an isolated in-memory checkout.
  const { order } = await invoke("place_order", {
    confirmation_id: preview.confirmation_id,
  });
  const id = { order_id: order.order_id };
  assert.equal((await invoke("track_order", id)).order_id, id.order_id);
  assert.equal((await invoke("cancel_order", id)).status, "CANCELLED");
  assert.equal((await invoke("order_history")).orders[0].status, "CANCELLED");
  const report = {
    client: "MCP Inspector CLI",
    transport: "Streamable HTTP",
    typedTools: tools.length,
    passed: trace,
    finalState: "CANCELLED",
  };
  console.log(JSON.stringify(report, null, 2));
  if (process.argv.includes("--record"))
    writeFileSync(
      "inspector-trace.json",
      JSON.stringify(report, null, 2) + "\n",
    );
} finally {
  server.stop();
  try {
    unlinkSync(config);
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
}
