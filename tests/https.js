import { chromium } from "playwright";
import { createServer } from "node:https";
import { request } from "node:http";
import { once } from "node:events";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  unlinkSync,
  rmdirSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { createHash, randomUUID, X509Certificate } from "node:crypto";
import { setDefaultCACertificates } from "node:tls";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { start } from "./harness.js";

const dir = mkdtempSync(join(tmpdir(), "twiggy-tls-"));
const key = join(dir, "key.pem"),
  cert = join(dir, "cert.pem");
const bundled = "C:/Program Files/Git/usr/bin/openssl.exe";
let server, proxy, browser, client;
try {
  execFileSync(
    existsSync(bundled) ? bundled : "openssl",
    [
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-days",
      "1",
      "-subj",
      "/CN=localhost",
      "-addext",
      "subjectAltName=DNS:localhost,IP:127.0.0.1,DNS:twiggy.localhost",
      "-keyout",
      key,
      "-out",
      cert,
    ],
    { stdio: "pipe", windowsHide: true },
  );
  const pem = readFileSync(cert, "utf8");
  setDefaultCACertificates([pem]);
  const pin = createHash("sha256")
    .update(
      new X509Certificate(pem).publicKey.export({
        format: "der",
        type: "spki",
      }),
    )
    .digest("base64");
  server = await start();
  proxy = createServer({ key: readFileSync(key), cert: pem }, (req, res) => {
    const upstream = request(
      server.url + req.url,
      { method: req.method, headers: req.headers },
      (reply) => {
        res.writeHead(reply.statusCode, reply.headers);
        reply.pipe(res);
      },
    );
    upstream.on("error", () => res.destroy());
    res.on("close", () => upstream.destroy());
    req.pipe(upstream);
  });
  proxy.listen(0, "127.0.0.1");
  await once(proxy, "listening");
  const port = proxy.address().port;
  const url = "https://127.0.0.1:" + port;
  const result = await fetch(url + "/api/eval/token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ city: "Bengaluru", diet: "veg", budget: 500 }),
  });
  assert.equal(result.status, 200);
  const { token } = await result.json();
  client = new Client({ name: "https-check", version: "1" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(url + "/mcp"), {
      requestInit: { headers: { Authorization: "Bearer " + token } },
    }),
  );
  const list = await client.listTools();
  assert.ok(list.tools.some((t) => t.name === "plan_meal"));
  const view = await client.callTool({ name: "view_cart", arguments: {} });
  assert.equal(view.structuredContent.total, 0);
  browser = await chromium.launch({
    channel: "chrome",
    args: ["--disable-gpu", "--ignore-certificate-errors-spki-list=" + pin],
  });
  const page = await browser.newPage();
  page.setDefaultTimeout(25000);
  await page.goto("https://twiggy.localhost:" + port);
  const account = page.getByRole("button", { name: "Account", exact: true });
  await account.click();
  await page.getByText("Create account").click();
  const email = randomUUID() + "@example.org";
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(randomUUID());
  await page.getByRole("button", { name: "Sign up", exact: true }).click();
  await page.locator("dialog").waitFor({ state: "hidden" });
  await account.click();
  await page.getByText(email).waitFor();
  const cookie = (await page.context().cookies()).find(
    (c) => c.name === "twiggy",
  );
  assert.ok(cookie.secure && cookie.httpOnly && cookie.sameSite === "Strict");
  await page.keyboard.press("Escape");
  const ask = page.getByRole("textbox", { name: "Ask Genie" });
  await ask.fill("order a dosa");
  await ask.press("Enter");
  await page.getByText("Yes, place order").click();
  await page.getByText("Cancel order").click();
  await page.getByText("CANCELLED", { exact: true }).waitFor();
  console.log(
    "Local HTTPS proxy passed: bearer MCP, fresh Chrome signup, secure cookie, checkout and cancellation",
  );
} finally {
  await browser?.close();
  await client?.close();
  proxy?.close();
  proxy?.closeAllConnections();
  server?.stop();
  for (const file of [key, cert]) if (existsSync(file)) unlinkSync(file);
  rmdirSync(dir);
}
