// Copies the prototype's assets into public/ so the app and the prototype stay
// byte-identical without committing the ~10MB of video twice.
import { cp, mkdir, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "prototype", "assets");
const dest = join(root, "public", "assets");

if (!existsSync(src)) {
  console.error(`sync-assets: missing ${src}`);
  process.exit(1);
}

await rm(dest, { recursive: true, force: true });
await mkdir(dirname(dest), { recursive: true });
await cp(src, dest, { recursive: true });
console.log(`sync-assets: prototype/assets -> public/assets`);
