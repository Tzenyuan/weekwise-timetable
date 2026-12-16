// Code blocks inside the note editor (DOM). A block is an island (contenteditable=false)
// holding a language bar and an editable <pre>. It is stored as <pre data-language="...">plain code</pre>.
import { codeLanguages, highlightCode } from "./highlight.js";
import { sanitizeNoteHtml } from "./editor.js";
import { serializeMath, insertPlainText } from "./mathblocks.js";

let lastCodeLanguage = "python";
let notifyChange = () => {};

function codeTextOf(pre) {
  return pre.textContent.replace(/\n$/, "");
}
function textOffsetIn(element, container, offset) {
  const range = document.createRange();
  range.selectNodeContents(element);
  range.setEnd(container, offset);
  return range.toString().length;
}
function codeSelectionIn(pre) {
  const selection = window.getSelection();
  if (!selection.rangeCount) return null;
  const range = selection.getRangeAt(0);
  if (!pre.contains(range.startContainer) || !pre.contains(range.endContainer)) return null;
  const length = codeTextOf(pre).length;
  return {
    start: Math.min(textOffsetIn(pre, range.startContainer, range.startOffset), length),
    end: Math.min(textOffsetIn(pre, range.endContainer, range.endOffset), length)
  };
}
function placeCaret(element, offset) {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  let remaining = offset;
  let node;
  let placed = false;
  while ((node = walker.nextNode())) {
    if (remaining <= node.length) { range.setStart(node, remaining); placed = true; break; }
    remaining -= node.length;
  }
  if (!placed) { range.selectNodeContents(element); range.collapse(false); }
  range.collapse(true);
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
}
function renderCode(pre, code, caret = null) {
  const language = pre.closest(".code-block")?.dataset.language || "plaintext";
  // The trailing newline keeps an empty last line visible and is never part of the code.
  pre.innerHTML = highlightCode(code, language) + "\n";
  if (caret !== null) placeCaret(pre, caret);
}
function createCodeBlock(language, code) {
  const block = document.createElement("div");
  block.className = "code-block";
  block.contentEditable = "false";
  block.dataset.language = language;
  const bar = document.createElement("div");
  bar.className = "code-block-bar";
  const select = document.createElement("select");
  select.className = "code-block-language";
  select.setAttribute("aria-label", "Code language");
  Object.entries(codeLanguages).forEach(([id, definition]) => select.add(new Option(definition.label, id, false, id === language)));
  const copy = document.createElement("button");
  copy.type = "button";
  copy.className = "code-block-copy";
  copy.textContent = "Copy";
  bar.append(select, copy);
  const pre = document.createElement("pre");
  pre.className = "code-block-code";
  pre.contentEditable = "true";
  pre.spellcheck = false;
  pre.setAttribute("role", "textbox");
  pre.setAttribute("aria-multiline", "true");
  pre.setAttribute("aria-label", `${codeLanguages[language].label} code`);
  block.append(bar, pre);
  renderCode(pre, code);
  return block;
}
export function hydrateCodeBlocks(root) {
  root.querySelectorAll("pre").forEach(pre => {
    if (pre.closest(".code-block")) return;
    const language = Object.hasOwn(codeLanguages, pre.dataset.language) ? pre.dataset.language : "plaintext";
    pre.replaceWith(createCodeBlock(language, pre.textContent.replace(/\n$/, "")));
  });
}
export function serializeEditorHtml(root) {
  const clone = root.cloneNode(true);
  clone.querySelectorAll(".code-block").forEach(block => {
    const pre = document.createElement("pre");
    pre.dataset.language = block.dataset.language;
    pre.textContent = codeTextOf(block.querySelector(".code-block-code"));
    block.replaceWith(pre);
  });
  serializeMath(clone);
  return sanitizeNoteHtml(clone.innerHTML);
}
function insertCodeText(pre, text) {
  const selection = codeSelectionIn(pre);
  if (!selection) return;
  const code = codeTextOf(pre);
  renderCode(pre, code.slice(0, selection.start) + text + code.slice(selection.end), selection.start + text.length);
  notifyChange();
}
const codeBracketPairs = { "{": "}", "(": ")", "[": "]" };
function autoCloses(block, event) {
  // Every language except plain text closes brackets automatically.
  return block.dataset.language !== "plaintext" && !event.ctrlKey && !event.altKey && !event.metaKey;
}
function replaceCode(pre, code, start, end, text, caret) {
  renderCode(pre, code.slice(0, start) + text + code.slice(end), caret);
  notifyChange();
}
function createEmptyParagraph() {
  const paragraph = document.createElement("p");
  paragraph.appendChild(document.createElement("br"));
  return paragraph;
}
function moveCaretAfterCodeBlock(root, block) {
  let next = block.nextElementSibling;
  if (!next || next.classList.contains("code-block")) {
    next = createEmptyParagraph();
    block.after(next);
  }
  root.focus();
  const range = document.createRange();
  range.setStart(next, 0);
  range.collapse(true);
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
}
export function selectionIsInCode() {
  const node = window.getSelection().anchorNode;
  const element = node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement;
  return Boolean(element?.closest(".code-block"));
}
export function insertCodeBlock(root) {
  const selection = window.getSelection();
  const anchor = selection.rangeCount && root.contains(selection.anchorNode) ? selection.anchorNode : null;
  if (selectionIsInCode()) return;
  const selectedText = anchor ? selection.toString() : "";
  let topLevel = anchor === root ? root.childNodes[selection.anchorOffset - 1] || null : anchor;
  while (topLevel && topLevel.parentNode !== root) topLevel = topLevel.parentNode;
  if (selectedText) selection.deleteFromDocument();
  const block = createCodeBlock(lastCodeLanguage, selectedText);
  const emptyLine = topLevel?.nodeType === Node.ELEMENT_NODE && !topLevel.textContent.trim() && !topLevel.matches(".code-block");
  if (emptyLine) topLevel.replaceWith(block);
  else if (topLevel) topLevel.after(block);
  else root.append(block);
  if (!block.nextElementSibling) block.after(createEmptyParagraph());
  const pre = block.querySelector(".code-block-code");
  pre.focus();
  placeCaret(pre, codeTextOf(pre).length);
  notifyChange();
}

export function attachCodeBlockEditing(root, { onChange, showToast }) {
  notifyChange = onChange;
  root.addEventListener("paste", event => {
    event.preventDefault();
    const text = (event.clipboardData?.getData("text/plain") || "").replace(/\r\n?/g, "\n");
    const pre = event.target.closest?.(".code-block-code");
    if (pre) insertCodeText(pre, text);
    else if (event.target.closest?.(".math-block-input")) document.execCommand("insertText", false, text);
    else insertPlainText(root, text);
  });
  // Re-colour code as it is typed, keeping the caret where it was.
  root.addEventListener("input", event => {
    const pre = event.target.closest?.(".code-block-code");
    if (!pre || event.isComposing) return;
    const selection = codeSelectionIn(pre);
    renderCode(pre, codeTextOf(pre), selection ? selection.end : null);
  });
  root.addEventListener("compositionend", event => {
    const pre = event.target.closest?.(".code-block-code");
    if (!pre) return;
    const selection = codeSelectionIn(pre);
    renderCode(pre, codeTextOf(pre), selection ? selection.end : null);
    notifyChange();
  });
  root.addEventListener("keydown", event => {
    const pre = event.target.closest?.(".code-block-code");
    if (!pre && (event.key === "Backspace" || event.key === "Delete")) {
      // Stop the browser from deleting a whole code block when backspacing into it.
      const selection = window.getSelection();
      if (!selection.rangeCount || !selection.isCollapsed) return;
      const range = selection.getRangeAt(0);
      let line = range.startContainer;
      while (line && line.parentNode !== root) line = line.parentNode;
      if (!line || line.nodeType !== Node.ELEMENT_NODE) return;
      const beforeCaret = textOffsetIn(line, range.startContainer, range.startOffset);
      const neighbour = event.key === "Backspace" ? line.previousElementSibling : line.nextElementSibling;
      const atEdge = event.key === "Backspace" ? beforeCaret === 0 : beforeCaret >= line.textContent.length;
      if (atEdge && neighbour?.classList.contains("code-block")) {
        event.preventDefault();
        if (event.key === "Backspace" && !line.textContent.trim()) line.remove();
        const target = neighbour.querySelector(".code-block-code");
        target.focus();
        placeCaret(target, event.key === "Backspace" ? codeTextOf(target).length : 0);
        notifyChange();
      }
      return;
    }
    if (!pre || event.isComposing) return;
    const block = pre.closest(".code-block");
    const selection = codeSelectionIn(pre);
    const code = codeTextOf(pre);
    if (event.key === "Tab" && !event.shiftKey) {
      event.preventDefault();
      insertCodeText(pre, "    ");
    } else if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      moveCaretAfterCodeBlock(root, block);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const caret = selection ? selection.start : code.length;
      const lineStart = code.lastIndexOf("\n", caret - 1) + 1;
      const indent = code.slice(lineStart).match(/^[ \t]*/)[0];
      const opensBlock = /[:{[(]\s*$/.test(code.slice(lineStart, caret));
      const end = selection ? selection.end : caret;
      if (selection && selection.start === end && codeBracketPairs[code[caret - 1]] === code[caret]) {
        // Enter between a pair like {} puts the closer on its own line with the caret indented inside.
        const inner = "\n" + indent + "    ";
        replaceCode(pre, code, caret, caret, inner + "\n" + indent, caret + inner.length);
      } else {
        insertCodeText(pre, "\n" + indent + (opensBlock ? "    " : ""));
      }
    } else if (autoCloses(block, event) && selection && codeBracketPairs[event.key]) {
      // Typing an opening bracket adds its closer. With code selected, the selection is wrapped.
      const { start, end } = selection;
      const closer = codeBracketPairs[event.key];
      if (start !== end) {
        event.preventDefault();
        replaceCode(pre, code, start, end, event.key + code.slice(start, end) + closer, end + 2);
      } else if (/^(?:\s|[)\]};,]|$)/.test(code.slice(start, start + 1))) {
        event.preventDefault();
        replaceCode(pre, code, start, start, event.key + closer, start + 1);
      }
    } else if (["}", "]", ")"].includes(event.key) && selection && selection.start === selection.end) {
      if (autoCloses(block, event) && code[selection.start] === event.key) {
        // The closer is already there (added automatically), so step over it instead of doubling it.
        event.preventDefault();
        placeCaret(pre, selection.start + 1);
        return;
      }
      // A closing bracket typed on a blank, indented line drops back one level.
      const lineStart = code.lastIndexOf("\n", selection.start - 1) + 1;
      const beforeCaret = code.slice(lineStart, selection.start);
      if (beforeCaret.length >= 4 && /^ +$/.test(beforeCaret)) {
        event.preventDefault();
        const next = code.slice(0, selection.start - 4) + event.key + code.slice(selection.start);
        renderCode(pre, next, selection.start - 3);
        notifyChange();
      }
    } else if (event.key === "ArrowDown" && selection && selection.start === selection.end && selection.end >= code.length) {
      event.preventDefault();
      moveCaretAfterCodeBlock(root, block);
    } else if (event.key === "Backspace" && !code) {
      event.preventDefault();
      const paragraph = createEmptyParagraph();
      block.replaceWith(paragraph);
      root.focus();
      const range = document.createRange();
      range.setStart(paragraph, 0);
      range.collapse(true);
      window.getSelection().removeAllRanges();
      window.getSelection().addRange(range);
      notifyChange();
    } else if ((event.key === "Backspace" || event.key === "Delete") && selection && !event.ctrlKey && !event.altKey && !event.metaKey) {
      // Deleting is done here so the browser never removes the block's hidden end-of-code newline.
      event.preventDefault();
      let { start, end } = selection;
      if (start === end) {
        if (event.key === "Backspace") {
          // Backspace inside an empty pair like {} removes both brackets.
          if (codeBracketPairs[code[start - 1]] && codeBracketPairs[code[start - 1]] === code[start]) end += 1;
          start = Math.max(0, start - 1);
        } else end = Math.min(code.length, end + 1);
      }
      renderCode(pre, code.slice(0, start) + code.slice(end), start);
      notifyChange();
    }
  });
  // Keep the caret inside the code itself, never after the hidden end-of-code newline.
  document.addEventListener("selectionchange", () => {
    const selection = window.getSelection();
    if (!selection.rangeCount || !selection.isCollapsed) return;
    const node = selection.anchorNode;
    const pre = (node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement)?.closest(".code-block-code");
    if (!pre) return;
    const length = codeTextOf(pre).length;
    if (textOffsetIn(pre, node, selection.anchorOffset) > length) placeCaret(pre, length);
  });
  root.addEventListener("change", event => {
    if (!event.target.matches(".code-block-language")) return;
    const block = event.target.closest(".code-block");
    const pre = block.querySelector(".code-block-code");
    block.dataset.language = event.target.value;
    lastCodeLanguage = event.target.value;
    pre.setAttribute("aria-label", `${codeLanguages[event.target.value].label} code`);
    renderCode(pre, codeTextOf(pre));
    notifyChange();
  });
  root.addEventListener("click", event => {
    const copyButton = event.target.closest?.(".code-block-copy");
    if (!copyButton) return;
    const code = codeTextOf(copyButton.closest(".code-block").querySelector(".code-block-code"));
    navigator.clipboard.writeText(code)
      .then(() => showToast("Code copied"))
      .catch(() => showToast("Couldn't copy. Select the code and press Ctrl+C."));
  });
}
