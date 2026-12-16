// "This week" planner board on the Today tab: rendering and input only.
// Rules live in store.js (work days) and selectors.js (what the board shows).
// All user text goes in through textContent.
import { parseLocalDate, formatTime } from "./ui.js";
import { addWorkDay, removeWorkDay, moveWorkDay, unplanPast, setTodoDone } from "./store.js";
import { boardStartWeek, boardWeek, deadlineLabel, addDays, boardDayLabel, boardHeading, planTargets } from "./selectors.js";

const WEEKENDS_KEY = "weekwise-weekends-v1";
const DRAG_TYPE = "application/x-weekwise-todo";
const SHORT_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const REFUSALS = {
  past: "That day has passed.",
  "after-deadline": "That's after the deadline.",
  "already-planned": "Already planned that day.",
  done: "That to-do is already done.",
  "not-found": "That to-do no longer exists.",
  "not-planned": "That day is no longer planned.",
  "invalid-date": "Could not plan that day.",
};
const $ = id => document.getElementById(id);

let ctx = null;           // { store, showToast, readPreference, navigate, requestRender, todayKey }
let weekOffset = 0;       // weeks from the board's home week
let lastToday = null;     // a new date resets the shown week
let picked = null;        // { todoId, fromDate|null } chosen by tap or keyboard
let dragging = null;      // { todoId, fromDate|null } during a mouse drag
let openMenu = null;      // card key of the open to-do menu
let openSub = false;      // "Plan another day" list open inside it
let focusRequest = null;  // focus key to move to after the next redraw
let courseSignature = "";
let view = { todos: new Map(), dates: [], today: "" }; // what the last draw showed

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
function button(className, text, focusKey) {
  const node = el("button", className, text);
  node.type = "button";
  if (focusKey) node.dataset.focusKey = focusKey;
  return node;
}
const cardKey = (todoId, date) => `${todoId}:${date || "tray"}`;
const shortDay = date => SHORT_DAYS[(parseLocalDate(date).getDay() + 6) % 7];
const weekendsOn = () => ctx.readPreference(WEEKENDS_KEY) === "true";

// ---- changes ----

// Runs one store function in an update and reports the result. Returns true when it saved and worked.
function change(fn, okMessage, focusKey, okAction) {
  let result = null;
  const saved = ctx.store.update(draft => { result = fn(draft); });
  if (saved === false) {
    // A failed write already toasts through main.js; a read-only store notifies nothing.
    if (ctx.store.isReadOnly()) ctx.showToast("Could not save that change.");
    ctx.requestRender();
    return false;
  }
  if (result && result.ok === false) {
    ctx.showToast(REFUSALS[result.error] ?? "Could not save that change.");
    ctx.requestRender();
    return false;
  }
  if (focusKey) focusRequest = focusKey;
  if (okMessage) ctx.showToast(okMessage, okAction);
  ctx.requestRender();
  return true;
}

// Places a to-do from the tray (fromDate null) or a day onto a date or "tray".
function place(todoId, fromDate, target) {
  const today = ctx.todayKey();
  if (target === "tray") {
    if (!fromDate) return false;
    return change(d => removeWorkDay(d, todoId, fromDate), `Removed from ${boardDayLabel(fromDate)}`, `board-card:${cardKey(todoId, null)}`);
  }
  if (fromDate === target) return false;
  const label = boardDayLabel(target);
  const focus = `board-card:${cardKey(todoId, target)}`;
  return fromDate
    ? change(d => moveWorkDay(d, todoId, fromDate, target, today), `Moved to ${label}`, focus)
    : change(d => addWorkDay(d, todoId, target, today), `Planned for ${label}`, focus);
}

function placePicked(target) {
  if (!picked) return;
  const { todoId, fromDate } = picked;
  if (target !== "tray" && fromDate === target) { cancelPick(); return; }
  if (place(todoId, fromDate, target)) { picked = null; ctx.requestRender(); }
}

function cancelPick() {
  if (!picked) return;
  focusRequest = `board-card:${cardKey(picked.todoId, picked.fromDate)}`;
  picked = null;
  ctx.requestRender();
}

function closeMenu(focusSummary) {
  const key = openMenu;
  openMenu = null;
  openSub = false;
  const details = $("today-board").querySelector("details.board-menu[open]");
  if (details) details.open = false;
  if (focusSummary && key) focusRequest = `board-menu:${key}`;
}

// ---- drawing ----

function card(todo, date, { done = false, sub = "", carriedFrom = null, courses }) {
  const key = cardKey(todo.id, date);
  const course = courses.get(todo.courseId) ?? null;
  const wrap = el("div", "board-card-wrap");
  if (course?.color) wrap.style.setProperty("--row-color", course.color);
  if (done) wrap.classList.add("is-done");
  const isPicked = Boolean(picked && picked.todoId === todo.id && picked.fromDate === date);
  if (isPicked) wrap.classList.add("is-picked");

  const main = button("board-card", undefined, `board-card:${key}`);
  main.append(el("span", "board-card-title", todo.title));
  if (sub) main.append(el("span", "board-card-sub", sub));
  if (done) {
    main.append(el("span", "sr-only", ", done"));
    main.setAttribute("aria-disabled", "true");
  } else {
    // The wrapper drags, not the button: Firefox does not start drags on a <button>.
    wrap.draggable = true;
    wrap.dataset.todoId = todo.id;
    wrap.dataset.fromDate = date || "";
    main.setAttribute("aria-pressed", String(isPicked));
    main.addEventListener("click", () => {
      if (isPicked) { cancelPick(); return; }
      picked = { todoId: todo.id, fromDate: date };
      focusRequest = `board-card:${key}`;
      ctx.showToast(`Picked "${todo.title}". Choose a day.`);
      ctx.requestRender();
    });
  }
  wrap.append(main, menu(todo, date, key, { done, carriedFrom, course }));
  return wrap;
}

function menuItem(text, focusKey, onClick) {
  const item = button("note-menu-item", text, focusKey);
  item.setAttribute("role", "menuitem");
  item.addEventListener("click", onClick);
  return item;
}

function menu(todo, date, key, { done, carriedFrom, course }) {
  const today = ctx.todayKey();
  const details = el("details", "board-menu");
  const summary = el("summary", "board-menu-button");
  summary.dataset.focusKey = `board-menu:${key}`;
  summary.setAttribute("aria-label", `Options for "${todo.title}"`);
  summary.append(el("span", "", "⋯"));
  summary.firstChild.setAttribute("aria-hidden", "true");
  const list = el("div", "note-menu-list board-menu-list");
  list.setAttribute("role", "menu");
  const after = focus => () => { closeMenu(false); focusRequest = focus; };

  if (!done) {
    const sub = el("details", "board-sub");
    const subSummary = el("summary", "note-menu-item board-sub-button", "Plan another day");
    subSummary.dataset.focusKey = `board-sub:${key}`;
    sub.append(subSummary);
    const days = el("div", "board-sub-list");
    const targets = planTargets(todo, view.dates, today);
    if (!targets.length) days.append(el("p", "board-sub-none", "No free days this week"));
    for (const target of targets) {
      days.append(menuItem(boardDayLabel(target), `board-plan:${target}:${key}`, () => {
        after(`board-card:${cardKey(todo.id, target)}`)();
        change(d => addWorkDay(d, todo.id, target, ctx.todayKey()), `Planned for ${boardDayLabel(target)}`);
      }));
    }
    sub.append(days);
    sub.open = openMenu === key && openSub;
    sub.addEventListener("toggle", () => { if (openMenu === key) openSub = sub.open; });
    list.append(sub);
  }
  if (date) {
    list.append(menuItem("Remove from this day", `board-act:remove:${key}`, () => {
      after(`board-card:${cardKey(todo.id, null)}`)();
      change(d => removeWorkDay(d, todo.id, date), `Removed from ${boardDayLabel(date)}`);
    }));
  }
  if (!date && carriedFrom) {
    list.append(menuItem("Unplan", `board-act:unplan:${key}`, () => {
      after(`board-card:${key}`)();
      change(d => unplanPast(d, todo.id, ctx.todayKey()), "Unplanned");
    }));
  }
  list.append(menuItem(done ? "Not done" : "Done", `board-act:done:${key}`, () => {
    after(`board-card:${key}`)();
    change(d => setTodoDone(d, todo.id, !done, ctx.todayKey()), done ? "Marked not done" : "Marked done", undefined,
      done ? undefined : { actionLabel: "Undo", onAction: () => change(d => setTodoDone(d, todo.id, false, ctx.todayKey()), "Marked not done") });
  }));
  if (course) {
    list.append(menuItem("Open course", `board-act:course:${key}`, () => {
      closeMenu(false);
      ctx.navigate(`#courses/${encodeURIComponent(course.id)}`);
    }));
  }
  details.append(summary, list);
  details.open = openMenu === key;
  details.addEventListener("toggle", () => {
    if (details.open) {
      if (openMenu !== key) { openMenu = key; openSub = false; }
      for (const other of $("today-board").querySelectorAll("details.board-menu[open]")) if (other !== details) other.open = false;
    } else if (openMenu === key) { openMenu = null; openSub = false; }
  });
  details.addEventListener("keydown", event => {
    if (event.key !== "Escape" || !details.open) return;
    event.stopPropagation();
    details.open = false;
    summary.focus();
  });
  return details;
}

function drawTray(tray, pickedTodo, courses, today) {
  const head = $("board-tray-head");
  if (picked && picked.fromDate && pickedTodo) {
    const move = button("board-tray-button", "Move to tray", "board-tray");
    move.addEventListener("click", () => placePicked("tray"));
    head.replaceChildren(move);
  } else {
    head.replaceChildren(el("h3", "board-tray-title", "To plan"));
  }
  const list = $("board-tray-list");
  list.replaceChildren();
  if (!tray.length) list.append(el("p", "board-none", "Nothing to plan."));
  for (const { todo, carriedFrom } of tray) {
    const sub = [deadlineLabel(todo.deadline, today), carriedFrom ? `from ${shortDay(carriedFrom)}` : ""].filter(Boolean).join(" · ");
    list.append(card(todo, null, { sub, carriedFrom, courses }));
  }
}

function drawDay(day, targets, courses) {
  const col = el("div", "board-day");
  col.dataset.drop = day.date;
  if (day.isToday) col.classList.add("is-today");
  if (day.isPast) col.classList.add("is-past");
  if (targets.includes(day.date)) col.classList.add("is-valid");
  const label = boardDayLabel(day.date);
  let head;
  if (picked && targets.includes(day.date)) {
    head = button("board-day-head is-button", `Plan on ${label}`, `board-day:${day.date}`);
    head.setAttribute("aria-label", `Plan on ${label}${day.isToday ? ", today" : ""}${day.busy ? ", busy" : ""}`);
    head.addEventListener("click", () => placePicked(day.date));
  } else {
    head = el("div", "board-day-head");
    head.append(el("strong", "board-day-name", label));
  }
  if (day.isToday) { head.setAttribute("aria-current", "date"); head.append(el("span", "board-tag board-tag-today", "Today")); }
  if (day.busy) head.append(el("span", "board-tag board-tag-busy", "busy"));
  col.append(head);

  const body = el("div", "board-day-body");
  for (const { cls, course } of day.classes) {
    const block = el("div", "board-class");
    if (course?.color) block.style.setProperty("--row-color", course.color);
    block.append(el("span", "board-class-name", course?.name || cls.title || cls.name || "Class"));
    block.append(el("span", "board-class-time", formatTime(cls.start)));
    body.append(block);
  }
  for (const { todo, done } of day.todos) body.append(card(todo, day.date, { done, courses }));
  for (const todo of day.due) {
    const marker = el("div", "board-marker board-due");
    const course = courses.get(todo.courseId);
    if (course?.color) marker.style.setProperty("--row-color", course.color);
    marker.append(el("span", "board-marker-icon", "◆"), el("span", "", `${todo.title} due`));
    marker.firstChild.setAttribute("aria-hidden", "true");
    body.append(marker);
  }
  for (const exam of day.exams) {
    const marker = el("div", "board-marker board-exam");
    const course = courses.get(exam.courseId);
    if (course?.color) marker.style.setProperty("--row-color", course.color);
    marker.append(el("span", "board-marker-icon", "▲"), el("span", "", `Exam: ${exam.name}`));
    marker.firstChild.setAttribute("aria-hidden", "true");
    body.append(marker);
  }
  col.append(body);
  return col;
}

function fillCourses(courses) {
  const signature = JSON.stringify(courses.map(c => [c.id, c.name]));
  if (signature === courseSignature) return;
  courseSignature = signature;
  const select = $("board-add-course");
  const keep = select.value;
  const none = el("option", "", "No course");
  none.value = "";
  select.replaceChildren(none, ...courses.map(course => {
    const option = el("option", "", course.name);
    option.value = course.id;
    return option;
  }));
  select.value = courses.some(c => c.id === keep) ? keep : "";
}

// Draws the board from `data`. Skipped during a drag (redrawing would cancel it) and run after.
export function renderBoard(data, { today, semester }) {
  if (dragging) return; // dragend redraws
  if (today !== lastToday) { lastToday = today; weekOffset = 0; }
  const weekends = weekendsOn();
  const weekStart = addDays(boardStartWeek(today, weekends), weekOffset * 7);
  const { days, tray } = boardWeek(data, weekStart, { weekends, today, semester });
  const courses = new Map(data.courses.map(c => [c.id, c]));
  const todos = new Map(data.todos.map(t => [t.id, t]));
  view = { todos, dates: days.map(d => d.date), today };

  // A picked to-do that is gone, finished, or no longer on its day is dropped.
  const pickedTodo = picked ? todos.get(picked.todoId) : null;
  // A tray pick also ends once the to-do leaves the tray (e.g. planned in another tab). A day pick
  // survives week changes, so it can be moved to a day in another week.
  const inTray = picked && tray.some(item => item.todo.id === picked.todoId);
  if (picked && (!pickedTodo || pickedTodo.done || (picked.fromDate ? !pickedTodo.workDays.includes(picked.fromDate) : !inTray))) picked = null;
  const targets = picked ? planTargets(pickedTodo, view.dates, today) : [];

  $("board-title").textContent = boardHeading(view.dates, today);
  const root = $("today-board");
  root.classList.toggle("is-picking", Boolean(picked));
  drawTray(tray, pickedTodo, courses, today);
  const grid = $("board-days");
  grid.style.setProperty("--board-cols", String(days.length));
  grid.replaceChildren(...days.map(day => drawDay(day, targets, courses)));
  fillCourses(data.courses);
}

// The focus key a board action asked for, once.
export function takeFocusRequest() {
  const key = focusRequest;
  focusRequest = null;
  return key;
}

// ---- input ----

function clearDropMarks() {
  const root = $("today-board");
  root.classList.remove("is-dragging");
  for (const node of root.querySelectorAll(".is-over, .is-dragged")) node.classList.remove("is-over", "is-dragged");
}

function wireDrag(root) {
  root.addEventListener("dragstart", event => {
    const source = event.target.closest?.(".board-card-wrap[draggable='true']");
    if (!source) return;
    dragging = { todoId: source.dataset.todoId, fromDate: source.dataset.fromDate || null };
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData(DRAG_TYPE, JSON.stringify(dragging));
    event.dataTransfer.setData("text/plain", source.querySelector(".board-card-title")?.textContent ?? "");
    closeMenu(false);
    const todo = view.todos.get(dragging.todoId);
    const targets = todo ? planTargets(todo, view.dates, view.today) : [];
    root.classList.add("is-dragging");
    source.classList.add("is-dragged");
    for (const col of root.querySelectorAll(".board-day")) col.classList.toggle("is-valid", targets.includes(col.dataset.drop));
  });
  root.addEventListener("dragover", event => {
    const zone = dragging && event.target.closest?.("[data-drop]");
    if (!zone) return;
    event.preventDefault(); // allow every drop so refused ones can say why
    event.dataTransfer.dropEffect = "move";
    for (const node of root.querySelectorAll(".is-over")) if (node !== zone) node.classList.remove("is-over");
    zone.classList.add("is-over");
  });
  root.addEventListener("dragleave", event => {
    const zone = event.target.closest?.("[data-drop]");
    if (zone && !zone.contains(event.relatedTarget)) zone.classList.remove("is-over");
  });
  root.addEventListener("drop", event => {
    const zone = dragging && event.target.closest?.("[data-drop]");
    if (!zone) return;
    event.preventDefault();
    let payload = dragging;
    try { payload = JSON.parse(event.dataTransfer.getData(DRAG_TYPE)) || dragging; } catch { /* use the module copy */ }
    const { todoId, fromDate } = payload;
    clearDropMarks();
    dragging = null; // let the redraw from this change through
    picked = null;
    place(todoId, fromDate ?? null, zone.dataset.drop);
  });
  root.addEventListener("dragend", () => {
    // Always redraw: it clears the drag highlights, including after a drop that changed nothing.
    clearDropMarks();
    dragging = null;
    ctx.requestRender();
  });
}

function wireForm() {
  const form = $("board-add");
  const title = $("board-add-title");
  form.addEventListener("submit", event => {
    event.preventDefault();
    const text = title.value.trim().slice(0, 100);
    if (!text) { ctx.showToast("Give the to-do a title."); title.focus(); return; }
    const date = $("board-add-date").value;
    if (date && !parseLocalDate(date)) { ctx.showToast("That date is not valid."); $("board-add-date").focus(); return; }
    const courseId = $("board-add-course").value || null;
    const saved = ctx.store.update((draft, { newId }) => {
      draft.todos.push({ id: newId("t"), title: text, deadline: date, done: false, courseId, workDays: [], doneOn: null });
    });
    if (saved === false) {
      if (ctx.store.isReadOnly()) ctx.showToast("Could not save that change.");
      ctx.requestRender();
      return;
    }
    form.reset();
    $("board-add-course").value = "";
    ctx.showToast("Added to To plan");
    title.focus();
  });
}

export function initBoard(context) {
  ctx = context;
  const root = $("today-board");
  $("board-prev").addEventListener("click", () => { weekOffset -= 1; ctx.requestRender(); });
  $("board-next").addEventListener("click", () => { weekOffset += 1; ctx.requestRender(); });
  $("board-this").addEventListener("click", () => { weekOffset = 0; ctx.requestRender(); });
  wireDrag(root);
  wireForm();
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && picked && !event.defaultPrevented && !$("today-page").hidden) cancelPick();
  });
  document.addEventListener("click", event => {
    const details = openMenu && root.querySelector("details.board-menu[open]");
    if (details && !details.contains(event.target)) closeMenu(false);
  });
  window.addEventListener("storage", event => { if (event.key === WEEKENDS_KEY) ctx.requestRender(); });
}
