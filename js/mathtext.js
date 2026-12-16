// Math text rules with no DOM: when $…$ is math, Markdown splitting, symbol insertion.

function isEscaped(text, index) {
  let slashes = 0;
  for (let i = index - 1; i >= 0 && text[i] === "\\"; i--) slashes++;
  return slashes % 2 === 1;
}

// A $…$ run is math only if it is not empty, has no space just inside either $,
// is not just a number, and is not a price followed by a range or bracket sign
// (so "$5 and $10", "$5-$10" and "$5 on food ($3)" stay text).
function isInlineMath(latex) {
  if (latex === "" || /^\s/.test(latex) || /\s$/.test(latex) || /^[\d.,]+$/.test(latex)) return false;
  return !(/^\d/.test(latex) && /[-\u2013\u2014+\/(,]$/.test(latex));
}

function nextDollar(text, from) {
  for (let i = from; i < text.length; i++) {
    if (text[i] === "$" && !isEscaped(text, i)) return i;
  }
  return -1;
}

export function findInlineMath(textBeforeCaret) {
  const end = textBeforeCaret.length - 1;
  if (end < 1 || textBeforeCaret[end] !== "$" || isEscaped(textBeforeCaret, end)) return null;
  let start = -1;
  for (let i = end - 1; i >= 0; i--) {
    if (textBeforeCaret[i] === "$" && !isEscaped(textBeforeCaret, i)) { start = i; break; }
  }
  if (start < 0) return null;
  const latex = textBeforeCaret.slice(start + 1, end);
  return isInlineMath(latex) ? { start, latex } : null;
}

export function splitMathMarkdown(line) {
  const parts = [];
  const pushText = value => {
    if (!value) return;
    const last = parts[parts.length - 1];
    if (last && last.type === "text") last.value += value;
    else parts.push({ type: "text", value });
  };
  let cursor = 0;
  let open = nextDollar(line, 0);
  while (open >= 0) {
    const close = line[open + 1] === "$" ? -1 : nextDollar(line, open + 1);
    if (close < 0) break;
    const latex = line.slice(open + 1, close);
    // As in Pandoc, a digit right after the closing $ means it was a price, not math.
    if (isInlineMath(latex) && !/\d/.test(line[close + 1] || "")) {
      pushText(line.slice(cursor, open));
      parts.push({ type: "math", value: latex });
      cursor = close + 1;
      open = nextDollar(line, cursor);
    } else {
      open = nextDollar(line, open + 1);
    }
  }
  pushText(line.slice(cursor));
  return parts;
}

export function isDisplayMathFence(line) {
  return line.trim() === "$$";
}

export function displayMathOneLine(line) {
  const match = /^\$\$(.+)\$\$$/.exec(line.trim());
  if (!match) return null;
  const latex = match[1].trim();
  return latex && !latex.includes("$$") ? latex : null;
}

// Templates use {} slots and a | where the caret (or the selected text) goes.
// A template with no | is a bare command and gets a trailing space.
export function insertTemplate(source, selStart, selEnd, template) {
  const before = source.slice(0, selStart);
  const selected = source.slice(selStart, selEnd);
  const after = source.slice(selEnd);
  const marker = template.indexOf("|");
  if (marker < 0) {
    const inserted = `${template} `;
    return { text: before + inserted + after, caret: before.length + inserted.length };
  }
  const head = template.slice(0, marker);
  const tail = template.slice(marker + 1);
  const text = before + head + selected + tail + after;
  let caret = before.length + head.length + selected.length;
  if (selected) {
    const nextSlot = tail.indexOf("{}");
    caret = nextSlot >= 0 ? caret + nextSlot + 1 : caret + (tail.startsWith("}") ? 1 : 0);
  }
  return { text, caret };
}

export const MATH_SYMBOLS = [
  { label: "a/b", title: "Fraction", template: "\\frac{|}{}" },
  { label: "xⁿ", title: "Power", template: "^{|}" },
  { label: "xₙ", title: "Subscript", template: "_{|}" },
  { label: "√", title: "Square root", template: "\\sqrt{|}" },
  { label: "∑", title: "Sum", template: "\\sum_{|}^{}" },
  { label: "∫", title: "Integral", template: "\\int_{|}^{}" },
  { label: "lim", title: "Limit", template: "\\lim_{| \\to }" },
  { label: "±", title: "Plus or minus", template: "\\pm" },
  { label: "≤", title: "Less than or equal", template: "\\le" },
  { label: "≥", title: "Greater than or equal", template: "\\ge" },
  { label: "≠", title: "Not equal", template: "\\ne" },
  { label: "∞", title: "Infinity", template: "\\infty" }
];

export const GREEK_SYMBOLS = [
  ["α", "alpha"], ["β", "beta"], ["γ", "gamma"], ["θ", "theta"], ["λ", "lambda"], ["μ", "mu"],
  ["π", "pi"], ["σ", "sigma"], ["φ", "phi"], ["ω", "omega"], ["Δ", "Delta"], ["Σ", "Sigma"]
].map(([label, name]) => ({ label, title: name[0].toUpperCase() === name[0] ? `Capital ${name.toLowerCase()}` : name, template: `\\${name}` }));
