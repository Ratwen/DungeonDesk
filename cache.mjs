import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
const files = readdirSync("dist", { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile())
  .map((f) => "/" + (f.parentPath.endsWith("assets") ? "assets/" : "") + f.name)
  .filter((x) => x != "/sw.js");
const hash = createHash("sha256");
for (const f of files) hash.update(f).update(readFileSync("dist" + f));
const sw = readFileSync("worker.js", "utf8");
writeFileSync(
  "dist/sw.js",
  'const version="dd-' +
    hash.update(sw).digest("hex").slice(0, 20) +
    '",files=' +
    JSON.stringify(files) +
    ";\n" +
    sw,
);
