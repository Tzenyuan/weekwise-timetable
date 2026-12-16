# Math in notes — design

Date: 2026-12-16. Approved by the user ("Do both, as designed").

## Intent

Students write equations in the Notes tab and see real math (fraction bars, roots, Σ, ∫, Greek letters), not LaTeX code. People who know LaTeX type it; people who don't use a small row of symbol buttons that write the LaTeX for them.

## Goals

- **Inline math:** typing `$x^2 + y^2 = r^2$` in a normal line turns into rendered math the moment the closing `$` is typed. Clicking the rendered math opens its LaTeX for editing again.
- **Display math:** a **∑ Math** button in the formatting toolbar inserts a centred equation box. The top of the box is a LaTeX input; underneath it, a live preview draws as you type. Under the box sits a row of about 12 symbol buttons (fraction, power, subscript, square root, sum, integral, limit, ±, ≤, ≥, ≠, ∞, plus a Greek-letter set: α β θ π σ Δ…). Each inserts its LaTeX at the cursor, with the cursor placed in the first empty slot.
- **Errors:** invalid LaTeX shows the source in red with KaTeX's short message. It never renders blank, and the source is never lost.
- **Markdown:** the Markdown download writes `$…$` for inline math and `$$…$$` on their own lines for display math. The Markdown reader turns them back into math. Plain-text download writes the LaTeX source.
- **Themes:** math uses the current text colour, so it reads well in all five themes (Mint, Lemon, Shu, Sumi, Yoru).

## Non-goals

- No visual/WYSIWYG equation editor beyond the symbol buttons.
- No numbered equations, `\label`/`\ref`, or chemistry (`\ce`).
- No math outside Notes (to-dos, course pages).

## Anti-goals

- A note that loses what was typed: a bad equation, a reload, or a Markdown round trip must keep the LaTeX source.
- Math that needs an internet connection to show.
- Weakening the note safety filter: stored notes must never carry KaTeX's generated HTML/MathML, only the LaTeX source.

## Constraints

- Static, no-build app: native ES modules, no bundler, served from GitHub Pages.
- Notes are stored as sanitised HTML (`sanitizeNoteHtml` in `js/editor.js`), which today strips `MATH`/`SVG` and unknown tags.
- Code blocks already work as non-editable "islands" inside the contenteditable editor (`js/codeblocks.js`): hydrate on load, serialise on save. Math follows the same pattern.

## Approaches

1. **LaTeX typing only** — smallest, but leaves out people who don't know LaTeX.
2. **Symbol buttons only** — friendly, but slow for people who do know LaTeX and awkward for inline math.
3. **Both: `$…$` typing plus a Math box with symbol buttons** — chosen by the user. Covers both groups; the buttons only write LaTeX, so there is one storage format.

## Decided how (my calls, stated to the user)

- **Library:** KaTeX, a copy vendored into the repo (`vendor/katex/`: `katex.min.js`, `katex.min.css`, `fonts/`), loaded locally so math works offline. KaTeX's licence (MIT) file is kept beside it.
- **Storage:** inline math is stored as `<span data-math="LaTeX">LaTeX</span>`; display math as `<div data-math-display="LaTeX">LaTeX</div>`. The sanitiser allows exactly these, keeps only the `data-math`/`data-math-display` attribute, and replaces the element's content with the source text, so rendered output never enters storage. On load the editor hydrates them into rendered islands; on save it serialises them back.

## Left to the builder

- Exact symbol list and button labels within the ~12 + Greek set above.
- How inline math editing opens (small popover vs in-place source); either must be keyboard reachable, Escape cancels, Enter confirms.
- Escaping rule for a literal dollar sign (e.g. `\$` or a price like "$5 and $10" not turning into math — a sensible rule: no conversion when the opening `$` is followed by a space or the closing `$` is preceded by a space, or when the content is only a number).
- KaTeX options: `throwOnError: false` is fine as long as errors still show the source and message; `trust: false`; `maxSize`/`maxExpand` limits kept at safe values.
