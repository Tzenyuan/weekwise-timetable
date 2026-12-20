// The Marks card on a course page: assessments, the total so far, the final grade and the target.
// The form is never rebuilt by a redraw, so nothing half-typed is lost.
import { courseStatus, courseNeed, courseNeedText, letterFor, formatMark, formatAmount } from "./gradecalc.js";
import { addAssessment, updateAssessment, removeAssessment, setCourseGrade, setCourseTarget } from "./store.js";
import { shortDate } from "./selectors.js";
import { parseLocalDate } from "./ui.js";
import { el, showError, numberText, fillSelect, letterOptions, resultOptions, resultValue, parseResult } from "./dom.js";

const ERRORS = {
  "name-required": "Enter a name.",
  "name-too-long": "Names can be up to 60 characters.",
  "invalid-weight": "Weight must be above 0, up to 100.",
  "invalid-score": "Score must be 0 or more.",
  "invalid-out-of": "Out of must be above 0.",
  "weights-over-100": "That takes the weights over 100%.",
  "not-found": "This was deleted somewhere else.",
};
const ERROR_FIELD = { "invalid-weight": "dm-weight", "weights-over-100": "dm-weight", "invalid-score": "dm-score", "invalid-out-of": "dm-out-of" };

const $ = (id) => document.getElementById(id);
let store;
let showToast;
let data = null;
let course = null;
let formCourseId = null; // the course the form was opened for, or null when it is closed
let editingId = null;

const rowKey = (id) => `mark:${id}`;
const focusRow = (id) => {
  const row = [...$("dm-list").children].find((node) => node.dataset.focusKey === rowKey(id));
  (row ?? $("dm-add")).focus();
};

function row(assessment) {
  const { name, weight, score, outOf, examId } = assessment;
  const node = el("button", "dash-row dash-row-button");
  node.type = "button";
  node.dataset.focusKey = rowKey(assessment.id);
  const exam = examId ? data.exams.find((e) => e.id === examId) : null;
  const left = el("span", "dash-row-main");
  left.append(
    el("span", "dash-row-title", name),
    el("span", "dash-row-sub", [`${formatAmount(weight)}% of the course`, parseLocalDate(exam?.date) ? `exam on ${shortDate(exam.date)}` : ""].filter(Boolean).join(" · ")),
  );
  const right = el("span", "dash-row-when mark-score");
  if (score === null) right.textContent = "Not marked yet";
  else {
    const percent = `${formatMark(score / outOf * 100)}%`;
    if (score > outOf) right.append(el("span", "dash-tag dash-tag-exam", "bonus"));
    right.append(outOf === 100 ? percent : `${score} / ${outOf} · ${percent}`);
  }
  node.append(left, right);
  node.addEventListener("click", () => openForm(assessment));
  return node;
}

// Exams of this course that no other assessment is linked to.
function fillExams(value) {
  const taken = new Set(data.assessments.filter((a) => a.id !== editingId).map((a) => a.examId));
  const exams = data.exams.filter((e) => e.courseId === course.id && !taken.has(e.id));
  fillSelect($("dm-exam"), [["", "Not linked to an exam"], ...exams.map((e) => [e.id, e.name])], exams.some((e) => e.id === value) ? value : "");
  $("dm-exam-field").hidden = exams.length === 0;
}

function openForm(assessment = null) {
  formCourseId = course.id;
  editingId = assessment?.id ?? null;
  $("dm-name").value = assessment?.name ?? "";
  $("dm-weight").value = assessment?.weight ?? "";
  $("dm-score").value = assessment?.score ?? "";
  $("dm-out-of").value = assessment && assessment.outOf !== 100 ? assessment.outOf : "";
  fillExams(assessment?.examId ?? "");
  showError($("dm-error"), "");
  $("dm-submit").textContent = assessment ? "Save" : "Add";
  $("dm-delete").hidden = !assessment;
  $("dm-form").hidden = false;
  $("dm-add").hidden = true;
  $("dm-name").focus();
}

function closeForm() {
  formCourseId = null;
  editingId = null;
  $("dm-form").hidden = true;
  $("dm-add").hidden = false;
}

function submit(event) {
  event.preventDefault();
  const fields = {
    name: $("dm-name").value,
    weight: numberText($("dm-weight")),
    score: numberText($("dm-score")),
    outOf: numberText($("dm-out-of")),
    examId: $("dm-exam").value || null,
  };
  const courseId = formCourseId;
  const id = editingId;
  // Tried on a copy first, so a refused edit changes nothing.
  const apply = (draft, opts) => (id ? updateAssessment(draft, id, fields) : addAssessment(draft, courseId, fields, opts));
  const trial = apply(store.get(), {});
  if (!trial.ok) {
    showError($("dm-error"), ERRORS[trial.error]);
    $(ERROR_FIELD[trial.error] ?? "dm-name").focus();
    return;
  }
  let savedId = id;
  closeForm();
  const saved = store.update((draft, { newId, now }) => {
    savedId ??= newId("a");
    apply(draft, { id: savedId, now: now() });
  });
  focusRow(savedId);
  if (saved) showToast(id ? "Mark updated" : "Mark added");
}

function remove() {
  const assessment = data.assessments.find((a) => a.id === editingId);
  if (!assessment || !window.confirm(`Delete "${assessment.name}" and its mark?`)) return;
  closeForm();
  const saved = store.update((draft) => { removeAssessment(draft, assessment.id); });
  $("dm-add").focus();
  if (saved) showToast("Mark deleted");
}

const withOffScale = (options, value, letter) =>
  (!value || options.some(([option]) => option === value) ? options : [...options, [value, `${letter} (not on your scale)`]]);

export function renderMarks(nextData, nextCourse) {
  data = nextData;
  course = nextCourse;
  if (formCourseId !== null && (formCourseId !== course.id || (editingId && !data.assessments.some((a) => a.id === editingId)))) closeForm();
  if (formCourseId !== null) fillExams($("dm-exam").value);

  const assessments = data.assessments.filter((a) => a.courseId === course.id)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || (a.id < b.id ? -1 : 1));
  $("dm-list").replaceChildren(...(assessments.length ? assessments.map(row) : [el("p", "dash-empty", "No marks yet. Add your quizzes, assignments and exams.")]));

  const scale = data.gradeScale;
  const { marks } = courseStatus(data, course);
  const soFar = marks.soFar === null ? [] : [`${formatMark(marks.soFar)}%`, letterFor(marks.soFar, scale)?.letter].filter(Boolean);
  if (soFar.length > 0 && !marks.complete) soFar.push(`${soFar.pop()} so far`, `${formatAmount(marks.weightScored)}% of the course marked`);
  $("dm-summary").textContent = soFar.join(" · ");
  $("dm-summary").hidden = soFar.length === 0;

  const total = `Weights add up to ${formatAmount(marks.weightTotal)}%.`;
  const whole = marks.weightTotal > 99.95 && !marks.over;
  $("dm-weights").textContent = marks.over ? `${total} Fix them to see your final grade.` : total;
  $("dm-weights").hidden = assessments.length === 0 || whole;
  $("dm-weights").classList.toggle("is-problem", marks.over);

  $("dm-no-scale").hidden = scale !== null;
  $("dm-grades").hidden = scale === null;
  if (!scale) { $("dm-need").hidden = true; return; }
  const grade = data.courseGrades.find((g) => g.courseId === course.id);
  const final = resultValue(grade?.final);
  fillSelect($("dm-final"), withOffScale([["", "From marks"], ...letterOptions(scale), ...resultOptions], final, grade?.final?.letter), final);
  $("dm-by-you").hidden = !final;
  const target = grade?.target ? `letter:${grade.target}` : "";
  fillSelect($("dm-target"), withOffScale([["", "No target"], ...letterOptions(scale)], target, grade?.target), target);
  const need = courseNeedText(courseNeed(data, course));
  $("dm-need").textContent = need;
  $("dm-need").hidden = !need;
}

export function initMarks(context) {
  store = context.store;
  showToast = context.showToast;
  $("dm-add").addEventListener("click", () => openForm());
  $("dm-cancel").addEventListener("click", () => { const id = editingId; closeForm(); focusRow(id); });
  $("dm-delete").addEventListener("click", remove);
  $("dm-form").addEventListener("submit", submit);
  $("dm-exam").addEventListener("change", () => {
    const exam = data.exams.find((e) => e.id === $("dm-exam").value);
    if (exam && !$("dm-name").value.trim()) $("dm-name").value = exam.name.slice(0, 60);
  });
  $("dm-final").addEventListener("change", (event) => {
    const { id } = course;
    store.update((draft) => { setCourseGrade(draft, id, parseResult(event.target.value)); });
  });
  $("dm-target").addEventListener("change", (event) => {
    const { id } = course;
    store.update((draft) => { setCourseTarget(draft, id, parseResult(event.target.value)?.letter ?? null); });
  });
}
