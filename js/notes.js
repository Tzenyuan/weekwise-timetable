// Notes: many notes in a side list grouped by course, beside one editor for the open note.
// All saved data goes through the store. User text (titles, course names) uses textContent;
// only sanitised note HTML goes into the editor.
import { sanitizeNoteHtml, htmlToMarkdown } from "./editor.js";
import { hydrateCodeBlocks, serializeEditorHtml, attachCodeBlockEditing, insertCodeBlock, selectionIsInCode } from "./codeblocks.js";
import { hydrateMath, attachMathEditing, insertMathBlock } from "./mathblocks.js";
import { groupNotes, searchNotes, pickOpenNoteId } from "./selectors.js";
import { editedLabel } from "./ui.js";

const NEW_TITLE = "Untitled note";

const $ = id => document.getElementById(id);
const layout = $("notes-layout");
const searchInput = $("notes-search");
const groupsBox = $("notes-groups");
const sideEmpty = $("notes-side-empty");
const openBox = $("notes-open");
const emptyBox = $("notes-empty");
const noteTitleInput = $("note-title");
const noteContentInput = $("note-content");
const courseSelect = $("note-course");
const courseTag = $("note-course-tag");
const editedText = $("note-edited");
const noteMenu = $("note-menu");
const notesSaveStatus = $("notes-save-status");
const notesSaveLabel = $("notes-save-label");

let store;
let showToast = () => {};
let navigate = () => {};
let data = null;
let loadedId = null;     // the note shown in the editor
let loadedStamp = null;  // its updatedAt when loaded or last saved here
let noteSaveTimer = null;
let requestedId = null;  // a note this tab asked to open; the open note is kept per tab

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
const noteById = id => data.notes.find(note => note.id === id) || null;
const courseById = id => data.courses.find(course => course.id === id) || null;
const listOrder = () => groupNotes(data).flatMap(group => group.notes.map(note => note.id));

function setSaveState(state, label) {
  notesSaveStatus.dataset.state = state;
  notesSaveLabel.textContent = label;
}

/* ---------- editor ---------- */
function setNoteHtml(html) {
  noteContentInput.innerHTML = html;
  hydrateCodeBlocks(noteContentInput);
  hydrateMath(noteContentInput);
}
function loadIntoEditor(note) {
  flushSave(); // never drop a pending save
  const switched = loadedId !== note.id;
  loadedId = note.id;
  loadedStamp = note.updatedAt;
  noteTitleInput.value = note.title;
  setNoteHtml(sanitizeNoteHtml(note.content));
  renderNoteWordCount();
  setSaveState("saved", "Saved in this browser");
  // Replay the swap animation when a different note opens (not when this one reloads).
  if (switched) {
    openBox.classList.remove("note-swap");
    void openBox.offsetWidth;
    openBox.classList.add("note-swap");
  }
}
function saveNow() {
  clearTimeout(noteSaveTimer);
  noteSaveTimer = null;
  const id = loadedId;
  if (!id || !noteById(id)) return;
  const title = noteTitleInput.value.trim() || NEW_TITLE;
  const content = serializeEditorHtml(noteContentInput);
  const saved = store.update((draft, { now }) => {
    const note = draft.notes.find(item => item.id === id);
    if (!note) return;
    note.title = title;
    note.content = content;
    note.updatedAt = now().toISOString();
  });
  if (saved) setSaveState("saved", "Saved in this browser");
  else setSaveState("error", "Save failed");
}
// Title and content share one debounced autosave.
function saveNote() {
  if (!loadedId) return;
  clearTimeout(noteSaveTimer);
  setSaveState("saving", "Saving…");
  renderNoteWordCount();
  noteSaveTimer = setTimeout(saveNow, 250);
}
function flushSave() {
  if (noteSaveTimer !== null) saveNow();
}
function noteAsPlainText() {
  // innerText needs layout, so render the stored form off-screen (no language menus or buttons).
  const box = document.createElement("div");
  box.style.cssText = "position:fixed;left:-10000px;top:0;width:640px;";
  box.innerHTML = serializeEditorHtml(noteContentInput);
  document.body.appendChild(box);
  const text = box.innerText;
  box.remove();
  return text;
}
function renderNoteWordCount() {
  const words = noteAsPlainText().trim().match(/\S+/g)?.length || 0;
  $("note-word-count").textContent = `${words} word${words === 1 ? "" : "s"}`;
}
function downloadNote(extension) {
  if (!loadedId) return;
  const safeName = noteTitleInput.value.trim()
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "")
    .replace(/\s+/g, "-")
    .replace(/[. ]+$/g, "")
    .slice(0, 80) || "study-notes";
  const content = extension === "md"
    ? htmlToMarkdown(serializeEditorHtml(noteContentInput))
    : noteAsPlainText().replace(/\n{3,}/g, "\n\n").trim();
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${safeName}.${extension}`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast(`Note downloaded as .${extension}`);
}

/* ---------- open note header ---------- */
function renderOpenMeta(note) {
  const courses = [...data.courses].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
  courseSelect.replaceChildren(new Option("No course", ""), ...courses.map(course => new Option(course.name, course.id)));
  const course = courseById(note.courseId);
  courseSelect.value = course ? course.id : "";
  courseTag.classList.toggle("has-course", Boolean(course));
  if (course) courseTag.style.setProperty("--course-color", course.color);
  else courseTag.style.removeProperty("--course-color");
  const edited = editedLabel(note.updatedAt);
  editedText.textContent = edited ? `Edited ${/^(Today|Yesterday)$/.test(edited) ? edited.toLowerCase() : edited}` : "";
}

/* ---------- side list ---------- */
function renderList() {
  const query = searchInput.value;
  const matches = searchNotes(data.notes, query);
  const groups = groupNotes({ courses: data.courses, notes: matches });
  groupsBox.replaceChildren(...groups.map(group => {
    const box = el("section", "notes-group");
    if (group.course) box.style.setProperty("--course-color", group.course.color);
    else box.classList.add("no-course");
    const head = el("h3", "notes-group-head");
    head.append(el("span", "notes-group-dot"), el("span", "notes-group-name", group.course ? group.course.name : "No course"));
    const items = group.notes.map(note => {
      const item = el("button", "notes-item");
      item.type = "button";
      item.dataset.noteId = note.id;
      if (note.id === loadedId) item.setAttribute("aria-current", "true");
      item.append(el("span", "notes-item-title", note.title || NEW_TITLE), el("span", "notes-item-when", editedLabel(note.updatedAt)));
      item.addEventListener("click", () => openNote(note.id));
      return item;
    });
    box.append(head, ...items);
    return box;
  }));
  const trimmed = query.trim();
  sideEmpty.hidden = matches.length > 0;
  sideEmpty.textContent = !data.notes.length ? "Your notes will show up here." : `No notes match "${trimmed}".`;
}

/* ---------- store sync ---------- */
function sync(next, meta = {}) {
  data = next;
  const fromOtherTab = meta.source === "other-tab";
  // Each tab keeps its own open note; another tab opening a different one doesn't move this tab.
  const targetId = pickOpenNoteId({ requestedId, loadedId, storedOpenId: data.openNoteId, notes: data.notes })
    || listOrder()[0] || null;
  requestedId = null;
  const note = targetId ? noteById(targetId) : null;

  if (!note) {
    flushSave();
    loadedId = null;
    loadedStamp = null;
    openBox.hidden = true;
    emptyBox.hidden = false;
    layout.classList.add("is-empty");
  } else {
    openBox.hidden = false;
    emptyBox.hidden = true;
    layout.classList.remove("is-empty");
    // Reload the editor only when the open note changed, or another tab edited it,
    // so typing in this tab is never overwritten by its own saves. While a save of local
    // typing is pending, keep the local text; that save then wins.
    const editedElsewhere = fromOtherTab && note.updatedAt !== loadedStamp;
    if (note.id !== loadedId || (editedElsewhere && noteSaveTimer === null)) loadIntoEditor(note);
    else if (!editedElsewhere) loadedStamp = note.updatedAt;
    renderOpenMeta(note);
  }
  renderList();
}

function setView(view) {
  layout.dataset.view = view;
}

export function openNote(noteId) {
  flushSave();
  if (noteById(noteId)) {
    requestedId = noteId;
    // Remember it as the starting note for the next page load.
    if (data.openNoteId !== noteId) store.update(draft => { draft.openNoteId = noteId; });
    // Not consumed when nothing was saved (read-only data): show it anyway.
    if (requestedId !== null) sync(store.get(), { source: "local" });
  }
  noteMenu.open = false;
  setView("note");
  navigate("#notes");
}

export function createNote({ courseId = null } = {}) {
  flushSave();
  let id = null;
  store.update((draft, { newId, now }) => {
    id = newId("n");
    requestedId = id;
    const stamp = now().toISOString();
    draft.notes.push({ id, title: NEW_TITLE, content: "", courseId: courseId ?? null, createdAt: stamp, updatedAt: stamp });
    draft.openNoteId = id;
  });
  if (searchInput.value) {
    searchInput.value = "";
    renderList();
  }
  noteMenu.open = false;
  setView("note");
  navigate("#notes");
  noteTitleInput.focus();
  noteTitleInput.select();
  return id;
}

function deleteOpenNote() {
  const note = loadedId ? noteById(loadedId) : null;
  noteMenu.open = false;
  if (!note) return;
  if (!window.confirm(`Delete "${note.title}"? This can't be undone.`)) return;
  clearTimeout(noteSaveTimer);
  noteSaveTimer = null;
  const order = listOrder();
  const index = order.indexOf(note.id);
  const nextId = order[index + 1] ?? order[index - 1] ?? null;
  requestedId = nextId;
  store.update(draft => {
    draft.notes = draft.notes.filter(item => item.id !== note.id);
    draft.openNoteId = nextId;
  });
  requestedId = null;
  showToast("Note deleted");
}

export function init(context) {
  store = context.store;
  showToast = context.showToast;
  navigate = context.navigate || navigate;

  noteTitleInput.addEventListener("input", saveNote);
  noteTitleInput.addEventListener("keydown", event => {
    if (event.key === "Enter") { event.preventDefault(); noteContentInput.focus(); }
  });
  noteTitleInput.addEventListener("blur", () => {
    if (loadedId && !noteTitleInput.value.trim()) noteTitleInput.value = NEW_TITLE;
  });
  noteContentInput.addEventListener("input", saveNote);
  attachCodeBlockEditing(noteContentInput, { onChange: saveNote, showToast });
  attachMathEditing(noteContentInput, { onChange: saveNote });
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
  $("note-code-button").addEventListener("click", () => {
    if (!noteContentInput.contains(window.getSelection().anchorNode)) noteContentInput.focus();
    insertCodeBlock(noteContentInput);
  });
  $("note-math-button").addEventListener("click", () => {
    if (!noteContentInput.contains(window.getSelection().anchorNode)) noteContentInput.focus();
    insertMathBlock(noteContentInput);
  });

  courseSelect.addEventListener("change", () => {
    const id = loadedId;
    const courseId = courseSelect.value || null;
    flushSave();
    store.update(draft => {
      const note = draft.notes.find(item => item.id === id);
      if (note) note.courseId = courseId;
    });
  });

  $("download-txt-button").addEventListener("click", () => { noteMenu.open = false; downloadNote("txt"); });
  $("download-md-button").addEventListener("click", () => { noteMenu.open = false; downloadNote("md"); });
  $("note-delete-button").addEventListener("click", deleteOpenNote);
  document.addEventListener("click", event => {
    if (noteMenu.open && !noteMenu.contains(event.target)) noteMenu.open = false;
  });
  noteMenu.addEventListener("keydown", event => {
    if (event.key === "Escape" && noteMenu.open) {
      noteMenu.open = false;
      noteMenu.querySelector("summary").focus();
    }
  });

  $("notes-new-button").addEventListener("click", () => createNote());
  $("notes-empty-new").addEventListener("click", () => createNote());
  $("notes-back").addEventListener("click", () => {
    flushSave();
    setView("list");
    layout.scrollIntoView({ block: "start" });
  });
  searchInput.addEventListener("input", renderList);

  // Save before the page goes away so the last keystrokes are kept.
  window.addEventListener("pagehide", flushSave);

  sync(store.get(), { source: "init" });
  store.subscribe(sync);
}
