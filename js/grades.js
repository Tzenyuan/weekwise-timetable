// Grades tab: its three sections and the Overview. All arithmetic comes from gradecalc.js.
import {
  termSummary, pastSummary, gpaNeed, gpaNeedText, courseNeed, courseNeedText, formatGpa, formatMark, formatAmount, RESULT_KINDS,
} from "./gradecalc.js";
import { setGpaPlan } from "./store.js";
import { el, numberText, showError } from "./dom.js";
import { initGradeSettings, renderGradeSettings } from "./gradesettings.js";
import { initPastGrades, renderPastGrades } from "./pastgrades.js";
import { initFinishSemester } from "./finishsemester.js";

const $ = (id) => document.getElementById(id);
const SECTIONS = ["overview", "past", "settings"];
const LEFT_OUT = {
  "no-credits": "no credits set",
  "no-marks": "no marks yet",
  "off-scale": "its grade is no longer on your scale",
};
let store;
let data = null;
let section = "overview";

const creditsText = (n) => `${formatAmount(n)} credit${n === 1 ? "" : "s"}`;

function figure(label, gpa, note, { projected = false } = {}) {
  const box = el("div", "grade-figure");
  const head = el("p", "grade-figure-label", label);
  if (projected) head.append(" ", el("span", "dash-tag dash-tag-exam", "Projected"));
  const value = el("p", "grade-figure-value", formatGpa(gpa));
  if (gpa !== null) value.append(el("span", "grade-figure-max", ` / ${formatGpa(data.gradeScale.maxGpa)}`));
  box.append(head, value, el("p", "grade-figure-note", note));
  return box;
}

function courseRow({ course, status }) {
  const row = el("a", "dash-row dash-row-button");
  row.href = `#courses/${encodeURIComponent(course.id)}`;
  row.dataset.focusKey = course.id;
  const left = el("span", "dash-row-main");
  const { soFar, complete } = status.marks;
  const facts = [
    course.credits === null ? "" : creditsText(course.credits),
    soFar === null ? "" : `${formatMark(soFar)}%${complete ? "" : " so far"}`,
    status.setByHand ? "Set by you" : "",
  ].filter(Boolean);
  left.append(el("span", "dash-row-title", course.name), el("span", "dash-row-sub", facts.join(" · ")));
  const need = courseNeedText(courseNeed(data, course));
  if (need) left.append(el("span", "dash-row-sub grade-need-line", need));
  row.append(left, el("span", "dash-row-when grade-letter", RESULT_KINDS[status.kind] ?? status.letter ?? "—"));
  return row;
}

function renderOverview() {
  $("grades-setup").hidden = data.gradeScale !== null;
  $("grades-summary").hidden = data.gradeScale === null;
  if (!data.gradeScale) return;
  const past = pastSummary(data);
  const term = termSummary(data);
  $("grade-figures").replaceChildren(
    figure("CGPA", past.cgpa, past.credits > 0 ? `${creditsText(past.credits)} counted` : "Add past semesters to see it"),
    figure("This semester", term.gpa, term.credits > 0 ? `${creditsText(term.credits)} counted` : "Nothing counted yet", { projected: term.gpa !== null && term.projected }),
    figure("Projected CGPA", term.projectedCgpa, "If this semester ends as it stands"),
  );

  const target = $("grade-target");
  if (document.activeElement !== target) {
    target.value = data.gpaPlan?.targetCgpa ?? "";
    showError($("grade-target-error"), "");
  }
  const need = gpaNeedText(gpaNeed(data));
  $("grade-target-need").textContent = need;
  $("grade-target-need").hidden = !need;

  const list = $("grade-courses");
  const focused = list.contains(document.activeElement) ? document.activeElement.dataset.focusKey : null;
  const empty = el("p", "dash-empty", "Add a course to start tracking grades. ");
  const link = el("a", "", "Open Courses");
  link.href = "#courses";
  empty.append(link);
  list.replaceChildren(...(term.courses.length ? term.courses.map(courseRow) : [empty]));
  if (focused) [...list.children].find((row) => row.dataset.focusKey === focused)?.focus({ preventScroll: true });

  $("grade-left-out").hidden = term.leftOut.length === 0;
  $("grade-left-out-list").replaceChildren(...term.leftOut.map(({ course, reason }) => el("li", "", `${course.name}: ${LEFT_OUT[reason]}`)));
  $("finish-button").disabled = data.courses.length === 0;
}

function saveTarget() {
  const patch = { targetCgpa: numberText($("grade-target")) };
  if (!setGpaPlan(store.get(), patch).ok) {
    showError($("grade-target-error"), "Enter a target above 0, up to your maximum GPA.");
    return;
  }
  showError($("grade-target-error"), "");
  store.update((draft) => { setGpaPlan(draft, patch); });
}

const RENDER = {
  overview: renderOverview,
  past: () => renderPastGrades(data),
  settings: () => renderGradeSettings(data),
};

function render() {
  if (!$("grades-page").hidden) RENDER[section]();
}

// Called by main.js routing.
export function showGrades(name) {
  section = SECTIONS.includes(name) ? name : "overview";
  for (const each of SECTIONS) {
    $(`grades-${each}`).hidden = each !== section;
    const link = $(`grades-${each}-link`);
    if (each === section) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  render();
}

export function init(context) {
  store = context.store;
  data = store.get();
  $("grade-target").addEventListener("change", saveTarget);
  $("grade-target-form").addEventListener("submit", (event) => { event.preventDefault(); saveTarget(); });
  // These subscribe before this module, so switching accounts clears their drafts before the redraw.
  initGradeSettings(context);
  initPastGrades(context);
  initFinishSemester(context);
  store.subscribe((next) => { data = next; render(); });
}
