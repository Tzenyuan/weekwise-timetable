// Small DOM helpers shared by the grade screens. User text goes in through textContent or value.
import { RESULT_KINDS } from "./gradecalc.js";

export function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function showError(node, text) {
  node.textContent = text;
  node.style.display = text ? "block" : "none";
}

// A number box reports "" for text it can't read; pass on something the store refuses instead of "empty".
export const numberText = (input) => (input.validity.badInput ? "not a number" : input.value);

// A grade as one <select> value: "letter:A-", "pass", … or "" for none.
export const resultValue = (result) => (!result?.kind ? "" : result.kind === "letter" ? `letter:${result.letter}` : result.kind);
export function parseResult(value) {
  if (!value) return null;
  return value.startsWith("letter:") ? { kind: "letter", letter: value.slice(7) } : { kind: value, letter: null };
}
export const letterOptions = (scale) => (scale?.rows ?? []).map((r) => [`letter:${r.letter}`, r.letter]);
export const resultOptions = Object.entries(RESULT_KINDS);

// options: [[value, text]]. Rebuilt only when they change, so an open list isn't disturbed.
export function fillSelect(select, options, value) {
  const key = JSON.stringify(options);
  if (select.dataset.options !== key) {
    select.replaceChildren(...options.map(([optionValue, text]) => {
      const option = el("option", "", text);
      option.value = optionValue;
      return option;
    }));
    select.dataset.options = key;
  }
  if (select.value !== value) select.value = value;
}
