// Restores the PNG app icons from icons.b64.txt (they are stored base64-
// encoded because the snapshot push channel is text-only).
// Run once after cloning:  node scripts/restore-icons.mjs
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const iconsDir = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "icons");
mkdirSync(iconsDir, { recursive: true });
const text = readFileSync(join(iconsDir, "icons.b64.txt"), "utf8");
const blocks = text.split(/^### /m).filter(Boolean);
for (const block of blocks) {
  const nl = block.indexOf("\n");
  const name = block.slice(0, nl).trim();
  const b64 = block.slice(nl + 1).replace(/\s/g, "");
  writeFileSync(join(iconsDir, name), Buffer.from(b64, "base64"));
  console.log("restored", name);
}
