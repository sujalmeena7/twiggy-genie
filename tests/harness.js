import { spawn } from "node:child_process";
import { once } from "node:events";
export async function start({ live = false, pausePlanner = false } = {}) {
  const s = spawn(
    process.execPath,
    [pausePlanner ? "tests/paused-server.js" : "server.js"],
    {
      env: {
        ...process.env,
        AWS_BEARER_TOKEN_BEDROCK: live
          ? process.env.AWS_BEARER_TOKEN_BEDROCK
          : "",
        PORT: "0",
        DB_PATH: ":memory:",
        FAST: "1",
      },
      stdio: ["ignore", "pipe", "inherit", ...(pausePlanner ? ["ipc"] : [])],
    },
  );
  const [line] = await once(s.stdout, "data");
  const url = line.toString().trim().split(" ").at(-1);
  const request = async (path, body, token) => {
    const r = await fetch(url + "/api/" + path, {
      method: body ? "POST" : "GET",
      headers: {
        "content-type": "application/json",
        authorization: "Bearer " + token,
      },
      body: JSON.stringify(body),
    });
    if (!r.ok) throw Error(await r.text());
    if (path === "chat")
      return (await r.text())
        .trim()
        .split("\n")
        .map((l) => JSON.parse(l));
    return r.json();
  };
  return {
    url,
    request,
    stop: () => s.kill(),
    ...(pausePlanner && {
      paused: once(s, "message"),
      resume: () => s.send("resume"),
    }),
  };
}
