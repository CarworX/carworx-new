/**
 * Lists the static files in a build with the hashes Cloudflare uses for them.
 * Only for the direct staging update described in README.md: `wrangler deploy`
 * can't upload assets from Claude's cloud environment.
 *
 * Usage: node scripts/ops/deploy/assets.js apps/web/build/client
 * Prints {"manifest": {"/path": {hash, size}}, "files": {"<hash>": "<path>"}}.
 */
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = process.argv[2];
if (!root) throw new Error("Usage: node assets.js <build/client>");

// Wrangler's own hash library, so the hashes match the pinned version.
const web = createRequire(
  fileURLToPath(new URL("../../../apps/web/package.json", import.meta.url)),
);
const { hash } = createRequire(web.resolve("wrangler/package.json"))(
  "blake3-wasm",
);

const ignoreFile = path.join(root, ".assetsignore");
const ignored = new Set([".assetsignore"]);
// Wrangler reads these from the root as settings, not as files to serve.
const rootOnly = new Set(["_headers", "_redirects"]);
if (fs.existsSync(ignoreFile))
  for (const line of fs.readFileSync(ignoreFile, "utf8").split(/\r?\n/)) {
    const name = line.trim();
    if (name === "" || name.startsWith("#")) continue;
    // Only plain names are supported; stop rather than upload a private file.
    if (!/^[\w.-]+$/.test(name))
      throw new Error(`Unsupported .assetsignore pattern: ${name}`);
    ignored.add(name);
  }

const manifest = {};
const files = {};
(function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ignored.has(entry.name)) continue;
    if (dir === root && rootOnly.has(entry.name)) continue;
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(file);
      continue;
    }
    const bytes = fs.readFileSync(file);
    const url = "/" + path.relative(root, file).split(path.sep).join("/");
    const digest = hash(
      bytes.toString("base64") + path.extname(file).substring(1),
    )
      .toString("hex")
      .slice(0, 32);
    manifest[url] = { hash: digest, size: bytes.length };
    files[digest] = file;
  }
})(root);

console.log(JSON.stringify({ manifest, files }));
