# Math in Notes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let students write LaTeX math in notes, inline with `$…$` and in a Math box with symbol buttons, and see it rendered by a local copy of KaTeX.

**Architecture:** Math is stored as LaTeX source in two sanitiser-allowed elements and rendered into non-editable "islands" in the editor, the same pattern code blocks use (`hydrate` on load, `serialize` on save). DOM-free rules (when `$…$` becomes math, symbol insertion, Markdown splitting) live in a small pure module so Node tests cover them; the editor wiring is checked in the browser.

**Tech Stack:** Native ES modules, no build; KaTeX 0.19.1 vendored; tests `node --test tests/*.test.js` (Node 24, no DOM).

**Spec:** docs/superpowers/specs/2026-12-16-notes-math-design.md

## Global Constraints

- Static, no-build app; no bundler, no CDN. KaTeX lives at `vendor/katex/` (`katex.min.js`, `katex.min.css`, `fonts/`, `LICENSE`), loaded locally so math works offline.
- Stored notes hold only LaTeX source: inline `<span data-math="LaTeX">LaTeX</span>`, display `<div data-math-display="LaTeX">LaTeX</div>`. Rendered KaTeX HTML/MathML never enters storage; the sanitiser keeps stripping `MATH`/`SVG`.
- KaTeX options: `throwOnError: false`, `trust: false`, `strict: "ignore"`, `maxSize: 20`, `maxExpand: 200`; `displayMode` true only for display math.
- Invalid LaTeX shows the source in red with KaTeX's message; never blank, never lost.
- Math uses `currentColor`, so it reads in all five themes (Mint, Lemon, Shu, Sumi, Yoru).
- Markdown out: inline `$…$`; display `$$…$$` on its own lines. Markdown in turns both back into math. Plain-text download and word count use the LaTeX source.
- Toolbar button label: `∑ Math` (aria-label "Insert math block", title "Math block").
- User text goes in via `textContent` / attributes only; never `innerHTML` with user text (KaTeX's own output into a render target is the one exception).
- Commit trailer: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. Prices and lone dollars ("costs $5 and $10", "$ 3") must stay text, not become math — pinned in Task 1 tests.
2. A note saved with math, reloaded, edited and saved again must keep exactly the same LaTeX (no double-escaping of `<`, `&`, `\`) — pinned in Task 2 (browser round-trip check) and Task 1 Markdown tests.
3. A pasted note containing a `<span data-math>` with nested HTML or extra attributes (`onclick`, `class`) must come out with only the attribute and source text — Task 2 sanitiser check.
4. KaTeX failing to load (file missing) must leave the LaTeX visible as text, not break the editor — Task 3 guard.
5. Undo/caret: after `$…$` converts, the caret sits just after the math and typing continues normally; Backspace right after it removes the math island in one press — Task 3 browser check.

---

### Task 1: Vendor KaTeX and pure math rules

**Files:**
- Create: `vendor/katex/` (from `npm pack katex@0.19.1`: `dist/katex.min.js`, `dist/katex.min.css`, `dist/fonts/*.woff2`, `LICENSE`)
- Create: `js/mathtext.js`
- Test: `tests/mathtext.test.js`
- Modify: `package.json` only if needed for nothing else (no runtime dependency is added).

**Interfaces:**
- Produces:
  - `findInlineMath(textBeforeCaret: string) -> { start: number, latex: string } | null` — called when the user has just typed `$`; `start` is the index of the opening `$`.
  - `splitMathMarkdown(line: string) -> Array<{ type: "text" | "math", value: string }>` for inline `$…$` within one Markdown line.
  - `isDisplayMathFence(line: string) -> boolean` (`$$` alone on a line, trimmed) and `displayMathOneLine(line) -> string | null` (`$$ … $$` on one line → inner LaTeX).
  - `insertTemplate(source, selStart, selEnd, template) -> { text, caret }`; templates use `{}` slots and an optional `|` caret marker; selected text fills the first slot.
  - `MATH_SYMBOLS: Array<{ label, title, template }>` — exactly: fraction `\frac{|}{}`, power `^{|}`, subscript `_{|}`, square root `\sqrt{|}`, sum `\sum_{|}^{}`, integral `\int_{|}^{}`, limit `\lim_{| \to }`, `\pm`, `\le`, `\ge`, `\ne`, `\infty`; plus `GREEK_SYMBOLS` for `\alpha \beta \gamma \theta \lambda \mu \pi \sigma \phi \omega \Delta \Sigma`.

- [ ] **Step 1: Write failing tests** in `tests/mathtext.test.js`:
  - `findInlineMath("so $x^2$")` → `{ start: 3, latex: "x^2" }`.
  - `findInlineMath("costs $5 and $")` → `null` (closing `$` preceded by space).
  - `findInlineMath("price $5$")` → `null` (content only a number).
  - `findInlineMath("$ x$")` → `null` (opening followed by space); `findInlineMath("a \\$x$")` → `null` (escaped opening `\$`); `findInlineMath("$$")` → `null` (empty).
  - `findInlineMath("$a$ then $b$")` → `{ start: 9, latex: "b" }` (nearest pair only).
  - `splitMathMarkdown("area $\\pi r^2$ and $5")` → `[{text,"area "},{math,"\\pi r^2"},{text," and $5"}]`.
  - `isDisplayMathFence("  $$ ")` → true; `displayMathOneLine("$$E=mc^2$$")` → `"E=mc^2"`; `displayMathOneLine("$$")` → `null`.
  - `insertTemplate("x", 1, 1, "^{|}")` → `{ text: "x^{}", caret: 3 }`; `insertTemplate("ab", 0, 2, "\\frac{|}{}")` → `{ text: "\\frac{ab}{}", caret: 10 }` (selection fills slot, caret moves to next slot); `insertTemplate("", 0, 0, "\\pm")` → `{ text: "\\pm ", caret: 4 }` (bare commands get a trailing space).
  - `MATH_SYMBOLS.length === 12`, `GREEK_SYMBOLS.length === 12`.
- [ ] **Step 2:** `npm test` → new tests FAIL (module missing).
- [ ] **Step 3:** Implement `js/mathtext.js` (no DOM). Vendor KaTeX: `npm pack katex@0.19.1` in the scratch/temp dir, extract, copy the listed files into `vendor/katex/` (woff2 fonts only; edit nothing). Delete the tarball.
- [ ] **Step 4:** `npm test` → all pass.
- [ ] **Step 5:** Commit "Add KaTeX and math text rules".

### Task 2: Store and move math (sanitiser, Markdown)

**Files:**
- Modify: `js/editor.js` (`sanitizeNoteHtml`, `markdownToSafeHtml`, `htmlToMarkdown`, `markdownInlineFromNode`)

**Interfaces:**
- Consumes: `splitMathMarkdown`, `isDisplayMathFence`, `displayMathOneLine` (Task 1).
- Produces: stored forms from Global Constraints survive `sanitizeNoteHtml`.

- [ ] **Step 1:** In `sanitizeNoteHtml`, a `SPAN` with `data-math` → `<span data-math="…">` with that attribute only and `textContent` = the attribute value; a `DIV` with `data-math-display` → same rule. Any other `SPAN` unwraps (as today); a `DIV` without the attribute stays a plain div. Empty LaTeX → dropped.
- [ ] **Step 2:** `markdownToSafeHtml`: a `$$` fence opens a display block until the next fence (unclosed fence at end → keep as text lines); a one-line `$$…$$` is a display block; inside paragraphs, `$…$` (via `splitMathMarkdown`) becomes the inline span. Code fences and inline code keep winning: no math inside them.
- [ ] **Step 3:** `htmlToMarkdown`: display div → `$$\nLaTeX\n$$`; inline span → `$LaTeX$`.
- [ ] **Step 4:** `npm test` and `node --check js/editor.js` pass. (DOM behaviour is checked by the controller in the browser, including Review Focus 2 and 3.)
- [ ] **Step 5:** Commit "Store math in notes and carry it through Markdown".

### Task 3: Inline math in the editor

**Files:**
- Create: `js/mathblocks.js`
- Modify: `js/notes.js` (hydrate after `setNoteHtml`, serialise in the save path alongside code blocks, attach editing), `index.html` (KaTeX CSS `<link>` and classic `<script src="vendor/katex/katex.min.js" defer>` before `js/main.js`), `styles.css`

**Interfaces:**
- Consumes: `findInlineMath` (Task 1), `window.katex`.
- Produces: `renderMath(target: Element, latex: string, display: boolean) -> void` (KaTeX into target; on error or missing `window.katex`, target gets class `math-error`, `textContent` = latex, `title` = message); `hydrateMath(root)`; `serializeMath(clone)` (rewrites islands back to stored elements, used by `serializeEditorHtml`'s clone step — call it from `serializeEditorHtml` or from notes.js before sanitising, implementer's choice, but both save and Markdown/plain-text download must use it); `attachMathEditing(root, { onChange })`.

- [ ] **Step 1:** Inline island: `<span class="math-inline" contenteditable="false" data-math="…" tabindex="0" role="button" aria-label="Math: <latex>">` with rendered output.
- [ ] **Step 2:** On `input` with `inputType === "insertText"` and data `$`, outside code blocks: run `findInlineMath` on the text of the caret's text node before the caret; on a match, replace `$…$` with the island, put the caret after it in a following text node, call `onChange`.
- [ ] **Step 3:** Clicking an inline island, or Enter/Space when focused, opens a small popover input (`.math-edit`) with the LaTeX and a live preview; Enter or blur saves (empty → removes the island), Escape cancels; focus returns to the island (or caret position if removed).
- [ ] **Step 4:** Styles: inline math baseline-aligned, `color: currentColor`, focus ring like other controls, `.math-error` uses the theme's danger colour.
- [ ] **Step 5:** `npm test`, `node --check` on changed files. Commit "Type $…$ for inline math in notes".

### Task 4: Math box with symbol buttons, docs

**Files:**
- Modify: `js/mathblocks.js`, `js/notes.js`, `index.html` (toolbar button after the Code button), `styles.css`, `README.md`

**Interfaces:**
- Consumes: Task 3 exports; `MATH_SYMBOLS`, `GREEK_SYMBOLS`, `insertTemplate` (Task 1).
- Produces: `insertMathBlock(root)` (button handler, same placement rules as `insertCodeBlock`).

- [ ] **Step 1:** Display island: `<div class="math-block" contenteditable="false" data-math-display="…">` holding a `<textarea class="math-block-input" aria-label="LaTeX">`, a `.math-block-preview` (live, `displayMode: true`, aria-live polite), a symbol row (12 buttons + a "αβ" toggle revealing the 12 Greek buttons; each `type="button"` with `title`), and a remove button ("Remove math block").
- [ ] **Step 2:** Symbol buttons call `insertTemplate` on the textarea's value and selection, set the caret, refocus the textarea, rerender, `onChange`.
- [ ] **Step 3:** When the block is not focused, show only the preview (centred); clicking the preview reopens the editor. Arrow-down/Enter at the end of the textarea moves the caret to a paragraph after the block (create one if none), like code blocks.
- [ ] **Step 4:** README: one features line for math in notes (`$…$` and the ∑ Math box). Keep the theme sentence unchanged.
- [ ] **Step 5:** `npm test`, `node --check`. Commit "Add Math box with symbol buttons".
