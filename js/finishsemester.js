// Finish semester: review every current course, then save the results as a past semester, with Undo.
// The review is a draft in its own inputs; later data changes add or remove rows and update fields the student has not changed.
import { finishRows, refreshReviewRow } from "./gradecalc.js";
import { finishSemester, undoFinishSemester } from "./store.js";
import { el, showError, numberText, fillSelect, letterOptions, resultOptions, resultValue, parseResult } from "./dom.js";

const SKIP = "skip"; // the "Don't record" choice
const UNDO_MS = 15000;
const BASIS = { final: "From all marks or set by you", unfinished: "Marks unfinished", missing: "No grade yet" };
const ERRORS = {
  "name-required": "Give the semester a name.",
  "name-too-long": "Semester names can be up to 60 characters.",
  "nothing-recorded": "Record at least one course.",
  "invalid-credits": "Enter credits from 0 to 30.",
  "invalid-grade": "Choose a grade.",
  "not-found": "This course was deleted somewhere else.",
  "no-scale": "Set your grading scale first.",
};

const $ = (id) => document.getElementById(id);
let store;
let showToast;
let navigate;
let lastUndo = null;
const rows = new Map(); // course id -> its inputs, while the review is open

const gradeOptions = (data) => [["", "Choose a grade"], ...letterOptions(data.gradeScale), ...resultOptions, [SKIP, "Don't record"]];

const startValues = ({ credits, kind, letter }) => ({ credits: String(credits ?? ""), grade: resultValue({ kind, letter }) });

function makeRow(fresh) {
  const box = el("fieldset", "finish-row");
  const name = el("legend", "dash-row-title");
  const creditsField = el("label", "grade-field", "Credits");
  const creditsInput = el("input", "grade-input");
  Object.assign(creditsInput, { type: "number", min: "0", max: "30", step: "any", inputMode: "decimal" });
  creditsField.append(creditsInput);
  const gradeField = el("label", "grade-field", "Grade");
  const grade = el("select", "grade-input");
  gradeField.append(grade);
  const note = el("p", "grade-hint finish-note");
  const removeField = el("label", "past-check");
  const remove = el("input");
  remove.type = "checkbox";
  removeField.append(remove, "Remove from my courses");
  const error = el("p", "scale-row-error");
  error.setAttribute("role", "alert");
  box.append(name, creditsField, gradeField, note, removeField, error);
  const initial = startValues(fresh);
  creditsInput.value = initial.credits;
  const row = { box, name, credits: creditsInput, grade, note, remove, error, initial, basis: fresh.basis, courseId: fresh.courseId };
  box.addEventListener("change", () => showRow(row));
  return row;
}

function showRow(row) {
  const skipped = row.grade.value === SKIP;
  row.credits.disabled = skipped;
  row.note.textContent = skipped
    ? row.remove.checked ? "Its marks will be lost." : "It stays as it is, marks included."
    : row.grade.value === row.initial.grade ? BASIS[row.basis] : "";
  row.note.classList.toggle("is-problem", skipped && row.remove.checked);
}

// Bring the open review in line with the data there is now, keeping everything the student changed.
function syncRows(data) {
  for (const [id, row] of rows) if (!data.courses.some((c) => c.id === id)) { row.box.remove(); rows.delete(id); }
  const options = gradeOptions(data);
  for (const fresh of finishRows(data)) {
    let row = rows.get(fresh.courseId);
    const isNew = !row;
    if (isNew) {
      row = makeRow(fresh);
      rows.set(fresh.courseId, row);
      $("finish-rows").append(row.box);
    }
    row.name.textContent = fresh.name;
    let value = row.initial.grade;
    if (!isNew) {
      const now = refreshReviewRow({ credits: String(numberText(row.credits)), grade: row.grade.value }, row.initial, startValues(fresh));
      if (now.shown.credits !== String(numberText(row.credits))) row.credits.value = now.shown.credits;
      value = now.shown.grade;
      row.initial = now.initial;
      row.basis = fresh.basis;
    }
    fillSelect(row.grade, options, options.some(([option]) => option === value) ? value : "");
    showRow(row);
  }
}

function clearErrors() {
  showError($("finish-error"), "");
  for (const row of rows.values()) {
    row.error.textContent = "";
    row.credits.removeAttribute("aria-invalid");
    row.grade.removeAttribute("aria-invalid");
  }
}

function openReview() {
  if ($("finish-panel").hidden) {
    rows.clear();
    $("finish-rows").replaceChildren();
    $("finish-name").value = "";
    syncRows(store.get());
    clearErrors();
    $("finish-panel").hidden = false;
  }
  $("finish-name").focus();
}

function closeReview() {
  $("finish-panel").hidden = true;
  rows.clear();
  $("finish-rows").replaceChildren();
}

function showProblem({ error, courseId }) {
  const row = rows.get(courseId);
  if (!row) {
    showError($("finish-error"), ERRORS[error]);
    if (error.startsWith("name")) $("finish-name").focus();
    return;
  }
  row.error.textContent = ERRORS[error];
  const input = error === "invalid-credits" ? row.credits : row.grade;
  input.setAttribute("aria-invalid", "true");
  input.focus();
}

function save(event) {
  event.preventDefault();
  clearErrors();
  const review = {
    name: $("finish-name").value,
    courses: [...rows.values()].map((row) => {
      const record = row.grade.value !== SKIP;
      return { courseId: row.courseId, record, credits: numberText(row.credits), ...(record ? parseResult(row.grade.value) : null), remove: row.remove.checked };
    }),
  };
  const trial = finishSemester(store.get(), review);
  if (!trial.ok) { showProblem(trial); return; }
  let result = null;
  closeReview();
  const saved = store.update((draft, opts) => { result = finishSemester(draft, review, opts); });
  if (!result?.ok) return; // read-only: a notice is already on screen
  lastUndo = result.undo;
  navigate("#grades/past");
  $("grades-past-link").focus({ preventScroll: true });
  if (saved) showToast(`${review.name.trim()} saved`, { actionLabel: "Undo", onAction: () => undo(result.undo), duration: UNDO_MS });
}

function undo(record) {
  if (record !== lastUndo) return; // another account's data is open now
  lastUndo = null;
  if (!undoFinishSemester(store.get(), record).ok) {
    showToast("Can't undo: you already have a course with the same name again.", { duration: 6000 });
    return;
  }
  if (store.update((draft) => { undoFinishSemester(draft, record); })) showToast("Semester restored to your courses");
}

export function initFinishSemester(context) {
  ({ store, showToast, navigate } = context);
  $("finish-button").addEventListener("click", openReview);
  $("finish-cancel").addEventListener("click", () => { closeReview(); $("finish-button").focus(); });
  $("finish-form").addEventListener("submit", save);
  store.subscribe((data, meta) => {
    if (meta.source === "switch") { lastUndo = null; closeReview(); }
    else if (!$("finish-panel").hidden) syncRows(data);
  });
}
