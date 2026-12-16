// Notes: the single note editor, autosave, downloads and cross-tab updates.
import { sanitizeNoteHtml, markdownToSafeHtml, htmlToMarkdown } from "./editor.js";
import { hydrateCodeBlocks, serializeEditorHtml, attachCodeBlockEditing, insertCodeBlock, selectionIsInCode } from "./codeblocks.js";

const notesStorageKey = "weekwise-notes-v1";

const noteTitleInput = document.getElementById("note-title");
const noteContentInput = document.getElementById("note-content");
const notesSaveStatus = document.getElementById("notes-save-status");
const notesSaveLabel = document.getElementById("notes-save-label");

let showToast;
let noteSaveTimer = null;

function loadNote() {
  try {
    const saved = JSON.parse(localStorage.getItem(notesStorageKey) || "null");
    return {
      title: typeof saved?.title === "string" ? saved.title.slice(0, 80) : "My study notes",
      content: typeof saved?.content === "string" ? saved.content : "",
      format: saved?.format === "rich-html" ? "rich-html" : "markdown"
    };
  } catch (storageError) {
    console.error("Could not load saved notes.", storageError);
    return { title: "My study notes", content: "", format: "rich-html" };
  }
}
function serializeNoteHtml() {
  return serializeEditorHtml(noteContentInput);
}
function setNoteHtml(html) {
  noteContentInput.innerHTML = html;
  hydrateCodeBlocks(noteContentInput);
}
function loadNoteIntoEditor() {
  const note = loadNote();
  noteTitleInput.value = note.title;
  setNoteHtml(note.format === "rich-html"
    ? sanitizeNoteHtml(note.content)
    : markdownToSafeHtml(note.content));
}
function noteAsMarkdown() {
  return htmlToMarkdown(serializeNoteHtml());
}
function saveNote() {
  clearTimeout(noteSaveTimer);
  notesSaveStatus.dataset.state = "saving";
  notesSaveLabel.textContent = "Saving…";
  renderNoteWordCount();
  noteSaveTimer = setTimeout(() => {
    try {
      localStorage.setItem(notesStorageKey, JSON.stringify({
        title: noteTitleInput.value,
        content: serializeNoteHtml(),
        format: "rich-html"
      }));
      notesSaveStatus.dataset.state = "saved";
      notesSaveLabel.textContent = "Saved in this browser";
    } catch (storageError) {
      console.error("Could not save your notes.", storageError);
      notesSaveStatus.dataset.state = "error";
      notesSaveLabel.textContent = "Save failed";
    }
  }, 250);
}
function noteAsPlainText() {
  // innerText needs layout, so render the stored form off-screen (no language menus or buttons).
  const box = document.createElement("div");
  box.style.cssText = "position:fixed;left:-10000px;top:0;width:640px;";
  box.innerHTML = serializeNoteHtml();
  document.body.appendChild(box);
  const text = box.innerText;
  box.remove();
  return text;
}
function renderNoteWordCount() {
  const words = noteAsPlainText().trim().match(/\S+/g)?.length || 0;
  document.getElementById("note-word-count").textContent = `${words} word${words === 1 ? "" : "s"}`;
}
function downloadNote(extension) {
  const safeName = noteTitleInput.value.trim()
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "")
    .replace(/\s+/g, "-")
    .replace(/[. ]+$/g, "")
    .slice(0, 80) || "study-notes";
  const content = extension === "md" ? noteAsMarkdown() : noteAsPlainText().replace(/\n{3,}/g, "\n\n").trim();
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${safeName}.${extension}`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast(`Note downloaded as .${extension}`);
}

export function init(context) {
  showToast = context.showToast;
  loadNoteIntoEditor();

  noteTitleInput.addEventListener("input", saveNote);
  noteContentInput.addEventListener("input", saveNote);
  attachCodeBlockEditing(noteContentInput, { onChange: saveNote, showToast });
  document.querySelectorAll(".note-format-button").forEach(button => {
    button.addEventListener("mousedown", event => event.preventDefault());
  });
  document.querySelectorAll(".note-format-button[data-command]").forEach(button => {
    button.addEventListener("click", () => {
      if (selectionIsInCode()) return;
      noteContentInput.focus();
      document.execCommand(button.dataset.command, false, null);
      saveNote();
    });
  });
  document.getElementById("note-code-button").addEventListener("click", () => {
    if (!noteContentInput.contains(window.getSelection().anchorNode)) noteContentInput.focus();
    insertCodeBlock(noteContentInput);
  });
  document.getElementById("download-txt-button").addEventListener("click", () => downloadNote("txt"));
  document.getElementById("download-md-button").addEventListener("click", () => downloadNote("md"));

  window.addEventListener("storage", event => {
    if (event.key !== notesStorageKey) return;
    loadNoteIntoEditor();
    renderNoteWordCount();
  });
  renderNoteWordCount();
}
