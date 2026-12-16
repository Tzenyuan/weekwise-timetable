import test from "node:test";
import assert from "node:assert/strict";
import { codeLanguages, codeLanguageAliases, highlightCode } from "../js/highlight.js";

const samples = {
  python: "@cache\ndef f(n):\n    # comment\n    return \"x\" + str(n) if n > 0 else None",
  java: "public class A {\n  // hi\n  int f(String s) { return s.length(); }\n}",
  javascript: "const f = (a) => `v${a}`; // note\nconsole.log(f(1 < 2 && 3));",
  typescript: "interface P { n: number }\nfunction g(p: P): string { return \"a\" + p.n; }",
  c: "#include <stdio.h>\nint main(void) { printf(\"hi\\n\"); return 0; }",
  cpp: "#include <vector>\nstd::vector<int> v{1, 2};\nclass A { public: int f(); };",
  csharp: "class A { static void Main() { Console.WriteLine($\"x\"); } }",
  html: "<!-- c --><div class=\"a\" id='b'>x &amp; y</div>",
  css: "/* c */\n.a > b { color: #fff; margin: 0 auto !important; }",
  sql: "SELECT a, COUNT(*) FROM t WHERE b <> 'x' -- note\nGROUP BY a;",
  plaintext: "<b>just & text</b>"
};

const decode = s => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const stripTags = s => s.replace(/<span class="tok-[a-z]+">/g, "").replace(/<\/span>/g, "");

test("python def and function name are tokenised", () => {
  const html = highlightCode("def f(): pass", "python");
  assert.ok(html.includes('<span class="tok-keyword">def</span>'));
  assert.ok(html.includes('<span class="tok-function">f</span>'));
});

test("plaintext is only escaped", () => {
  assert.equal(highlightCode("<b>", "plaintext"), "&lt;b&gt;");
});

test("unknown language is escaped, not highlighted", () => {
  assert.equal(highlightCode("<b>", "nope"), "&lt;b&gt;");
});

test("every language has a sample", () => {
  assert.deepEqual(Object.keys(samples).sort(), Object.keys(codeLanguages).sort());
});

for (const id of Object.keys(codeLanguages)) {
  test(`highlighting ${id} keeps the text intact`, () => {
    const out = highlightCode(samples[id], id);
    assert.equal(decode(stripTags(out)), samples[id]);
    assert.ok(!/<(?!\/?span)/.test(out), "no raw tags besides spans");
  });
}

test("aliases point at known languages", () => {
  for (const target of Object.values(codeLanguageAliases)) assert.ok(Object.hasOwn(codeLanguages, target));
});
