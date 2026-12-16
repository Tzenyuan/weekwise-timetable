// Math inside the note editor (DOM). Math is rendered by KaTeX into non-editable islands
// and stored as LaTeX source only: <span data-math> inline, <div data-math-display> on its own line.
import { findInlineMath } from "./mathtext.js";

const KATEX_OPTIONS = { throwOnError: true, trust: false, strict: "ignore", maxSize: 20, maxExpand: 200 };
let notifyChange = () => {};
let editor = null; // the open inline editor: { island, panel, input, preview, original }

export function renderMath(target, latex, display) {
  target.classList.remove("math-error", "math-pending");
  target.removeAttribute("title");
  if (!window.katex) {
    // KaTeX didn't load: keep the LaTeX readable rather than showing nothing.
    target.classList.add("math-pending");
    target.textContent = latex;
    return;
  }
  try {
    window.katex.render(latex, target, { ...KATEX_OPTIONS, displayMode: display });
  } catch (error) {
    target.classList.add("math-error");
    target.textContent = latex;
    target.title = String(error.message || error).replace(/^KaTeX parse error: /, "");
  }
}

function createInlineMath(latex) {
  const island = document.createElement("span");
  island.className = "math-inline";
  island.contentEditable = "false";
  island.dataset.math = latex;
  island.tabIndex = 0;
  island.setAttribute("role", "button");
  island.setAttribute("aria-label", `Math: ${latex}. Press Enter to edit.`);
  renderMath(island, latex, false);
  return island;
}

function setInlineLatex(island, latex) {
  island.dataset.math = latex;
  island.setAttribute("aria-label", `Math: ${latex}. Press Enter to edit.`);
  renderMath(island, latex, false);
}

export function hydrateMath(root) {
  root.querySelectorAll("span[data-math]:not(.math-inline)").forEach(span => {
    span.replaceWith(createInlineMath(span.dataset.math));
  });
}

// Turns rendered islands in a copy of the editor back into the stored LaTeX form.
export function serializeMath(clone) {
  clone.querySelectorAll(".math-inline").forEach(island => {
    const span = document.createElement("span");
    span.setAttribute("data-math", island.dataset.math);
    span.textContent = island.dataset.math;
    island.replaceWith(span);
  });
}

function caretAfter(node) {
  const range = document.createRange();
  range.setStartAfter(node);
  range.collapse(true);
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
}

function convertTypedInlineMath(root) {
  const selection = window.getSelection();
  if (!selection.rangeCount || !selection.isCollapsed) return;
  const node = selection.anchorNode;
  if (node?.nodeType !== Node.TEXT_NODE || !root.contains(node)) return;
  if (node.parentElement.closest(".code-block, .math-inline, .math-block, code, pre")) return;
  const offset = selection.anchorOffset;
  const found = findInlineMath(node.data.slice(0, offset));
  if (!found) return;
  const after = node.splitText(offset);
  node.data = node.data.slice(0, found.start);
  const island = createInlineMath(found.latex);
  after.before(island);
  // A following text node keeps the caret on the line after the island. The zero-width
  // space that holds it open is never saved (the sanitiser drops it).
  if (!after.data) after.data = "\u200b";
  const range = document.createRange();
  range.setStart(after, after.data === "\u200b" ? 1 : 0);
  range.collapse(true);
  selection.removeAllRanges();
  selection.addRange(range);
  notifyChange();
}

function closeInlineEditor(save) {
  if (!editor) return;
  const { island, panel, input, original } = editor;
  editor = null;
  panel.remove();
  const latex = save ? input.value.trim() : original;
  if (!island.isConnected) return;
  if (!latex) {
    const parent = island.parentNode;
    const next = island.nextSibling;
    island.remove();
    parent.normalize?.();
    const root = parent.closest?.(".note-editor") || parent;
    root.focus();
    if (next?.isConnected) {
      const range = document.createRange();
      range.setStartBefore(next);
      range.collapse(true);
      window.getSelection().removeAllRanges();
      window.getSelection().addRange(range);
    }
    notifyChange();
    return;
  }
  if (latex !== island.dataset.math) {
    setInlineLatex(island, latex);
    notifyChange();
  } else if (!save) {
    setInlineLatex(island, original);
  }
  island.focus();
}

function openInlineEditor(island) {
  if (editor) closeInlineEditor(true);
  const panel = document.createElement("div");
  panel.className = "math-edit";
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", "Edit math");
  const input = document.createElement("input");
  input.type = "text";
  input.className = "math-edit-input";
  input.value = island.dataset.math;
  input.setAttribute("aria-label", "LaTeX");
  input.spellcheck = false;
  input.autocomplete = "off";
  const preview = document.createElement("div");
  preview.className = "math-edit-preview";
  preview.setAttribute("aria-live", "polite");
  const hint = document.createElement("p");
  hint.className = "math-edit-hint";
  hint.textContent = "Enter to save · Esc to cancel · empty to remove";
  panel.append(input, preview, hint);
  document.body.appendChild(panel);
  const rect = island.getBoundingClientRect();
  const width = Math.min(360, window.innerWidth - 24);
  panel.style.width = `${width}px`;
  panel.style.left = `${Math.max(12, Math.min(rect.left, window.innerWidth - width - 12))}px`;
  panel.style.top = `${rect.bottom + 8}px`;
  editor = { island, panel, input, preview, original: island.dataset.math };
  const update = () => renderMath(preview, input.value.trim() || " ", false);
  update();
  input.addEventListener("input", update);
  input.addEventListener("keydown", event => {
    if (event.key === "Enter") { event.preventDefault(); closeInlineEditor(true); }
    else if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); closeInlineEditor(false); }
  });
  input.addEventListener("blur", () => setTimeout(() => {
    if (editor?.input === input && !panel.contains(document.activeElement)) closeInlineEditor(true);
  }));
  input.focus();
  input.select();
}

export function attachMathEditing(root, { onChange }) {
  notifyChange = onChange;
  root.addEventListener("input", event => {
    if (event.isComposing || event.inputType !== "insertText" || !event.data?.endsWith("$")) return;
    convertTypedInlineMath(root);
  });
  root.addEventListener("click", event => {
    const island = event.target.closest?.(".math-inline");
    if (island && root.contains(island)) { event.preventDefault(); openInlineEditor(island); }
  });
  root.addEventListener("keydown", event => {
    const island = event.target.closest?.(".math-inline");
    if (!island) return;
    if (event.key === "Enter" || event.key === " ") { event.preventDefault(); openInlineEditor(island); }
    else if (event.key === "Backspace" || event.key === "Delete") {
      event.preventDefault();
      const previous = island.previousSibling;
      island.remove();
      root.focus();
      if (previous?.isConnected) caretAfter(previous);
      notifyChange();
    } else if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      event.preventDefault();
      root.focus();
      const range = document.createRange();
      if (event.key === "ArrowRight") range.setStartAfter(island); else range.setStartBefore(island);
      range.collapse(true);
      window.getSelection().removeAllRanges();
      window.getSelection().addRange(range);
    }
  });
  window.addEventListener("resize", () => closeInlineEditor(true));
  document.addEventListener("scroll", event => {
    if (editor && !editor.panel.contains(event.target)) closeInlineEditor(true);
  }, true);
}
