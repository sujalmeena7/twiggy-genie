// In a dedicated test process, pause the planner while real MCP calls continue.
import { once } from "node:events";
const original = globalThis.fetch;
process.env.AWS_BEARER_TOKEN_BEDROCK = "test-only";
process.env.BEDROCK_DAILY_CALLS = "1";
process.env.AWS_REGION = "us-east-1";
globalThis.fetch = async (url, opts) => {
  if (new URL(url).hostname === "127.0.0.1") return original(url, opts);
  const resume = once(process, "message");
  process.send("paused");
  await resume;
  return Response.json({ choices: [] });
};
await import("../server.js");
