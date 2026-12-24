import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { mkdtempSync, readdirSync, unlinkSync, rmdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const container = process.argv.includes("--docker");
const docker = (...args) =>
  execFileSync("docker", args, {
    encoding: "utf8",
    windowsHide: true,
    timeout: 60000,
  }).trim();
const id = "twiggy-test-" + randomUUID();
const dir = container ? null : mkdtempSync(join(tmpdir(), "twiggy-"));
let child, volume, containerId, origin;
async function launch() {
  if (container) {
    const archive =
      process.env.TWIGGY_ARCHIVE ||
      readdirSync(".").find((p) => p.endsWith("twiggy_genie_v1.zip"));
    assert.ok(archive, "Supply TWIGGY_ARCHIVE");
    volume ??= docker("volume", "create", id);
    containerId = docker(
      "run",
      "--detach",
      "--publish",
      "127.0.0.1::3000",
      "--mount",
      "type=volume,source=" + volume + ",target=/storage",
      "--mount",
      "type=bind,source=" + resolve(archive) + ",target=/seed.zip,readonly",
      "--env",
      "TWIGGY_ARCHIVE=/seed.zip",
      "--env",
      "BEDROCK_DAILY_CALLS=0",
      "twiggy-genie:day4",
    );
    origin = "http://" + docker("port", containerId, "3000/tcp");
  } else {
    child = spawn(process.execPath, ["server.js"], {
      env: {
        ...process.env,
        TWIGGY_HOST: "127.0.0.1",
        PORT: "0",
        DB_PATH: join(dir, "test.sqlite"),
        AWS_BEARER_TOKEN_BEDROCK: "",
      },
      stdio: ["ignore", "pipe", "inherit"],
    });
    const [line] = await once(child.stdout, "data");
    origin = line.toString().trim().split(" ").at(-1);
  }
  for (let i = 0; i < 60; i++) {
    const r = await fetch(origin + "/healthz", {
      signal: AbortSignal.timeout(1500),
    }).catch(() => null);
    if (r?.ok) {
      assert.deepEqual(await r.json(), { status: "ok" });
      if (
        !container ||
        docker(
          "inspect",
          "--format",
          "{{.State.Health.Status}}",
          containerId,
        ) === "healthy"
      )
        return;
    }
    await delay(500);
  }
  throw Error("Service did not become healthy");
}
async function stop() {
  if (containerId) {
    docker("rm", "-f", containerId);
    containerId = null;
  }
  if (child && child.exitCode === null && !child.signalCode) {
    const stopped = once(child, "exit");
    child.kill();
    await stopped;
  }
}
async function session(path, profile) {
  const r = await fetch(origin + "/api/" + path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(profile),
  });
  assert.ok(r.ok);
  const { token } = await r.json();
  assert.ok(token);
  return token;
}
async function mcp(token, work) {
  const client = new Client({ name: "restart-check", version: "1.0" });
  try {
    await client.connect(
      new StreamableHTTPClientTransport(new URL(origin + "/mcp"), {
        requestInit: { headers: { Authorization: "Bearer " + token } },
      }),
    );
    const list = await client.listTools();
    assert.ok(list.tools.length >= 11);
    await work(async (name, args = {}) => {
      const r = await client.callTool({ name, arguments: args });
      assert.ok(!r.isError, name);
      return r.structuredContent;
    });
  } finally {
    await client.close();
  }
}
try {
  await launch();
  for (const path of [
    "/.env",
    "/seed.zip",
    "/data/twiggy_genie_v1/dishes.json",
    "/twiggy.sqlite",
    "/server.js",
  ])
    assert.equal((await fetch(origin + path)).status, 404);
  assert.equal((await fetch(origin + "/mcp", { method: "POST" })).status, 401);
  const credentials = { email: id + "@example.org", password: randomUUID() };
  const account = await session("signup", {
    ...credentials,
    profile: { diet: "veg", city: "Bengaluru", budget: 750 },
  });
  const other = await session("eval/token", { city: "Bengaluru" });
  let order;
  await mcp(account, async (call) => {
    await call("add_to_cart", { dish_id: "D0001" });
    const { confirmation_id } = await call("preview_order");
    order = (await call("place_order", { confirmation_id })).order;
    await call("add_to_cart", { dish_id: "D0001", quantity: 2 });
  });
  await stop();
  await launch();
  await mcp(account, async (call) => {
    assert.equal((await call("view_cart")).total, 686);
    assert.equal(
      (await call("track_order", { order_id: order.order_id })).total,
      343,
    );
  });
  await mcp(await session("login", credentials), async (call) => {
    assert.equal(
      (await call("order_history")).orders[0].order_id,
      order.order_id,
    );
  });
  await mcp(other, async (call) => {
    assert.equal((await call("view_cart")).items.length, 0);
    assert.equal((await call("order_history")).orders.length, 0);
  });
  console.log(
    container ? "Docker replacement" : "Node restart",
    "passed with persistent session, login, cart, order and isolated MCP user",
  );
} finally {
  await stop();
  if (volume === id) docker("volume", "rm", volume);
  if (dir) {
    for (const name of readdirSync(dir))
      if (/^test\.sqlite(-wal|-shm)?$/.test(name)) unlinkSync(join(dir, name));
    rmdirSync(dir);
  }
}
