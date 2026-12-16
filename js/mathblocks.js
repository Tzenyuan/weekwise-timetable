// Math inside the note editor (DOM). Math is rendered by KaTeX into non-editable islands
// and stored as LaTeX source only: <span data-math> inline, <div data-math-display> on its own line.
import { findInlineMath, insertTemplate, splitMathMarkdown, displayMathOneLine, MATH_SYMBOLS, GREEK_SYMBOLS } from "./mathtext.js";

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
  root.querySelectorAll("div[data-math-display]:not(.math-block)").forEach(div => {
    div.replaceWith(createMathBlock(div.dataset.mathDisplay));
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
  clone.querySelectorAll(".math-block").forEach(block => {
    // The live LaTeX is kept in data-math-display (a cloned textarea loses its typed value).
    const latex = (block.dataset.mathDisplay || "").trim();
    if (!latex) { block.remove(); return; }
    const div = document.createElement("div");
    div.setAttribute("data-math-display", latex);
    div.textContent = latex;
    block.replaceWith(div);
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

// returnCaret: after Enter or Escape the caret goes back into the note just after the math,
// so typing carries on. When the editor closes because focus moved elsewhere, focus is left alone.
function closeInlineEditor(save, returnCaret = false) {
  if (!editor) return;
  const { island, panel, input, original } = editor;
  editor = null;
  panel.remove();
  const latex = save ? input.value.trim() : original;
  if (!island.isConnected) return;
  const root = island.closest(".note-editor");
  if (!latex) {
    const marker = document.createTextNode("");
    island.replaceWith(marker);
    if (returnCaret && root) { root.focus(); caretAfter(marker); }
    notifyChange();
    return;
  }
  if (latex !== island.dataset.math) {
    setInlineLatex(island, latex);
    notifyChange();
  } else if (!save) {
    setInlineLatex(island, original);
  }
  if (returnCaret && root) { root.focus(); caretAfter(island); }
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
    if (event.key === "Enter") { event.preventDefault(); closeInlineEditor(true, true); }
    else if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); closeInlineEditor(false, true); }
  });
  input.addEventListener("blur", () => setTimeout(() => {
    if (editor?.input === input && !panel.contains(document.activeElement)) closeInlineEditor(true);
  }));
  input.focus();
  input.select();
}

export function attachMathEditing(root, { onChange }) {
  notifyChange = onChange;
  attachMathBlockEditing(root);
  attachMathClipboard(root);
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

// ---- Display math: a box with a LaTeX input, a live preview and symbol buttons ----

function createEmptyParagraph() {
  const paragraph = document.createElement("p");
  paragraph.appendChild(document.createElement("br"));
  return paragraph;
}

function placeCaretIn(root, element, atEnd = false) {
  root.focus();
  const range = document.createRange();
  range.selectNodeContents(element);
  range.collapse(!atEnd);
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
}

function symbolButton(symbol) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "math-symbol";
  button.textContent = symbol.label;
  button.title = symbol.title;
  button.setAttribute("aria-label", symbol.title);
  button.dataset.template = symbol.template;
  return button;
}

function createMathBlock(latex) {
  const block = document.createElement("div");
  block.className = "math-block";
  block.contentEditable = "false";
  block.dataset.mathDisplay = latex;
  const preview = document.createElement("div");
  preview.className = "math-block-preview";
  preview.tabIndex = 0;
  preview.setAttribute("role", "button");
  preview.setAttribute("aria-label", "Equation. Press Enter to edit.");
  const panel = document.createElement("div");
  panel.className = "math-block-editor";
  const input = document.createElement("textarea");
  input.className = "math-block-input";
  input.rows = 2;
  input.spellcheck = false;
  input.value = latex;
  input.placeholder = "Type LaTeX, e.g. \\frac{a}{b}";
  input.setAttribute("aria-label", "Equation in LaTeX");
  const symbols = document.createElement("div");
  symbols.className = "math-symbols";
  symbols.setAttribute("role", "toolbar");
  symbols.setAttribute("aria-label", "Math symbols");
  MATH_SYMBOLS.forEach(symbol => symbols.appendChild(symbolButton(symbol)));
  const greekToggle = document.createElement("button");
  greekToggle.type = "button";
  greekToggle.className = "math-symbol math-greek-toggle";
  greekToggle.textContent = "αβ";
  greekToggle.title = "Greek letters";
  greekToggle.setAttribute("aria-label", "Greek letters");
  greekToggle.setAttribute("aria-expanded", "false");
  symbols.appendChild(greekToggle);
  const greek = document.createElement("div");
  greek.className = "math-symbols math-greek";
  greek.hidden = true;
  greek.setAttribute("role", "toolbar");
  greek.setAttribute("aria-label", "Greek letters");
  GREEK_SYMBOLS.forEach(symbol => greek.appendChild(symbolButton(symbol)));
  const foot = document.createElement("div");
  foot.className = "math-block-foot";
  const hint = document.createElement("span");
  hint.textContent = "Tab: next box · Enter: done · Shift+Enter: new line";
  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "math-block-remove";
  remove.textContent = "Remove";
  remove.setAttribute("aria-label", "Remove math block");
  foot.append(hint, remove);
  panel.append(input, symbols, greek, foot);
  block.append(preview, panel);
  renderBlockPreview(block);
  return block;
}

function renderBlockPreview(block) {
  const preview = block.querySelector(".math-block-preview");
  const latex = block.querySelector(".math-block-input").value.trim();
  block.dataset.mathDisplay = latex;
  if (!latex) {
    preview.classList.remove("math-error", "math-pending");
    preview.removeAttribute("title");
    preview.textContent = "Empty equation";
    preview.classList.add("math-block-empty");
    return;
  }
  preview.classList.remove("math-block-empty");
  renderMath(preview, latex, true);
  if (preview.classList.contains("math-error")) {
    const message = document.createElement("span");
    message.className = "math-error-message";
    message.textContent = preview.title;
    preview.appendChild(message);
  }
}

function openBlock(block, caretAtEnd = true) {
  block.classList.add("is-editing");
  const input = block.querySelector(".math-block-input");
  input.focus();
  const end = caretAtEnd ? input.value.length : 0;
  input.setSelectionRange(end, end);
}

function leaveBlock(root, block, where) {
  // where: "after" puts the caret on the line after; "preview" keeps focus on the equation.
  block.classList.remove("is-editing");
  if (!block.dataset.mathDisplay) {
    removeBlock(root, block);
    return;
  }
  if (where === "preview") { block.querySelector(".math-block-preview").focus(); return; }
  let next = block.nextElementSibling;
  if (!next || next.matches(".code-block, .math-block")) {
    next = createEmptyParagraph();
    block.after(next);
  }
  placeCaretIn(root, next);
}

function removeBlock(root, block) {
  const paragraph = createEmptyParagraph();
  const neighbour = block.nextElementSibling;
  if (neighbour && !neighbour.textContent.trim() && !neighbour.matches(".code-block, .math-block")) block.remove();
  else block.replaceWith(paragraph);
  placeCaretIn(root, neighbour?.isConnected ? neighbour : paragraph);
  notifyChange();
}

export function insertMathBlock(root) {
  const selection = window.getSelection();
  const anchor = selection.rangeCount && root.contains(selection.anchorNode) ? selection.anchorNode : null;
  const anchorElement = anchor?.nodeType === Node.ELEMENT_NODE ? anchor : anchor?.parentElement;
  if (anchorElement?.closest(".code-block, .math-block")) return;
  const selectedText = anchor ? selection.toString().trim() : "";
  let topLevel = anchor === root ? root.childNodes[selection.anchorOffset - 1] || null : anchor;
  while (topLevel && topLevel.parentNode !== root) topLevel = topLevel.parentNode;
  if (selectedText) selection.deleteFromDocument();
  const block = createMathBlock(selectedText);
  const emptyLine = topLevel?.nodeType === Node.ELEMENT_NODE && !topLevel.textContent.trim() && !topLevel.matches(".code-block, .math-block");
  if (emptyLine) topLevel.replaceWith(block);
  else if (topLevel) topLevel.after(block);
  else root.append(block);
  if (!block.nextElementSibling) block.after(createEmptyParagraph());
  openBlock(block);
  notifyChange();
}

function attachMathBlockEditing(root) {
  root.addEventListener("input", event => {
    const block = event.target.closest?.(".math-block");
    if (!block || !event.target.matches(".math-block-input")) return;
    renderBlockPreview(block);
  });
  root.addEventListener("mousedown", event => {
    // Keep focus in the LaTeX box while a button in the box is clicked (Safari never focuses
    // buttons, so without this the box would close before the click lands).
    if (event.target.closest?.(".math-block-editor button")) event.preventDefault();
  });
  root.addEventListener("click", event => {
    const block = event.target.closest?.(".math-block");
    if (!block || !root.contains(block)) return;
    const symbol = event.target.closest(".math-symbol");
    if (event.target.closest(".math-block-remove")) { removeBlock(root, block); return; }
    if (symbol?.classList.contains("math-greek-toggle")) {
      const greek = block.querySelector(".math-greek");
      greek.hidden = !greek.hidden;
      symbol.setAttribute("aria-expanded", String(!greek.hidden));
      block.querySelector(".math-block-input").focus();
      return;
    }
    if (symbol) {
      const input = block.querySelector(".math-block-input");
      const { text, caret } = insertTemplate(input.value, input.selectionStart, input.selectionEnd, symbol.dataset.template);
      input.value = text;
      input.focus();
      input.setSelectionRange(caret, caret);
      renderBlockPreview(block);
      notifyChange();
      return;
    }
    if (event.target.closest(".math-block-preview")) openBlock(block);
  });
  root.addEventListener("keydown", event => {
    const block = event.target.closest?.(".math-block");
    if (block) {
      if (event.target.matches(".math-block-preview") && (event.key === "Enter" || event.key === " ")) {
        event.preventDefault();
        openBlock(block);
      } else if (event.target.matches(".math-block-input") && !event.isComposing) {
        const input = event.target;
        const atEnd = input.selectionStart === input.value.length && input.selectionEnd === input.value.length;
        if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); leaveBlock(root, block, "after"); notifyChange(); }
        else if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); leaveBlock(root, block, "preview"); notifyChange(); }
        else if (event.key === "ArrowDown" && atEnd) { event.preventDefault(); leaveBlock(root, block, "after"); notifyChange(); }
        else if (event.key === "Backspace" && !input.value) { event.preventDefault(); removeBlock(root, block); }
        else if (event.key === "Tab" && !event.shiftKey) {
          // Tab jumps to the next empty {} slot, e.g. from a fraction's top to its bottom.
          const slot = input.value.indexOf("{}", input.selectionEnd);
          if (slot >= 0) { event.preventDefault(); input.setSelectionRange(slot + 1, slot + 1); }
        }
      }
      return;
    }
    if (event.key !== "Backspace" && event.key !== "Delete") return;
    // Backspacing into an equation opens it instead of letting the browser delete it whole.
    const selection = window.getSelection();
    if (!selection.rangeCount || !selection.isCollapsed) return;
    const range = selection.getRangeAt(0);
    let line = range.startContainer;
    while (line && line.parentNode !== root) line = line.parentNode;
    if (!line || line.nodeType !== Node.ELEMENT_NODE) return;
    const probe = document.createRange();
    probe.selectNodeContents(line);
    probe.setEnd(range.startContainer, range.startOffset);
    const beforeCaret = probe.toString().length;
    const neighbour = event.key === "Backspace" ? line.previousElementSibling : line.nextElementSibling;
    const atEdge = event.key === "Backspace" ? beforeCaret === 0 : beforeCaret >= line.textContent.length;
    if (atEdge && neighbour?.classList.contains("math-block")) {
      event.preventDefault();
      if (event.key === "Backspace" && !line.textContent.trim()) line.remove();
      openBlock(neighbour, event.key === "Backspace");
      notifyChange();
    }
  });
  root.addEventListener("focusout", event => {
    const block = event.target.closest?.(".math-block");
    if (!block) return;
    setTimeout(() => {
      if (block.isConnected && !block.contains(document.activeElement) && block.classList.contains("is-editing")) {
        block.classList.remove("is-editing");
        if (!block.dataset.mathDisplay) { block.remove(); notifyChange(); }
      }
    });
  });
}

// ---- Copy, cut and paste keep math as LaTeX ($…$ and $$…$$) instead of KaTeX's rendered text ----

function selectionTextWithMath(range) {
  const box = document.createElement("div");
  box.appendChild(range.cloneContents());
  if (!box.querySelector(".math-inline, .math-block")) return null;
  serializeMath(box);
  box.querySelectorAll("span[data-math]").forEach(span => span.replaceWith(`$${span.dataset.math}$`));
  box.querySelectorAll("div[data-math-display]").forEach(div => {
    const line = document.createElement("div");
    line.textContent = `$$${div.dataset.mathDisplay}$$`;
    div.replaceWith(line);
  });
  // innerText needs layout to turn blocks into line breaks, so measure it off-screen.
  box.style.cssText = "position:fixed;left:-10000px;top:0;width:640px;";
  document.body.appendChild(box);
  const text = box.innerText.replace(/​/g, "");
  box.remove();
  return text;
}

function attachMathClipboard(root) {
  const handle = event => {
    const selection = window.getSelection();
    if (!selection.rangeCount || selection.isCollapsed) return;
    const range = selection.getRangeAt(0);
    if (!root.contains(range.commonAncestorContainer)) return;
    const text = selectionTextWithMath(range);
    if (text === null) return;
    event.preventDefault();
    event.clipboardData.setData("text/plain", text);
    if (event.type === "cut") {
      selection.deleteFromDocument();
      notifyChange();
    }
  };
  root.addEventListener("copy", handle);
  root.addEventListener("cut", handle);
}

// Pasted plain text: every $…$ pair (and a $$…$$ line) becomes math; the rest goes in as typed text.
export function insertPlainText(root, text) {
  if (!text.includes("$")) { document.execCommand("insertText", false, text); return; }
  const insertNode = node => {
    const selection = window.getSelection();
    if (!selection.rangeCount) return;
    const range = selection.getRangeAt(0);
    range.deleteContents();
    const holder = document.createTextNode("​");
    range.insertNode(holder);
    range.insertNode(node);
    const caret = document.createRange();
    caret.setStart(holder, 1);
    caret.collapse(true);
    selection.removeAllRanges();
    selection.addRange(caret);
  };
  text.split("\n").forEach((line, index) => {
    if (index > 0) document.execCommand("insertText", false, "\n");
    const display = displayMathOneLine(line);
    if (display) { insertNode(createInlineMath(display)); return; }
    splitMathMarkdown(line).forEach(part => {
      if (part.type === "math") insertNode(createInlineMath(part.value));
      else if (part.value) document.execCommand("insertText", false, part.value);
    });
  });
  notifyChange();
}
