// Grades → Settings: the maximum GPA and the grade table. The form edits a draft, so nothing that
// redraws the screen (sync, another tab) can touch what is being typed.
import { EXAMPLE_SCALE, scaleWarnings } from "./gradecalc.js";
import { setGradeScale } from "./store.js";
import { el, numberText, showError } from "./dom.js";

const ERRORS = {
  "max-gpa": "Maximum GPA must be above 0, up to 100.",
  "row-count": "Use 2 to 20 grades.",
  "letter-required": "Enter a letter.",
  "letter-too-long": "Use up to 8 characters.",
  "letter-taken": "This letter is already in the table.",
  "letter-reserved": "Pass, Fail and Withdrawn are built in.",
  "min-range": "Enter a mark from 0 to 100.",
  "min-taken": "Another grade starts at this mark.",
  "no-zero-row": "One grade must start at 0%.",
  "points-range": "Points must be from 0 to your maximum GPA.",
};
const FIELDS = [["letter", "Letter"], ["min", "From %"], ["points", "Points"]];

const $ = (id) => document.getElementById(id);
let store;
let showToast;
let dirty = false;
let drawn = null; // the saved scale the form shows, as text

function addRow(row = {}) {
  const node = el("div", "scale-row");
  for (const [name, label] of FIELDS) {
    const input = el("input", "grade-input");
    input.name = name;
    input.autocomplete = "off";
    if (name === "letter") input.maxLength = 8;
    else { input.type = "number"; input.step = "any"; input.min = "0"; input.inputMode = "decimal"; }
    input.value = row[name] ?? "";
    input.setAttribute("aria-label", label);
    node.append(input);
  }
  const remove = el("button", "grade-icon-button", "×");
  remove.type = "button";
  remove.addEventListener("click", () => {
    const next = node.nextElementSibling ?? node.previousElementSibling;
    node.remove();
    dirty = true;
    labelRows();
    (next?.querySelector("button") ?? $("gs-add")).focus();
  });
  node.append(remove, el("p", "scale-row-error"));
  node.lastChild.setAttribute("role", "alert");
  node.addEventListener("input", labelRows);
  $("gs-rows").append(node);
  return node;
}

function labelRows() {
  for (const node of $("gs-rows").children) {
    const letter = node.querySelector('[name="letter"]').value.trim() || "new grade";
    node.querySelector('[name="min"]').setAttribute("aria-label", `Minimum mark for ${letter}`);
    node.querySelector('[name="points"]').setAttribute("aria-label", `Points for ${letter}`);
    node.querySelector("button").setAttribute("aria-label", `Remove ${letter}`);
  }
}

function clearErrors() {
  showError($("gs-error"), "");
  for (const node of $("gs-rows").children) node.querySelector(".scale-row-error").textContent = "";
  for (const input of $("gs-form").querySelectorAll("[aria-invalid]")) input.removeAttribute("aria-invalid");
}

export function renderGradeSettings(data) {
  const saved = JSON.stringify(data.gradeScale);
  $("gs-example").hidden = data.gradeScale !== null;
  if (dirty || saved === drawn) return;
  drawn = saved;
  const scale = data.gradeScale ?? EXAMPLE_SCALE;
  $("gs-max").value = scale.maxGpa;
  $("gs-rows").replaceChildren();
  scale.rows.forEach((row) => addRow(row));
  labelRows();
  clearErrors();
}

function showErrors(errors) {
  const rows = [...$("gs-rows").children];
  showError($("gs-error"), errors.filter((e) => e.row === null).map((e) => ERRORS[e.error]).join(" "));
  for (const { row, error } of errors) {
    if (row === null) {
      if (error === "max-gpa") $("gs-max").setAttribute("aria-invalid", "true");
      continue;
    }
    const box = rows[row].querySelector(".scale-row-error");
    box.textContent = `${box.textContent} ${ERRORS[error]}`.trim();
    rows[row].querySelector(`[name="${error.split("-")[0]}"]`).setAttribute("aria-invalid", "true");
  }
  ($("gs-form").querySelector("[aria-invalid]") ?? $("gs-add")).focus();
}

function save(event) {
  event.preventDefault();
  clearErrors();
  const raw = {
    maxGpa: numberText($("gs-max")),
    rows: [...$("gs-rows").children].map((node) => {
      const input = (name) => node.querySelector(`[name="${name}"]`);
      return { letter: input("letter").value, min: numberText(input("min")), points: numberText(input("points")) };
    }),
  };
  const data = store.get();
  const trial = structuredClone(data);
  const result = setGradeScale(trial, raw);
  if (!result.ok) { showErrors(result.errors); return; }
  const { mixesScales, pointsOrder, lettersInUse } = scaleWarnings(data, trial.gradeScale);
  const warnings = [
    mixesScales && "Your past semesters keep their old points, so your CGPA may mix two scales.",
    pointsOrder && "A higher mark earns fewer points than a lower one.",
    lettersInUse.length > 0 && `These courses use a grade you removed or renamed: ${lettersInUse.join(", ")}.`,
  ].filter(Boolean);
  if (warnings.length > 0 && !window.confirm(`${warnings.join("\n\n")}\n\nSave anyway?`)) return;
  dirty = false;
  drawn = null;
  if (store.update((draft) => { setGradeScale(draft, raw); })) showToast("Grading scale saved");
}

export function initGradeSettings(context) {
  store = context.store;
  showToast = context.showToast;
  $("gs-form").addEventListener("input", () => { dirty = true; });
  $("gs-form").addEventListener("submit", save);
  $("gs-add").addEventListener("click", () => {
    dirty = true;
    const node = addRow();
    labelRows();
    node.querySelector("input").focus();
  });
  store.subscribe((_data, meta) => {
    if (meta.source === "switch") { dirty = false; drawn = null; }
  });
}
