import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { PAGES, stampPage } from "../scripts/version.mjs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const lf = (text) => text.replaceAll("\r\n", "\n");
const PAGE = `<link rel="stylesheet" href="styles.css" />
<script type="importmap"></script>
<a href="privacy.html">Privacy</a><script src="https://example.com/x.js"></script>
<script type="module" src="js/main.js?v=old"></script>
`;
const files = { "styles.css": "body {}", "js/main.js": 'import "./store.js";', "js/store.js": "export {};" };
const stamp = (contents, page = PAGE) => stampPage(page, ["js/main.js", "js/store.js"], (path) => contents[path]);
const versionOf = (page, path) => page.match(new RegExp(`${path.replaceAll(".", "\\.")}\\?v=([0-9a-f]+)"`))?.[1];

test("stampPage: versions the page's own files and every module, and nothing else", () => {
  const page = stamp(files);
  for (const path of Object.keys(files)) assert.match(versionOf(page, path) ?? "", /^[0-9a-f]{8}$/, path);
  const map = JSON.parse(page.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]);
  assert.deepEqual(Object.keys(map.imports), ["./js/main.js", "./js/store.js"]);
  // The entry script and an import of it must be the same address, or it would run twice.
  assert.equal(map.imports["./js/main.js"], `./js/main.js?v=${versionOf(page, "js/main.js")}`);
  assert.match(page, /href="privacy\.html"/);
  assert.match(page, /src="https:\/\/example\.com\/x\.js"/);
});

test("stampPage: only a changed file gets a new version, line endings don't count, and stamping twice changes nothing", () => {
  const page = stamp(files);
  const changed = stamp({ ...files, "js/store.js": "export const a = 1;" });
  assert.notEqual(versionOf(changed, "js/store.js"), versionOf(page, "js/store.js"));
  assert.equal(versionOf(changed, "js/main.js"), versionOf(page, "js/main.js"));
  const multi = { ...files, "js/store.js": "a;\nb;\n" };
  assert.equal(stamp({ ...multi, "js/store.js": "a;\r\nb;\r\n" }), stamp(multi));
  assert.equal(stamp(files, page), page);
});

test("stampPage: keeps Windows line endings", () => {
  assert.equal(stamp(files, PAGE.replaceAll("\n", "\r\n")), stamp(files).replaceAll("\n", "\r\n"));
});

test("the pages carry the current file versions (if this fails, run: npm run version-files)", () => {
  for (const [page, modules] of Object.entries(PAGES)) {
    assert.ok(lf(read(page)) === lf(stampPage(read(page), modules(), read)), `${page} is out of date. Run: npm run version-files`);
  }
});

test("every module is in index.html's import map, ahead of the first module script", () => {
  const page = read("index.html");
  const { imports } = JSON.parse(page.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]);
  for (const dir of ["js", "vendor/firebase"]) {
    for (const file of readdirSync(new URL(`../${dir}/`, import.meta.url)).filter((f) => f.endsWith(".js"))) {
      assert.ok(imports[`./${dir}/${file}`], `${dir}/${file}`);
    }
  }
  assert.ok(page.indexOf('type="importmap"') < page.indexOf('type="module"'));
});
