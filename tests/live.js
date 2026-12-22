import assert from "node:assert/strict";
import { start } from "./harness.js";
if (!process.env.AWS_BEARER_TOKEN_BEDROCK)
  throw Error("Missing local Bedrock key");
const s = await start({ live: true });
try {
  const { token } = await s.request("eval/token", { diet: "veg", budget: 500 });
  async function ask(text) {
    const events = await s.request("chat", { text }, token);
    const planner = events.find((e) => e.planner)?.planner;
    const reply = events.at(-1);
    console.log({
      planner,
      kind: reply.kind,
      tools: events.filter((e) => e.tool).length,
    });
    assert.equal(planner?.source, "bedrock", "No valid Bedrock tool call");
    assert.equal(reply.kind, "options");
    assert.ok(reply.options.length);
    return reply.options;
  }
  const hot = await ask("Mujhe kuch teekha dikhao 300 ke andar, bina peanuts");
  assert.ok(
    hot.every(
      (d) =>
        d.price <= 300 &&
        d.spice_level >= 4 &&
        d.veg_type === "veg" &&
        !d.allergens.includes("peanut"),
    ),
  );
  const picks = await ask("Show me a crispy South Indian dosa under 400");
  assert.ok(picks.every((d) => d.name.includes("Dosa") && d.price < 400));
  const select = await s.request("chat", { text: "pehla wala" }, token);
  assert.equal(select.at(-1).kind, "preview");
  assert.equal((await s.request("me", undefined, token)).orders.length, 0);
  console.log("Bedrock → MCP → preview passed");
} finally {
  s.stop();
}
