// Writes each file's version (a hash of its contents) into the pages that load it, so a new page
// always asks for its own code instead of an old copy the browser kept. Run: npm run version-files
// The app never loads this file. tests/version.test.js fails while a page is out of date.
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");
const scriptsIn = (dir) => readdirSync(new URL(`${dir}/`, root)).filter((f) => f.endsWith(".js")).sort().map((f) => `${dir}/${f}`);

// Each page, and the modules its import map must list.
export const PAGES = {
  "index.html": () => [...scriptsIn("js"), ...scriptsIn("vendor/firebase")],
  "privacy.html": () => [],
};

// Git may check files out with either kind of line ending, so both must give the same version.
const versioned = (path, readFile) =>
  `${path}?v=${createHash("sha256").update(readFile(path).replaceAll("\r\n", "\n")).digest("hex").slice(0, 8)}`;

// `page` with a version on every local script and stylesheet, and an import map that gives modules
// theirs: imports inside the code stay plain ("./store.js") and the browser looks them up here.
export function stampPage(page, modules, readFile) {
  const eol = page.includes("\r\n") ? "\r\n" : "\n";
  const imports = Object.fromEntries(modules.map((path) => [`./${path}`, `./${versioned(path, readFile)}`]));
  const map = JSON.stringify({ imports }, null, 2).replaceAll("\n", eol);
  return page
    .replace(/(<script type="importmap">)[\s\S]*?(<\/script>)/, (_, open, close) => `${open}${eol}${map}${eol}${close}`)
    .replace(/((?:href|src)=")((?!https?:|\/\/)[^"?]+\.(?:css|js))(?:\?v=[^"]*)?"/g, (_, start, path) => `${start}${versioned(path, readFile)}"`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const [path, modules] of Object.entries(PAGES)) {
    const before = read(path);
    const after = stampPage(before, modules(), read);
    if (after !== before) writeFileSync(new URL(path, root), after);
    console.log(`${path}: ${after === before ? "already up to date" : "updated"}`);
  }
}
