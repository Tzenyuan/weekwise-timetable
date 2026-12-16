import test from "node:test";
import assert from "node:assert/strict";
import { findInlineMath, splitMathMarkdown, isDisplayMathFence, displayMathOneLine, insertTemplate, MATH_SYMBOLS, GREEK_SYMBOLS } from "../js/mathtext.js";

test("findInlineMath finds a $…$ pair ending at the caret", () => {
  assert.deepEqual(findInlineMath("so $x^2$"), { start: 3, latex: "x^2" });
});

test("findInlineMath leaves prices alone when the closing $ follows a space", () => {
  assert.equal(findInlineMath("costs $5 and $"), null);
});

test("findInlineMath leaves a lone number alone", () => {
  assert.equal(findInlineMath("price $5$"), null);
  assert.equal(findInlineMath("price $5.50$"), null);
});

test("findInlineMath needs no space after the opening $", () => {
  assert.equal(findInlineMath("$ x$"), null);
});

test("findInlineMath ignores an escaped opening \\$", () => {
  assert.equal(findInlineMath("a \\$x$"), null);
});

test("findInlineMath ignores empty $$", () => {
  assert.equal(findInlineMath("$$"), null);
  assert.equal(findInlineMath("text $"), null);
});

test("findInlineMath uses only the nearest pair", () => {
  assert.deepEqual(findInlineMath("$a$ then $b$"), { start: 9, latex: "b" });
});

test("findInlineMath ignores an escaped closing \\$", () => {
  assert.equal(findInlineMath("$x\\$"), null);
});

test("splitMathMarkdown splits inline math and keeps prices as text", () => {
  assert.deepEqual(splitMathMarkdown("area $\\pi r^2$ and $5"), [
    { type: "text", value: "area " },
    { type: "math", value: "\\pi r^2" },
    { type: "text", value: " and $5" }
  ]);
});

test("splitMathMarkdown keeps price pairs as text", () => {
  assert.deepEqual(splitMathMarkdown("costs $5 and $10"), [{ type: "text", value: "costs $5 and $10" }]);
});

test("splitMathMarkdown handles two math runs", () => {
  assert.deepEqual(splitMathMarkdown("$a$ and $b$"), [
    { type: "math", value: "a" },
    { type: "text", value: " and " },
    { type: "math", value: "b" }
  ]);
});

test("display math fences and one-line display math", () => {
  assert.equal(isDisplayMathFence("  $$ "), true);
  assert.equal(isDisplayMathFence("$$x$$"), false);
  assert.equal(displayMathOneLine("$$E=mc^2$$"), "E=mc^2");
  assert.equal(displayMathOneLine(" $$ a+b $$ "), "a+b");
  assert.equal(displayMathOneLine("$$"), null);
  assert.equal(displayMathOneLine("$$$$"), null);
});

test("insertTemplate puts the caret inside the first slot", () => {
  assert.deepEqual(insertTemplate("x", 1, 1, "^{|}"), { text: "x^{}", caret: 3 });
});

test("insertTemplate fills the first slot with the selection and moves to the next slot", () => {
  assert.deepEqual(insertTemplate("ab", 0, 2, "\\frac{|}{}"), { text: "\\frac{ab}{}", caret: 10 });
});

test("insertTemplate gives bare commands a trailing space", () => {
  assert.deepEqual(insertTemplate("", 0, 0, "\\pm"), { text: "\\pm ", caret: 4 });
});

test("insertTemplate with a selection and a single slot puts the caret after the slot", () => {
  assert.deepEqual(insertTemplate("x+1", 0, 3, "\\sqrt{|}"), { text: "\\sqrt{x+1}", caret: 10 });
});

test("symbol sets have twelve buttons each with label, title and template", () => {
  assert.equal(MATH_SYMBOLS.length, 12);
  assert.equal(GREEK_SYMBOLS.length, 12);
  for (const symbol of [...MATH_SYMBOLS, ...GREEK_SYMBOLS]) {
    assert.ok(symbol.label && symbol.title && symbol.template);
  }
  assert.ok(MATH_SYMBOLS.some(symbol => symbol.template === "\\frac{|}{}"));
  assert.ok(GREEK_SYMBOLS.some(symbol => symbol.template === "\\pi"));
});

test("findInlineMath leaves price ranges and bracketed prices alone", () => {
  assert.equal(findInlineMath("costs $5-$"), null);
  assert.equal(findInlineMath("costs $5/$"), null);
  assert.equal(findInlineMath("costs $20+$"), null);
  assert.equal(findInlineMath("between $5–$"), null);
  assert.equal(findInlineMath("We spent $5 on food ($"), null);
  assert.equal(findInlineMath("$5,$"), null);
});

test("findInlineMath still converts math that starts with a digit", () => {
  assert.deepEqual(findInlineMath("$2x+1$"), { start: 0, latex: "2x+1" });
  assert.deepEqual(findInlineMath("$3^2$"), { start: 0, latex: "3^2" });
});

test("splitMathMarkdown leaves a price range as text", () => {
  assert.deepEqual(splitMathMarkdown("costs $5-$10 total"), [{ type: "text", value: "costs $5-$10 total" }]);
  assert.deepEqual(splitMathMarkdown("($3 or $4)"), [{ type: "text", value: "($3 or $4)" }]);
});

test("splitMathMarkdown needs no digit right after the closing $", () => {
  assert.deepEqual(splitMathMarkdown("from $a$5"), [{ type: "text", value: "from $a$5" }]);
});
