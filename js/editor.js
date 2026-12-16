// Note content: sanitiser, Markdown in, Markdown out (DOM).
import { codeLanguages, codeLanguageAliases } from "./highlight.js";
import { splitMathMarkdown, isDisplayMathFence, displayMathOneLine } from "./mathtext.js";

// Math is stored as LaTeX source only: <span data-math> inline, <div data-math-display> on its own line.
function mathElement(latex, display) {
  const element = document.createElement(display ? "div" : "span");
  element.setAttribute(display ? "data-math-display" : "data-math", latex);
  element.textContent = latex;
  return element;
}

export function sanitizeNoteHtml(html) {
  const template = document.createElement("template");
  template.innerHTML = html;
  const allowed = new Set(["A", "B", "BLOCKQUOTE", "BR", "CODE", "DIV", "EM", "H1", "H2", "H3", "HR", "I", "LI", "OL", "P", "PRE", "S", "STRONG", "U", "UL"]);
  const clean = node => {
    if (node.nodeType === Node.TEXT_NODE) return document.createTextNode(node.textContent.replace(/\u200b/g, ""));
    if (node.nodeType !== Node.ELEMENT_NODE) return document.createDocumentFragment();
    if (["SCRIPT", "STYLE", "IFRAME", "OBJECT", "SVG", "MATH"].includes(node.tagName)) return document.createDocumentFragment();
    if (node.tagName === "SPAN" && node.hasAttribute("data-math")) {
      const latex = node.getAttribute("data-math").trim();
      return latex ? mathElement(latex, false) : document.createDocumentFragment();
    }
    if (node.tagName === "DIV" && node.hasAttribute("data-math-display")) {
      const latex = node.getAttribute("data-math-display").trim();
      return latex ? mathElement(latex, true) : document.createDocumentFragment();
    }
    const children = [...node.childNodes].map(clean);
    if (!allowed.has(node.tagName)) {
      const fragment = document.createDocumentFragment();
      children.forEach(child => fragment.appendChild(child));
      return fragment;
    }
    const element = document.createElement(node.tagName.toLowerCase());
    if (node.tagName === "A") {
      const href = node.getAttribute("href") || "";
      if (/^(https?:|mailto:)/i.test(href)) element.setAttribute("href", href);
    }
    if (node.tagName === "PRE") {
      const language = node.getAttribute("data-language");
      if (Object.hasOwn(codeLanguages, language)) element.setAttribute("data-language", language);
      element.textContent = node.textContent;
      return element;
    }
    children.forEach(child => element.appendChild(child));
    return element;
  };
  const container = document.createElement("div");
  [...template.content.childNodes].map(clean).forEach(node => container.appendChild(node));
  return container.innerHTML;
}

function appendInlineMarkdown(parent, text) {
  // Inline code wins over math; math wins over emphasis (LaTeX is full of _ and *).
  const codePattern = /`[^`]+`/g;
  let cursor = 0;
  let match;
  const appendOutsideCode = segment => splitMathMarkdown(segment).forEach(part => {
    if (part.type === "math") parent.appendChild(mathElement(part.value, false));
    else appendFormattedMarkdown(parent, part.value);
  });
  while ((match = codePattern.exec(text))) {
    appendOutsideCode(text.slice(cursor, match.index));
    const code = document.createElement("code");
    code.textContent = match[0].slice(1, -1);
    parent.appendChild(code);
    cursor = codePattern.lastIndex;
  }
  appendOutsideCode(text.slice(cursor));
}

function appendFormattedMarkdown(parent, text) {
  const pattern = /\[([^\]]+)\]\((https?:\/\/[^\s)]+|mailto:[^\s)]+)\)|\*\*(.+?)\*\*|__(.+?)__|\*(.+?)\*|_(.+?)_|`([^`]+)`/g;
  let cursor = 0;
  let match;
  while ((match = pattern.exec(text))) {
    parent.appendChild(document.createTextNode(text.slice(cursor, match.index)));
    if (match[2]) {
      const link = document.createElement("a");
      link.textContent = match[1];
      link.setAttribute("href", match[2]);
      parent.appendChild(link);
    } else {
      const element = document.createElement(match[3] || match[4] ? "strong" : match[5] || match[6] ? "em" : "code");
      element.textContent = match[3] || match[4] || match[5] || match[6] || match[7];
      parent.appendChild(element);
    }
    cursor = pattern.lastIndex;
  }
  parent.appendChild(document.createTextNode(text.slice(cursor)));
}

export function markdownToSafeHtml(markdown) {
  const container = document.createElement("div");
  let paragraph = [];
  let list = null;
  let codeLines = null;
  let codeLanguageId = "plaintext";
  let mathLines = null;
  const flushParagraph = () => {
    if (!paragraph.length) return;
    const element = document.createElement("p");
    appendInlineMarkdown(element, paragraph.join(" "));
    container.appendChild(element);
    paragraph = [];
  };
  const stopList = () => { list = null; };
  (markdown || "").split(/\r?\n/).forEach(line => {
    if (line.trimStart().startsWith("```")) {
      flushParagraph();
      stopList();
      if (codeLines) {
        const pre = document.createElement("pre");
        pre.dataset.language = codeLanguageId;
        pre.textContent = codeLines.join("\n");
        container.appendChild(pre);
        codeLines = null;
      } else {
        const info = line.trim().slice(3).trim().toLowerCase();
        const id = codeLanguageAliases[info] || info;
        codeLanguageId = Object.hasOwn(codeLanguages, id) ? id : "plaintext";
        codeLines = [];
      }
      return;
    }
    if (codeLines) { codeLines.push(line); return; }
    if (mathLines) {
      if (isDisplayMathFence(line)) {
        const latex = mathLines.join("\n").trim();
        if (latex) container.appendChild(mathElement(latex, true));
        mathLines = null;
      } else {
        mathLines.push(line);
      }
      return;
    }
    if (isDisplayMathFence(line)) { flushParagraph(); stopList(); mathLines = []; return; }
    const oneLineMath = displayMathOneLine(line);
    if (oneLineMath) { flushParagraph(); stopList(); container.appendChild(mathElement(oneLineMath, true)); return; }
    const heading = line.match(/^(#{1,3})\s+(.+)$/);
    const unordered = line.match(/^\s*[-*+]\s+(.+)$/);
    const ordered = line.match(/^\s*\d+\.\s+(.+)$/);
    const quote = line.match(/^\s*>\s?(.*)$/);
    if (heading) {
      flushParagraph(); stopList();
      const element = document.createElement(`h${heading[1].length}`);
      appendInlineMarkdown(element, heading[2]); container.appendChild(element);
    } else if (unordered || ordered) {
      flushParagraph();
      const kind = unordered ? "ul" : "ol";
      if (!list || list.tagName.toLowerCase() !== kind) {
        list = document.createElement(kind); container.appendChild(list);
      }
      const item = document.createElement("li");
      appendInlineMarkdown(item, (unordered || ordered)[1]); list.appendChild(item);
    } else if (quote) {
      flushParagraph(); stopList();
      const element = document.createElement("blockquote");
      appendInlineMarkdown(element, quote[1]); container.appendChild(element);
    } else if (/^\s*---+\s*$/.test(line)) {
      flushParagraph(); stopList(); container.appendChild(document.createElement("hr"));
    } else if (!line.trim()) {
      flushParagraph(); stopList();
    } else {
      stopList(); paragraph.push(line.trim());
    }
  });
  flushParagraph();
  if (mathLines) {
    // An unclosed $$ keeps what was written, as text.
    const element = document.createElement("p");
    element.textContent = ["$$", ...mathLines].join(" ").trim();
    container.appendChild(element);
  }
  if (codeLines) {
    const pre = document.createElement("pre");
    pre.dataset.language = codeLanguageId;
    pre.textContent = codeLines.join("\n");
    container.appendChild(pre);
  }
  return sanitizeNoteHtml(container.innerHTML);
}

function markdownInlineFromNode(node) {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent;
  if (node.nodeType !== Node.ELEMENT_NODE) return "";
  if (node.hasAttribute("data-math")) return `$${node.getAttribute("data-math")}$`;
  const content = [...node.childNodes].map(markdownInlineFromNode).join("");
  switch (node.tagName) {
    case "B":
    case "STRONG": return `**${content}**`;
    case "I":
    case "EM": return `*${content}*`;
    case "U": return `<u>${content}</u>`;
    case "S": return `~~${content}~~`;
    case "CODE": return `\`${content}\``;
    case "A": return `[${content}](${node.getAttribute("href") || ""})`;
    case "BR": return "  \n";
    default: return content;
  }
}

export function htmlToMarkdown(html) {
  const container = document.createElement("div");
  container.innerHTML = html;
  // The editor's first line is often bare text and inline elements, not a <p>:
  // gather each run of them into one paragraph so bold, links and $math$ keep their marks.
  const blockTags = new Set(["P", "DIV", "H1", "H2", "H3", "UL", "OL", "BLOCKQUOTE", "PRE", "HR", "BR"]);
  const blocks = [];
  let run = null;
  [...container.childNodes].forEach(node => {
    const isBlock = node.nodeType === Node.ELEMENT_NODE && (blockTags.has(node.tagName) || node.hasAttribute("data-math-display"));
    if (isBlock) { run = null; blocks.push(node); return; }
    if (!run) { run = []; blocks.push(run); }
    run.push(node);
  });
  return blocks.map(node => {
    if (Array.isArray(node)) return node.map(markdownInlineFromNode).join("").trim();
    if (node.nodeType !== Node.ELEMENT_NODE) return "";
    if (node.hasAttribute("data-math-display")) return `$$\n${node.getAttribute("data-math-display")}\n$$`;
    const content = [...node.childNodes].map(markdownInlineFromNode).join("").trim();
    switch (node.tagName) {
      case "H1": return `# ${content}`;
      case "H2": return `## ${content}`;
      case "H3": return `### ${content}`;
      case "UL": return [...node.children].map((item, index) => `- ${[...item.childNodes].map(markdownInlineFromNode).join("").trim()}`).join("\n");
      case "OL": return [...node.children].map((item, index) => `${index + 1}. ${[...item.childNodes].map(markdownInlineFromNode).join("").trim()}`).join("\n");
      case "BLOCKQUOTE": return content.split("\n").map(line => `> ${line}`).join("\n");
      case "PRE": {
        const language = node.dataset.language && node.dataset.language !== "plaintext" ? node.dataset.language : "";
        return `\`\`\`${language}\n${node.textContent}\n\`\`\``;
      }
      case "HR": return "---";
      case "BR": return "";
      default: return content;
    }
  }).filter(Boolean).join("\n\n");
}
