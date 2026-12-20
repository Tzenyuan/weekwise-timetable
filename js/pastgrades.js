// Grades → Past semesters: the starting CGPA, finished semesters with their courses, and the chart.
// Semester boxes are kept between redraws (only their text and rows change) and the course form is one
// element that moves into the open box, so a redraw never touches what is being typed.
import { pastSummary, gpaChart, formatGpa, formatAmount, RESULT_KINDS } from "./gradecalc.js";
import {
  setGpaPlan, addPastSemester, renamePastSemester, movePastSemester, deletePastSemester,
  addPastCourse, updatePastCourse, deletePastCourse,
} from "./store.js";
import { el, showError, numberText, fillSelect, letterOptions, resultOptions, parseResult } from "./dom.js";

const ERRORS = {
  "start-incomplete": "Enter both, or clear both.",
  "invalid-start-gpa": "CGPA must be from 0 to your maximum GPA.",
  "invalid-start-credits": "Credits must be above 0, up to 1000.",
  "name-required": "Enter a name.",
  "name-too-long": "That name is too long.",
  "invalid-credits": "Credits must be a number from 0 to 30.",
  "invalid-grade": "Choose a grade. Letters can have up to 8 characters.",
  "invalid-points": "Enter the grade points, from 0 to 100.",
  "not-found": "This was deleted somewhere else.",
};
const ERROR_FIELD = { "invalid-credits": "pc-credits", "invalid-grade": "pc-grade", "invalid-points": "pc-points" };

const $ = (id) => document.getElementById(id);
const credits = (n) => `${formatAmount(n)} credit${n === 1 ? "" : "s"}`;
let store;
let showToast;
let data = null;
let startDirty = false;
const boxes = new Map(); // semester id -> its elements
let open = null; // the course form: { semesterId, courseId or null }

/* ---------- starting line ---------- */
function renderStart(summary) {
  if (!startDirty) {
    $("ps-start-gpa").value = summary.before?.gpa ?? "";
    $("ps-start-credits").value = summary.before?.credits ?? "";
    showError($("ps-start-error"), "");
  }
  $("ps-start-clear").hidden = !summary.before;
  const before = summary.before?.credits ?? 0;
  $("ps-sum").textContent = `${credits(before)} before + ${credits(summary.listedCredits)} listed = ${formatAmount(summary.credits)}`;
}

function saveStart(patch, message) {
  const result = setGpaPlan(store.get(), patch);
  showError($("ps-start-error"), result.ok ? "" : ERRORS[result.error]);
  if (!result.ok) { $(result.error === "invalid-start-credits" ? "ps-start-credits" : "ps-start-gpa").focus(); return; }
  startDirty = false;
  if (store.update((draft) => { setGpaPlan(draft, patch); })) showToast(message);
}

/* ---------- semesters ---------- */
function makeBox(id) {
  const box = el("section", "dash-box past-semester");
  const title = el("h3", "past-title");
  const stats = el("p", "past-stats");
  const actions = el("div", "past-actions");
  const button = (className, text, onClick) => {
    const node = el("button", className, text);
    node.type = "button";
    node.addEventListener("click", onClick);
    return node;
  };
  const up = button("grade-icon-button", "↑", () => move(id, -1));
  const down = button("grade-icon-button", "↓", () => move(id, 1));
  const rename = button("button button-secondary", "Rename", () => {
    input.value = data.pastSemesters.find((s) => s.id === id)?.name ?? "";
    showError(error, "");
    form.hidden = false;
    input.focus();
  });
  const remove = button("button button-secondary course-delete-button", "Delete", () => removeSemester(id));
  actions.append(up, down, rename, remove);

  const form = el("form", "past-rename");
  form.hidden = true;
  form.noValidate = true;
  const input = el("input", "grade-input");
  input.maxLength = 60;
  input.autocomplete = "off";
  input.setAttribute("aria-label", "Semester name");
  const error = el("p", "form-error");
  error.setAttribute("role", "alert");
  const save = el("button", "button button-primary", "Save");
  save.type = "submit";
  const closeRename = () => { form.hidden = true; rename.focus(); };
  form.append(input, save, button("button button-secondary", "Cancel", closeRename), error);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const name = input.value;
    const result = renamePastSemester(store.get(), id, name);
    showError(error, result.ok ? "" : ERRORS[result.error]);
    if (!result.ok) { input.focus(); return; }
    store.update((draft) => { renamePastSemester(draft, id, name); });
    closeRename();
  });

  const head = el("div", "grade-box-head");
  const text = el("div", "past-head-text");
  text.append(title, stats);
  head.append(text, actions);
  const rows = el("div", "dash-rows");
  const slot = el("div");
  const add = button("dash-add", "+ Add course", () => openForm(id));
  box.append(head, form, rows, slot, add);
  return { box, title, stats, up, down, rename, remove, rows, slot, add };
}

function courseRow(course) {
  const node = el("button", "dash-row dash-row-button");
  node.type = "button";
  node.dataset.focusKey = course.id;
  const left = el("span", "dash-row-main");
  left.append(
    el("span", "dash-row-title", course.name),
    el("span", "dash-row-sub", [course.code, credits(course.credits), course.excluded ? "not counted in GPA" : ""].filter(Boolean).join(" · ")),
  );
  const result = course.kind === "letter" ? `${course.letter} · ${formatGpa(course.points)}` : RESULT_KINDS[course.kind];
  node.append(left, el("span", "dash-row-when", result));
  node.addEventListener("click", () => openForm(course.semesterId, course));
  return node;
}

function fillBox(parts, summary, index, count) {
  const { semester, courses, gpa, credits: counted, cgpa } = summary;
  parts.title.textContent = semester.name;
  parts.stats.textContent = [`GPA ${formatGpa(gpa)}`, `${credits(counted)} counted`, cgpa === null ? "" : `CGPA after it ${formatGpa(cgpa)}`].filter(Boolean).join(" · ");
  parts.up.disabled = index === 0;
  parts.down.disabled = index === count - 1;
  parts.up.setAttribute("aria-label", `Move ${semester.name} up`);
  parts.down.setAttribute("aria-label", `Move ${semester.name} down`);
  parts.rename.setAttribute("aria-label", `Rename ${semester.name}`);
  parts.remove.setAttribute("aria-label", `Delete ${semester.name}`);
  parts.add.setAttribute("aria-label", `Add course to ${semester.name}`);
  const focused = parts.rows.contains(document.activeElement) ? document.activeElement.dataset.focusKey : null;
  parts.rows.replaceChildren(...(courses.length ? courses.map(courseRow) : [el("p", "dash-empty", "No courses yet.")]));
  if (focused) focusCourse(parts, focused);
}
const focusCourse = (parts, id) =>
  ([...parts.rows.children].find((node) => node.dataset.focusKey === id) ?? parts.add).focus({ preventScroll: true });

function renderSemesters(summary) {
  const ids = summary.semesters.map((s) => s.semester.id);
  for (const [id, parts] of boxes) if (!ids.includes(id)) { parts.box.remove(); boxes.delete(id); }
  for (const id of ids) if (!boxes.has(id)) boxes.set(id, makeBox(id));
  const wanted = ids.map((id) => boxes.get(id).box);
  // Re-inserting an element drops its focus, so only touch the order when it changed.
  if (wanted.some((box, i) => $("ps-list").children[i] !== box)) $("ps-list").replaceChildren(...wanted);
  summary.semesters.forEach((s, i) => fillBox(boxes.get(s.semester.id), s, i, ids.length));
  $("ps-empty").hidden = ids.length > 0;
}

function move(id, step) {
  store.update((draft) => { movePastSemester(draft, id, step); });
  const { up, down } = boxes.get(id);
  const [same, other] = step < 0 ? [up, down] : [down, up];
  (same.disabled ? other : same).focus();
}

function removeSemester(id) {
  const semester = data.pastSemesters.find((s) => s.id === id);
  if (!semester) return;
  const count = data.pastCourses.filter((p) => p.semesterId === id).length;
  const courses = count === 0 ? "" : ` and its ${count} course${count === 1 ? "" : "s"}`;
  if (!window.confirm(`Delete "${semester.name}"${courses}? This can't be undone.`)) return;
  const saved = store.update((draft) => { deletePastSemester(draft, id); });
  $("ps-name").focus();
  if (saved) showToast("Semester deleted");
}

/* ---------- course form ---------- */
const gradeOptions = () => [["", "Choose a grade"], ...letterOptions(data.gradeScale), ...resultOptions, ["other", "Other letter…"]];

// Letters that aren't on the scale go through "Other letter…", so an old record keeps its own.
function chooseGrade(kind, letter) {
  const value = kind === "letter" ? `letter:${letter}` : kind ?? "";
  const known = gradeOptions().some(([option]) => option === value);
  fillSelect($("pc-grade"), gradeOptions(), known ? value : "other");
  if (!known) $("pc-letter").value = letter ?? "";
  showGradeFields();
}
function showGradeFields() {
  const value = $("pc-grade").value;
  $("pc-letter-field").hidden = value !== "other";
  $("pc-points-field").hidden = value !== "other" && !value.startsWith("letter:");
}

function openForm(semesterId, course = null) {
  open = { semesterId, courseId: course?.id ?? null };
  $("pc-name").value = course?.name ?? "";
  $("pc-code").value = course?.code ?? "";
  $("pc-credits").value = course?.credits ?? "";
  $("pc-letter").value = "";
  chooseGrade(course?.kind, course?.letter);
  $("pc-points").value = course?.points ?? "";
  $("pc-excluded").checked = course?.excluded ?? false;
  $("pc-submit").textContent = course ? "Save" : "Add";
  $("pc-delete").hidden = !course;
  showError($("pc-error"), "");
  for (const { add } of boxes.values()) add.hidden = false;
  const parts = boxes.get(semesterId);
  parts.slot.append($("pc-form"));
  parts.add.hidden = true;
  $("pc-form").hidden = false;
  $("pc-name").focus();
}

function closeForm() {
  if (!open) return;
  const parts = boxes.get(open.semesterId);
  if (parts) parts.add.hidden = false;
  open = null;
  $("pc-form").hidden = true;
  $("ps-form-home").append($("pc-form")); // its box may be about to go
}

function submitCourse(event) {
  event.preventDefault();
  const { semesterId, courseId } = open;
  const value = $("pc-grade").value;
  const result = value === "other" ? { kind: "letter", letter: $("pc-letter").value } : parseResult(value);
  const fields = {
    name: $("pc-name").value,
    code: $("pc-code").value,
    credits: numberText($("pc-credits")),
    kind: result?.kind,
    letter: result?.letter,
    points: numberText($("pc-points")),
    excluded: $("pc-excluded").checked,
  };
  const apply = (draft, opts) => (courseId ? updatePastCourse(draft, courseId, fields) : addPastCourse(draft, semesterId, fields, opts));
  const trial = apply(store.get(), {});
  if (!trial.ok) {
    showError($("pc-error"), ERRORS[trial.error]);
    const field = trial.error === "invalid-grade" && value === "other" ? "pc-letter" : ERROR_FIELD[trial.error] ?? "pc-name";
    $(field).focus();
    return;
  }
  closeForm();
  const saved = store.update((draft, { newId, now }) => { apply(draft, { id: newId("p"), now: now() }); });
  const parts = boxes.get(semesterId);
  if (courseId) focusCourse(parts, courseId);
  else parts.add.focus();
  if (saved) showToast(courseId ? "Course updated" : "Course added");
}

function removeCourse() {
  const { semesterId, courseId } = open;
  const course = data.pastCourses.find((p) => p.id === courseId);
  if (!course || !window.confirm(`Delete "${course.name}" from this semester? This can't be undone.`)) return;
  closeForm();
  const saved = store.update((draft) => { deletePastCourse(draft, courseId); });
  boxes.get(semesterId)?.add.focus();
  if (saved) showToast("Course deleted");
}

/* ---------- chart ---------- */
const SVG = "http://www.w3.org/2000/svg";
function svg(tag, attributes, text) {
  const node = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  if (text !== undefined) node.textContent = text;
  return node;
}

function renderChart(summary) {
  const { semesters } = summary;
  const holder = $("ps-chart");
  $("ps-chart-box").hidden = semesters.length < 2;
  if (semesters.length < 2) { holder.replaceChildren(); return; }
  const pad = { top: 26, right: 8, bottom: 26, left: 34 };
  const width = Math.max(holder.clientWidth || 600, pad.left + pad.right + semesters.length * 58);
  const height = 240;
  const chart = gpaChart(data, { width: width - pad.left - pad.right, height: height - pad.top - pad.bottom });
  const bottom = height - pad.bottom;
  const label = semesters.map((s) => `${s.semester.name} ${s.gpa === null ? "no GPA" : formatGpa(s.gpa)}${s.cgpa === null ? "" : `, CGPA ${formatGpa(s.cgpa)}`}`).join("; ");
  const root = svg("svg", { width, height, viewBox: `0 0 ${width} ${height}`, role: "img", "aria-label": `GPA by semester: ${label}.` });

  for (const share of [0, 0.5, 1]) {
    const y = bottom - (bottom - pad.top) * share;
    root.append(
      svg("line", { x1: pad.left, x2: width - pad.right, y1: y, y2: y, class: share === 0 ? "chart-base" : "chart-grid" }),
      svg("text", { x: pad.left - 7, y: y + 4, "text-anchor": "end", class: "chart-axis" }, (chart.max * share).toFixed(1)),
    );
  }
  const plot = svg("g", { transform: `translate(${pad.left} ${pad.top})` });
  const slot = (width - pad.left - pad.right) / semesters.length;
  for (const bar of chart.bars) {
    if (bar) plot.append(svg("rect", { x: bar.x, y: bar.y, width: bar.width, height: bar.height, class: "chart-bar" }));
  }
  plot.append(svg("polyline", { points: chart.line.map((p) => `${p.x},${p.y}`).join(" "), class: "chart-line" }));
  for (const p of chart.line) plot.append(svg("circle", { cx: p.x, cy: p.y, r: 5, class: "chart-dot" }));
  semesters.forEach((s, i) => {
    const bar = chart.bars[i];
    const x = slot * (i + 0.5);
    // At the foot of its bar, clear of the line; above a bar too short to hold it.
    const inside = bar?.height >= 26;
    if (bar) plot.append(svg("text", { x, y: inside ? bar.y + bar.height - 10 : bar.y - 8, "text-anchor": "middle", class: inside ? "chart-value" : "chart-value is-above" }, formatGpa(bar.gpa)));
    const room = Math.max(3, Math.floor(slot / 7.5));
    const name = [...s.semester.name];
    plot.append(svg("text", { x, y: bottom - pad.top + 18, "text-anchor": "middle", class: "chart-axis" }, name.length > room ? `${name.slice(0, room - 1).join("")}…` : s.semester.name));
    const hover = svg("rect", { x: slot * i, y: -pad.top, width: slot, height, class: "chart-hover" });
    hover.append(svg("title", {}, `${s.semester.name}\nGPA ${formatGpa(s.gpa)}\nCGPA ${formatGpa(s.cgpa)}`));
    plot.append(hover);
  });
  root.append(plot);
  holder.replaceChildren(root);
}

/* ---------- section ---------- */
export function renderPastGrades(next) {
  data = next;
  $("past-setup").hidden = data.gradeScale !== null;
  $("past-content").hidden = data.gradeScale === null;
  if (!data.gradeScale) return;
  if (open && (!data.pastSemesters.some((s) => s.id === open.semesterId) || (open.courseId && !data.pastCourses.some((p) => p.id === open.courseId)))) closeForm();
  if (open) {
    // The scale may have changed: keep the chosen grade, as a typed letter if it went.
    const value = $("pc-grade").value;
    const letter = parseResult(value)?.letter ?? null;
    if (value !== "other") chooseGrade(letter ? "letter" : value || undefined, letter);
    else fillSelect($("pc-grade"), gradeOptions(), "other");
  }
  const summary = pastSummary(data);
  renderStart(summary);
  renderSemesters(summary);
  renderChart(summary);
}

export function initPastGrades(context) {
  store = context.store;
  showToast = context.showToast;
  const start = $("ps-start-form");
  start.addEventListener("input", () => { startDirty = true; });
  start.addEventListener("submit", (event) => {
    event.preventDefault();
    saveStart({ startGpa: numberText($("ps-start-gpa")), startCredits: numberText($("ps-start-credits")) }, "Starting CGPA saved");
  });
  $("ps-start-clear").addEventListener("click", () => {
    saveStart({ startGpa: null, startCredits: null }, "Starting CGPA cleared");
    $("ps-start-gpa").focus();
  });
  $("ps-add-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const name = $("ps-name").value;
    const result = addPastSemester(store.get(), name);
    showError($("ps-add-error"), result.ok ? "" : ERRORS[result.error]);
    if (!result.ok) { $("ps-name").focus(); return; }
    let id;
    $("ps-name").value = "";
    store.update((draft, { newId }) => { id = newId("s"); addPastSemester(draft, name, { id }); });
    openForm(id);
  });
  $("pc-form").addEventListener("submit", submitCourse);
  $("pc-cancel").addEventListener("click", () => {
    const { semesterId, courseId } = open;
    closeForm();
    const parts = boxes.get(semesterId);
    if (courseId) focusCourse(parts, courseId);
    else parts.add.focus();
  });
  $("pc-delete").addEventListener("click", removeCourse);
  $("pc-grade").addEventListener("change", () => {
    const picked = data.gradeScale.rows.find((r) => `letter:${r.letter}` === $("pc-grade").value);
    if (picked) $("pc-points").value = picked.points;
    showGradeFields();
    if ($("pc-grade").value === "other") $("pc-letter").focus();
  });
  store.subscribe((_data, meta) => {
    if (meta.source === "switch") { startDirty = false; closeForm(); }
  });
  window.addEventListener("resize", () => {
    if (data?.gradeScale && $("ps-chart").offsetParent) renderChart(pastSummary(data));
  });
}
