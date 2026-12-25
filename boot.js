import { chownSync } from "node:fs";

// A new Railway volume can be owned by root. Drop privileges before
// importing the catalogue or opening any network listener.
if (process.getuid?.() === 0) {
  chownSync("/storage", 1000, 1000);
  process.setgroups([]);
  process.setgid("node");
  process.setuid("node");
}
await import("./seed.js");
for (const key of Object.keys(process.env))
  if (key.startsWith("TWIGGY_PART_") || key === "TWIGGY_ARCHIVE_BASE64")
    delete process.env[key];
await import("./server.js");
