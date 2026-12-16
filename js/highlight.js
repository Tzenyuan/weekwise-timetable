// Syntax highlighting for code blocks (pure: no DOM). Moved unchanged from the original single-file app.
import { escapeHtml } from "./ui.js";

const codeRe = {
  string: String.raw`"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?`,
  cComment: String.raw`\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)`,
  number: String.raw`\b(?:0[xX][\da-fA-F_]+|0[bB][01_]+|\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?)[a-zA-Z]*\b`,
  word: String.raw`[A-Za-z_$][\w$]*`
};
function codeLanguage(label, options = {}) {
  const { comment, string = codeRe.string, meta, keywords = "", builtins = "", literals = "", caseInsensitive = false, capsAreTypes = false } = options;
  const parts = [`(?<comment>${comment})`, `(?<string>${string})`];
  if (meta) parts.push(`(?<meta>${meta})`);
  parts.push(`(?<number>${codeRe.number})`, `(?<word>${codeRe.word})`);
  const toSet = list => new Set(list.split(/\s+/).filter(Boolean).map(word => caseInsensitive ? word.toLowerCase() : word));
  return { label, pattern: new RegExp(parts.join("|"), "gm"), keywords: toSet(keywords), builtins: toSet(builtins), literals: toSet(literals), caseInsensitive, capsAreTypes };
}
const jsKeywords = "break case catch class const continue debugger default delete do else export extends finally for function if import in instanceof let new return super switch this throw try typeof var void while with yield async await of static get set";
const cKeywords = "auto break case char const continue default do double else enum extern float for goto if inline int long register restrict return short signed sizeof static struct switch typedef union unsigned void volatile while bool";
export const codeLanguages = {
  python: codeLanguage("Python", {
    comment: "#[^\\n]*",
    string: String.raw`(?:[rRbBfFuU]{1,2})?(?:"""[\s\S]*?(?:"""|$)|'''[\s\S]*?(?:'''|$)|"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?)`,
    meta: String.raw`@[A-Za-z_][\w.]*`,
    keywords: "and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield match case self",
    builtins: "print len range int str float list dict set tuple bool open input type isinstance enumerate zip map filter sorted sum min max abs super round reversed any all",
    literals: "True False None"
  }),
  java: codeLanguage("Java", {
    comment: codeRe.cComment, meta: String.raw`@[A-Za-z_][\w.]*`, capsAreTypes: true,
    keywords: "abstract assert boolean break byte case catch char class const continue default do double else enum extends final finally float for goto if implements import instanceof int interface long native new package private protected public return short static strictfp super switch synchronized this throw throws transient try void volatile while var record yield",
    literals: "true false null"
  }),
  javascript: codeLanguage("JavaScript", {
    comment: codeRe.cComment, string: codeRe.string + String.raw`|\x60(?:\\.|[^\x60\\])*\x60?`, capsAreTypes: true,
    keywords: jsKeywords, builtins: "console Math JSON Object Array Promise document window", literals: "true false null undefined NaN"
  }),
  typescript: codeLanguage("TypeScript", {
    comment: codeRe.cComment, string: codeRe.string + String.raw`|\x60(?:\\.|[^\x60\\])*\x60?`, meta: String.raw`@[A-Za-z_][\w.]*`, capsAreTypes: true,
    keywords: `${jsKeywords} interface type enum implements namespace declare abstract readonly private protected public as keyof infer is satisfies`,
    builtins: "string number boolean any unknown never void object symbol bigint console Math JSON Promise Array", literals: "true false null undefined"
  }),
  c: codeLanguage("C", {
    comment: codeRe.cComment, meta: String.raw`^[ \t]*#[ \t]*\w+[^\n]*`,
    keywords: cKeywords, builtins: "printf scanf malloc free size_t FILE", literals: "NULL true false"
  }),
  cpp: codeLanguage("C++", {
    comment: codeRe.cComment, meta: String.raw`^[ \t]*#[ \t]*\w+[^\n]*`, capsAreTypes: true,
    keywords: `${cKeywords} class namespace template typename public private protected virtual override new delete this try catch throw using constexpr operator friend explicit noexcept static_cast dynamic_cast const_cast reinterpret_cast`,
    builtins: "std cout cin endl string vector map size_t", literals: "nullptr true false NULL"
  }),
  csharp: codeLanguage("C#", {
    comment: codeRe.cComment, string: String.raw`[@$]{0,2}"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?`, capsAreTypes: true,
    keywords: "abstract as base bool break byte case catch char checked class const continue decimal default delegate do double else enum event explicit extern finally fixed float for foreach goto if implicit in int interface internal is lock long namespace new object operator out override params private protected public readonly ref return sbyte sealed short sizeof stackalloc static string struct switch this throw try typeof uint ulong unchecked unsafe ushort using var virtual void volatile while async await get set value record",
    builtins: "Console Math List Dictionary Task", literals: "true false null"
  }),
  html: { label: "HTML", pattern: new RegExp([
    String.raw`(?<comment><!--[\s\S]*?(?:-->|$))`,
    String.raw`(?<tag><\/?[A-Za-z][\w-]*|\/?>)`,
    String.raw`(?<string>"[^"]*"?|'[^']*'?)`,
    String.raw`(?<attr>[A-Za-z_:@][\w:.-]*(?=\s*=))`
  ].join("|"), "g") },
  css: { label: "CSS", pattern: new RegExp([
    String.raw`(?<comment>\/\*[\s\S]*?(?:\*\/|$))`,
    `(?<string>${codeRe.string})`,
    String.raw`(?<meta>@[\w-]+|!important)`,
    String.raw`(?<prop>--?[A-Za-z][\w-]*(?=\s*:)|[A-Za-z][\w-]*(?=\s*:[^{};]*;))`,
    String.raw`(?<number>#[\da-fA-F]{3,8}\b|-?(?:\d+\.?\d*|\.\d+)(?:px|em|rem|%|vh|vw|vmin|vmax|s|ms|deg|fr|ch)?)`
  ].join("|"), "g") },
  sql: codeLanguage("SQL", {
    comment: String.raw`--[^\n]*|\/\*[\s\S]*?(?:\*\/|$)`, caseInsensitive: true,
    keywords: "select from where and or not insert into values update set delete create table alter drop index view join inner left right full outer cross on as group by order having limit offset distinct union all is in like between exists case when then else end primary key foreign references default check unique asc desc with returning",
    builtins: "count sum avg min max coalesce int integer varchar char text date timestamp boolean decimal float serial", literals: "null true false"
  }),
  plaintext: { label: "Plain text", pattern: null }
};
const codeTokenGroups = ["comment", "string", "meta", "tag", "attr", "prop", "number", "word"];
function classifyCodeWord(word, language, code, end) {
  const key = language.caseInsensitive ? word.toLowerCase() : word;
  if (language.literals.has(key)) return "literal";
  if (language.keywords.has(key)) return "keyword";
  const call = /[ \t]*\(/y;
  call.lastIndex = end;
  if (call.test(code)) return "function";
  if (language.builtins.has(key)) return "builtin";
  if (language.capsAreTypes && /^[A-Z][a-z0-9]/.test(word)) return "type";
  return null;
}
export function highlightCode(code, languageId) {
  const language = codeLanguages[languageId];
  if (!language?.pattern) return escapeHtml(code);
  const pattern = language.pattern;
  let html = "";
  let cursor = 0;
  let match;
  pattern.lastIndex = 0;
  while ((match = pattern.exec(code))) {
    if (!match[0]) { pattern.lastIndex++; continue; }
    html += escapeHtml(code.slice(cursor, match.index));
    let kind = codeTokenGroups.find(group => match.groups[group] !== undefined) || null;
    if (kind === "word") kind = classifyCodeWord(match[0], language, code, pattern.lastIndex);
    html += kind ? `<span class="tok-${kind}">${escapeHtml(match[0])}</span>` : escapeHtml(match[0]);
    cursor = pattern.lastIndex;
  }
  return html + escapeHtml(code.slice(cursor));
}
export const codeLanguageAliases = { py: "python", js: "javascript", ts: "typescript", "c++": "cpp", cs: "csharp", "c#": "csharp", text: "plaintext", txt: "plaintext" };
