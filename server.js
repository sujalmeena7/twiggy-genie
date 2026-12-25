import express from "express";
import { DatabaseSync } from "node:sqlite";
import {
  randomUUID,
  randomBytes,
  createHash,
  scrypt,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { tools, profile, run, check, snapshot, status } from "./commerce.js";
import { respond, answersPrompt } from "./agent.js";
import { createPlanner } from "./bedrock.js";
const app = express(),
  db = new DatabaseSync(process.env.DB_PATH || "twiggy.sqlite");
db.exec(
  "PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,email TEXT UNIQUE,password TEXT,state TEXT NOT NULL); CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY,user_id TEXT REFERENCES users(id),expires INTEGER)",
);
const plan = createPlanner(db);
const hash = (s) => createHash("sha256").update(s).digest("hex");
const busy = new Map();
const writes = new Set([
  "add_to_cart",
  "preview_order",
  "place_order",
  "cancel_order",
]);
const sessionUser = (token) =>
  db
    .prepare("SELECT user_id FROM sessions WHERE hash=? AND expires>?")
    .get(hash(token), Date.now())?.user_id;
const browserToken = (req) =>
  req.headers.cookie?.match(/(?:^|;\s*)twiggy=([\w-]{43})(?:;|$)/)?.[1];
const cookieOptions = (req) => ({
  httpOnly: true,
  sameSite: "strict",
  path: "/api",
  secure:
    req.secure || !["localhost", "127.0.0.1", "[::1]"].includes(req.hostname),
});
function revoke(token) {
  if (token) db.prepare("DELETE FROM sessions WHERE hash=?").run(hash(token));
}
const get = (id) =>
  JSON.parse(db.prepare("SELECT state FROM users WHERE id=?").get(id).state);
const save = (id, u) =>
  db.prepare("UPDATE users SET state=? WHERE id=?").run(JSON.stringify(u), id);
function issue(id, res) {
  const req = res.req;
  const browser =
    req.get("X-Twiggy") === "web" && req.path !== "/api/eval/token";
  if (browser) revoke(browserToken(req));
  db.prepare("DELETE FROM sessions WHERE expires<=?").run(Date.now());
  const token = randomBytes(32).toString("base64url");
  db.prepare("INSERT INTO sessions VALUES(?,?,?)").run(
    hash(token),
    id,
    Date.now() + 7 * 86400000,
  );
  if (browser) {
    res.cookie("twiggy", token, {
      ...cookieOptions(req),
      maxAge: 7 * 86400000,
    });
    return res.json({ authenticated: true });
  }
  res.json({ token });
}
function create(p, res, id = randomUUID(), email = null, password = null) {
  const u = {
    profile: profile.parse(p),
    cart: {},
    orders: [],
    memory: {},
    email,
  };
  check(
    !email || !db.prepare("SELECT id FROM users WHERE email=?").get(email),
    "Email already registered",
  );
  db.prepare("INSERT INTO users VALUES(?,?,?,?)").run(
    id,
    email,
    password,
    JSON.stringify(u),
  );
  issue(id, res);
}
app.disable("x-powered-by");
app.use(express.json({ limit: "32kb" }));
const rates = new Map();
app.use((req, res, next) => {
  res.set("X-Content-Type-Options", "nosniff");
  res.set("Referrer-Policy", "no-referrer");
  res.set(
    "Content-Security-Policy",
    "default-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'",
  );
  if (req.headers.origin) {
    try {
      if (new URL(req.headers.origin).host !== req.headers.host)
        return res.sendStatus(403);
    } catch {
      return res.sendStatus(403);
    }
  }
  if (!req.path.startsWith("/api/") && req.path != "/mcp") return next();
  res.set("Cache-Control", "no-store");
  const key = req.ip + ":" + req.path.split("/")[2];
  if (!rates.has(key)) rates.set(key, 0);
  const count = rates.get(key) + 1;
  rates.set(key, count);
  if (
    count > (["login", "signup"].includes(req.path.split("/")[2]) ? 25 : 1500)
  )
    return res.sendStatus(429);
  next();
});
setInterval(() => rates.clear(), 60000).unref();
app.get("/healthz", (_, res) => {
  res.set("Cache-Control", "no-store");
  try {
    db.prepare("SELECT id FROM users LIMIT 1").get();
    res.json({ status: "ok" });
  } catch {
    res.status(503).json({ status: "unavailable" });
  }
});
app.post("/api/eval/token", (req, res) => create(req.body, res));
app.post("/api/guest", (req, res) => create({}, res));
for (const method of ["signup", "login"])
  app.post("/api/" + method, async (req, res) => {
    const { email, password } = z
      .object({
        email: z.string().trim().email().max(200).toLowerCase(),
        password: z.string().min(8).max(128),
      })
      .parse(req.body);
    const row = db.prepare("SELECT * FROM users WHERE email=?").get(email);
    const id = method === "login" && row ? row.id : randomUUID();
    const digest = await promisify(scrypt)(password, id, 64);
    if (method === "signup")
      return create(
        req.body.profile || {},
        res,
        id,
        email,
        digest.toString("hex"),
      );
    if (!row || !timingSafeEqual(digest, Buffer.from(row.password, "hex")))
      return res.status(401).json({ error: "Check your email and password." });
    issue(id, res);
  });
app.use(["/mcp", "/api"], (req, res, next) => {
  const browser =
    req.baseUrl === "/api" &&
    req.get("X-Twiggy") === "web" &&
    !req.headers.authorization;
  req.token =
    (browser
      ? browserToken(req)
      : req.headers.authorization?.match(/^Bearer (\S+)$/i)?.[1]) || "";
  req.uid = sessionUser(req.token);
  if (!req.uid)
    return res
      .status(401)
      .set("WWW-Authenticate", "Bearer")
      .json({ error: "Please sign in again." });
  if (browser && req.get("X-Account") && req.get("X-Account") !== req.uid)
    return res
      .status(409)
      .json({ error: "Your account changed. Refresh this tab." });
  if (busy.has(req.uid) && ["/profile", "/reset"].includes(req.path))
    return res.status(409).json({ error: "Wait for the current chat reply." });
  next();
});
app.post("/api/migrate", (req, res) => {
  check(
    req.get("X-Twiggy") === "web" && !!req.headers.authorization,
    "Invalid migration",
  );
  revoke(req.token);
  issue(req.uid, res);
});
app.post("/api/reset", (req, res) => {
  const u = get(req.uid);
  u.memory = {};
  u.pending = null;
  save(req.uid, u);
  res.json({});
});
app.post("/api/logout", (req, res) => {
  revoke(req.token);
  if (!req.headers.authorization) res.clearCookie("twiggy", cookieOptions(req));
  res.json({});
});
app.get("/api/me", (req, res) => {
  const u = get(req.uid);
  res.json({
    account: req.uid,
    email: u.email,
    profile: u.profile,
    profile_revision: u.profileRevision ?? 0,
    cart: snapshot(u),
    orders: u.orders.slice(0, 20).map(status),
  });
});
app.put("/api/profile", (req, res) => {
  const u = get(req.uid);
  if (
    (req.get("X-Twiggy") === "web" ||
      req.body.profile_revision !== undefined) &&
    req.body.profile_revision !== (u.profileRevision ?? 0)
  )
    return res.status(409).json({
      error:
        "Preferences changed in another tab. Review the latest settings before saving.",
    });
  u.profile = profile.parse(req.body);
  u.profileRevision = (u.profileRevision ?? 0) + 1;
  u.revision = (u.revision || 0) + 1;
  u.pending = null;
  u.memory = {};
  try {
    snapshot(u);
  } catch {
    u.cart = {};
  }
  save(req.uid, u);
  res.json(u.profile);
});
function execute(req, name, args) {
  const id = req.uid;
  check(sessionUser(req.token) === id, "Session ended");
  if (writes.has(name) && busy.has(id))
    check(
      req.get("X-Genie-Turn") === busy.get(id),
      "Chat in progress. Retry after the reply.",
    );
  check(Object.hasOwn(tools, name), "Unknown tool");
  const [, input, output] = tools[name];
  const u = get(id);
  if (name === "place_order")
    check(
      u.pending?.session === hash(req.token),
      "Preview again in this session.",
    );
  const result = z
    .object(output)
    .parse(run(u, name, z.object(input).strict().parse(args)));
  if (writes.has(name)) {
    if (name === "preview_order" || name === "place_order") {
      if (u.pending) u.pending.session = hash(req.token);
    }
    save(id, u);
  }
  return result;
}
app.post("/api/tools/:name", (req, res) =>
  res.json(execute(req, req.params.name, req.body)),
);
app.post("/mcp", async (req, res) => {
  const server = new McpServer({ name: "twiggy-genie", version: "1.0.0" });
  for (const [name, [description, inputSchema, outputSchema]] of Object.entries(
    tools,
  )) {
    server.registerTool(
      name,
      {
        description,
        inputSchema: z.object(inputSchema).strict(),
        outputSchema,
      },
      async (args) => {
        try {
          const result = execute(req, name, args);
          return {
            structuredContent: result,
            content: [{ type: "text", text: JSON.stringify(result) }],
          };
        } catch (e) {
          return {
            isError: true,
            content: [{ type: "text", text: e.message }],
          };
        }
      },
    );
  }
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  res.on("close", () => server.close().catch(() => {}));
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
});
app.all("/mcp", (_, res) => res.sendStatus(405));
app.get("/api/events", (req, res) => {
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "X-Accel-Buffering": "no",
  });
  let last = "";
  function push() {
    if (sessionUser(req.token) !== req.uid) return res.end();
    const u = get(req.uid),
      data = JSON.stringify({
        profile: u.profile,
        profile_revision: u.profileRevision ?? 0,
        orders: u.orders.slice(0, 20).map(status),
        cart: snapshot(u),
      });
    res.write(data === last ? ": keepalive\n\n" : "data: " + data + "\n\n");
    last = data;
  }
  push();
  const timer = setInterval(push, 2000);
  const expiry = setTimeout(() => res.end(), 300000);
  res.on("close", () => {
    clearInterval(timer);
    clearTimeout(expiry);
  });
});
app.post("/api/chat", async (req, res) => {
  const text = z.string().trim().min(1).max(600).parse(req.body.text);
  const id = req.uid;
  check(!busy.has(id), "Wait for the previous reply");
  const turn = randomUUID();
  busy.set(id, turn);
  res
    .set("Content-Type", "application/x-ndjson")
    .set("X-Accel-Buffering", "no");
  const emit = (event) => res.write(JSON.stringify(event) + "\n");
  const client = new Client({ name: "genie-web", version: "1.0.0" });
  try {
    const url = new URL("http://127.0.0.1:" + listener.address().port + "/mcp");
    await client.connect(
      new StreamableHTTPClientTransport(url, {
        requestInit: {
          headers: {
            authorization: "Bearer " + req.token,
            "X-Genie-Turn": turn,
          },
        },
      }),
    );
    const call = async (name, args = {}) => {
      check(sessionUser(req.token) === id, "Session ended");
      if (
        (name === "add_to_cart" ||
          name === "plan_meal" ||
          name === "compare_swaps" ||
          name === "preview_order" ||
          name === "search_restaurants") &&
        u.memory.rules
      ) {
        const current = get(id);
        current.memory.rules = u.memory.rules;
        save(id, current);
      }
      emit({ tool: name, args: { ...args, confirmation_id: undefined } });
      const r = await client.callTool({ name, arguments: args });
      if (r.isError) throw Error(r.content[0].text);
      return r.structuredContent;
    };
    const u = get(id);
    if (
      req.body.expected_revision !== undefined &&
      req.body.expected_revision !== (u.revision || 0)
    )
      return emit({ error: "Cart changed. Refresh your choices." });
    if (
      req.get("X-Twiggy") === "web" &&
      answersPrompt(text) &&
      req.body.turn !== u.memory.turn
    ) {
      return emit({
        error: "This chat changed in another tab. Review the cart again.",
      });
    }
    const reply = await respond(text, u, call, async (input, previous) => {
      const { plan: parsed, ...meta } = await plan(input, previous);
      emit({ planner: meta });
      return parsed || {};
    });
    const fresh = get(id);
    check(sessionUser(req.token) === id, "Session ended");
    if (
      u.memory.confirm ||
      u.memory.comparison ||
      u.memory.meal ||
      reply.options?.length
    ) {
      u.memory.turn = randomUUID();
      reply.turn = u.memory.turn;
      reply.revision = fresh.revision || 0;
    } else delete u.memory.turn;
    if (!reply.options?.length) delete u.memory.options;
    if (!u.memory.confirm) fresh.pending = null;
    fresh.memory = u.memory;
    save(id, fresh);
    busy.delete(id);
    for (const chunk of reply.text.match(/.{1,18}(\s|$)|\S+\s?/gs) || []) {
      emit({ delta: chunk });
      if (!process.env.FAST) await new Promise((r) => setTimeout(r, 24));
    }
    emit({ ...reply, text: undefined, done: true });
  } catch (e) {
    const u = get(id);
    delete u.memory.confirm;
    delete u.memory.options;
    delete u.memory.comparison;
    delete u.memory.meal;
    delete u.memory.turn;
    u.pending = null;
    save(id, u);
    emit({ error: e.message });
  } finally {
    if (busy.get(id) === turn) busy.delete(id);
    res.end();
    await client.close().catch(() => {});
  }
});
app.use(express.static("public"));
app.use((err, req, res, next) =>
  res.status(400).json({ error: err.issues?.[0]?.message || err.message }),
);
const listener = app.listen(
  Number(process.env.PORT ?? 3000),
  process.env.TWIGGY_HOST,
  () => console.log("Twiggy http://localhost:" + listener.address().port),
);
