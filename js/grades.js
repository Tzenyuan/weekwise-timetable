// Grades tab: its three sections and the Overview. All arithmetic comes from gradecalc.js.
import { initGradeSettings, renderGradeSettings } from "./gradesettings.js";

const $ = (id) => document.getElementById(id);
const SECTIONS = ["overview", "past", "settings"];
let data = null;
let section = "overview";

function renderOverview() {
  $("grades-setup").hidden = data.gradeScale !== null;
  $("grades-summary").hidden = data.gradeScale === null;
}

const RENDER = {
  overview: renderOverview,
  past: () => {},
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
  data = context.store.get();
  initGradeSettings(context); // subscribes before this module, so a switch clears its draft first
  context.store.subscribe((next) => { data = next; render(); });
}
