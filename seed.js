import { readFileSync, readdirSync, mkdirSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { unzipSync } from "fflate";
const archive =
  process.env.TWIGGY_ARCHIVE ||
  readdirSync(".").find((f) => f.endsWith("twiggy_genie_v1.zip"));
const secret =
  process.env.TWIGGY_ARCHIVE_BASE64 ||
  [0, 1, 2, 3].map((i) => process.env["TWIGGY_PART_" + i]).join("");
if (!archive && !secret)
  throw Error(
    "Supply the original Twiggy v1 ZIP locally or set TWIGGY_ARCHIVE to its path.",
  );
const bytes = secret ? Buffer.from(secret, "base64") : readFileSync(archive);
if (
  createHash("sha256").update(bytes).digest("hex") !==
  "c05d33d4d9099778d618b759b38c6c995690047e83b50cb12ba56ad35ce5c68f"
)
  throw Error("Expected the original unmodified Twiggy v1 ZIP");
mkdirSync("data/twiggy_genie_v1", { recursive: true });
const files = unzipSync(bytes);
for (const [name, count] of Object.entries({
  restaurants: 120,
  dishes: 3000,
  intents: 40,
})) {
  const file = "twiggy_genie_v1/" + name + ".json";
  const data = Buffer.from(files[file]);
  if (JSON.parse(data).length !== count)
    throw Error("Unexpected " + name + " count");
  writeFileSync("data/" + file, data);
  console.log("Loaded", count, name);
}
