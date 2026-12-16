      (() => {
        const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
        const palette = [
          "#D94F70", "#E36B2C", "#D1A000", "#5E9B3D", "#159889", "#1683B5",
          "#4969D5", "#7554C8", "#B34B9B", "#A74343", "#5C7C94", "#809522",
          "#F08C46", "#CC3D3D", "#00A7A7", "#4466AA", "#8B5CF6", "#C026D3"
        ];
        const storageKey = "weekwise-courses-v1";
        const weekendStorageKey = "weekwise-weekends-v1";
        const semesterStorageKey = "weekwise-semester-v1";
        const examsStorageKey = "weekwise-exams-v1";
        const todosStorageKey = "weekwise-todos-v1";
        const notesStorageKey = "weekwise-notes-v1";
        const chimeStorageKey = "weekwise-pomodoro-chime-v1";

        // ---- Code blocks: built-in syntax colouring (display only, nothing is run) ----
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
        const codeLanguages = {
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
        function escapeHtml(text) {
          return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
        }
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
        function highlightCode(code, languageId) {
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
        const codeLanguageAliases = { py: "python", js: "javascript", ts: "typescript", "c++": "cpp", cs: "csharp", "c#": "csharp", text: "plaintext", txt: "plaintext" };
        let lastCodeLanguage = "python";
        const courseColorPicker = document.getElementById("course-color-picker");
        const courseFormat = document.getElementById("course-format");
        const venueLabel = document.getElementById("venue-label");
        const calendarEndInput = document.getElementById("calendar-end-date");
        const semesterStartInput = document.getElementById("semester-start");
        const semesterWeeksInput = document.getElementById("semester-weeks");
        const calendarBody = document.getElementById("calendar-body");
        const headings = document.getElementById("day-headings");
        const form = document.getElementById("course-form");
        const error = document.getElementById("form-error");
        const toast = document.getElementById("toast");
        const courseName = document.getElementById("course-name");
        const courseType = document.getElementById("course-type");
        const courseVenue = document.getElementById("course-venue");
        const courseDay = document.getElementById("course-day");
        const courseStart = document.getElementById("course-start");
        const courseEnd = document.getElementById("course-end");
        const themeSelect = document.getElementById("theme-select");
        const weekendToggle = document.getElementById("weekend-toggle");
        const autoSaveStatus = document.getElementById("auto-save-status");
        const autoSaveLabel = document.getElementById("auto-save-label");
        const noteTitleInput = document.getElementById("note-title");
        const noteContentInput = document.getElementById("note-content");
        const notesSaveStatus = document.getElementById("notes-save-status");
        const notesSaveLabel = document.getElementById("notes-save-label");
        const pomodoroChimeToggle = document.getElementById("pomodoro-chime");
        let courses = loadCourses();
        let editingId = null;
        let toastTimer;
        let weekOffset = 0;
        let selectedCourseColor = palette[0];
        let exams = loadCollection(examsStorageKey);
        let todos = loadCollection(todosStorageKey);
        let timerMode = "focus";
        let timerRunning = false;
        let timerRemaining = 25 * 60;
        let timerDeadline = 0;
        let timerInterval = null;
        let noteSaveTimer = null;
        let audioContext = null;
        const savedTheme = readPreference("weekwise-theme-v1");
        const weekendPreference = readPreference(weekendStorageKey);
        const semesterSettings = loadSemesterSettings();
        const savedNote = loadNote();
        noteTitleInput.value = savedNote.title;
        setNoteHtml(savedNote.format === "rich-html"
          ? sanitizeNoteHtml(savedNote.content)
          : markdownToSafeHtml(savedNote.content));
        pomodoroChimeToggle.checked = readPreference(chimeStorageKey) !== "false";
        weekendToggle.checked = weekendPreference === "true";
        semesterStartInput.value = semesterSettings.start;
        semesterWeeksInput.value = String(semesterSettings.weeks);
        if (["mint", "lemon", "peach", "dusk", "pine"].includes(savedTheme)) {
          document.body.dataset.theme = savedTheme;
          themeSelect.value = savedTheme;
        }

        function readPreference(key) {
          try { return localStorage.getItem(key); }
          catch (storageError) { console.error("Could not read saved preference.", storageError); return null; }
        }
        function loadNote() {
          try {
            const saved = JSON.parse(localStorage.getItem(notesStorageKey) || "null");
            return {
              title: typeof saved?.title === "string" ? saved.title.slice(0, 80) : "My study notes",
              content: typeof saved?.content === "string" ? saved.content : "",
              format: saved?.format === "rich-html" ? "rich-html" : "markdown"
            };
          } catch (storageError) {
            console.error("Could not load saved notes.", storageError);
            return { title: "My study notes", content: "", format: "rich-html" };
          }
        }
        function loadCourses() {
          try {
            const saved = JSON.parse(localStorage.getItem(storageKey) || "[]");
            return normalizeCourses(saved);
          } catch (storageError) {
            console.error("Could not load saved timetable.", storageError);
            return [];
          }
        }
        function loadCollection(key) {
          try {
            const saved = JSON.parse(localStorage.getItem(key) || "[]");
            return Array.isArray(saved) ? saved : [];
          } catch (storageError) {
            console.error(`Could not load saved data for ${key}.`, storageError);
            return [];
          }
        }
        function localDateString(date) {
          return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
        }
        function dateOrdinal(date) {
          return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000);
        }
        function parseLocalDate(value) {
          if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
          const [year, month, day] = value.split("-").map(Number);
          const date = new Date(year, month - 1, day);
          return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? date : null;
        }
        function loadSemesterSettings() {
          const today = new Date();
          const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - ((today.getDay() + 6) % 7));
          try {
            const saved = JSON.parse(localStorage.getItem(semesterStorageKey) || "null");
            const start = parseLocalDate(saved?.start);
            const weeks = Number(saved?.weeks);
            return { start: start ? localDateString(start) : localDateString(monday), weeks: Number.isInteger(weeks) && weeks >= 1 && weeks <= 52 ? weeks : 16 };
          } catch (storageError) {
            console.error("Could not load semester settings.", storageError);
            return { start: localDateString(monday), weeks: 16 };
          }
        }
        function normalizeCourses(saved) {
          if (!Array.isArray(saved)) return [];
          const normalized = saved.filter(item =>
              item && typeof item.id === "string" && typeof item.name === "string" &&
              typeof item.venue === "string" && Number.isInteger(item.day) &&
              item.day >= 0 && item.day < days.length && validTime(item.start) && validTime(item.end) &&
              minutes(item.start) >= 8 * 60 && minutes(item.end) <= 20 * 60 && minutes(item.end) > minutes(item.start)
            ).map(item => ({
              ...item,
              type: item.type === "tutorial" ? "tutorial" : "lecture",
              format: item.format === "online" ? "online" : "physical",
              color: validColor(item.color) ? item.color : colorForName(item.name)
            }));
          const colorsByName = new Map();
          return normalized.map(course => {
            const key = course.name.trim().toLocaleLowerCase();
            if (!colorsByName.has(key)) colorsByName.set(key, course.color);
            return { ...course, color: colorsByName.get(key) };
          });
        }
        function validTime(value) { return typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value); }
        function validColor(value) { return typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value); }
        function setSaveStatus(state, label) {
          autoSaveStatus.dataset.state = state;
          autoSaveLabel.textContent = label;
        }
        function saveCourses() {
          try {
            localStorage.setItem(storageKey, JSON.stringify(courses));
            setSaveStatus("saved", "Auto-saved");
          } catch (storageError) {
            console.error("Could not save timetable.", storageError);
            setSaveStatus("error", "Save failed");
            showToast("Could not save your timetable in this browser.");
          }
        }
        function savePreference(key, value) {
          try {
            localStorage.setItem(key, value);
            setSaveStatus("saved", "Auto-saved");
          } catch (storageError) {
            console.error("Could not save preference.", storageError);
            setSaveStatus("error", "Save failed");
            showToast("Could not save your preference in this browser.");
          }
        }
        function saveCollection(key, collection) {
          try {
            localStorage.setItem(key, JSON.stringify(collection));
            setSaveStatus("saved", "Auto-saved");
          } catch (storageError) {
            console.error(`Could not save data for ${key}.`, storageError);
            setSaveStatus("error", "Save failed");
            showToast("Could not save this study data in your browser.");
          }
        }
        function saveNote() {
          clearTimeout(noteSaveTimer);
          notesSaveStatus.dataset.state = "saving";
          notesSaveLabel.textContent = "Saving…";
          renderNoteWordCount();
          noteSaveTimer = setTimeout(() => {
            try {
              localStorage.setItem(notesStorageKey, JSON.stringify({
                title: noteTitleInput.value,
                content: serializeNoteHtml(),
                format: "rich-html"
              }));
              notesSaveStatus.dataset.state = "saved";
              notesSaveLabel.textContent = "Saved in this browser";
            } catch (storageError) {
              console.error("Could not save your notes.", storageError);
              notesSaveStatus.dataset.state = "error";
              notesSaveLabel.textContent = "Save failed";
            }
          }, 250);
        }
        function saveSemesterSettings() {
          const settings = { start: semesterStartInput.value, weeks: Number(semesterWeeksInput.value) };
          if (!parseLocalDate(settings.start) || !Number.isInteger(settings.weeks) || settings.weeks < 1 || settings.weeks > 52) return;
          try {
            localStorage.setItem(semesterStorageKey, JSON.stringify(settings));
            setSaveStatus("saved", "Auto-saved");
          } catch (storageError) {
            console.error("Could not save semester settings.", storageError);
            setSaveStatus("error", "Save failed");
            showToast("Could not save your semester settings.");
          }
          renderSemesterProgress();
          renderWeek();
        }
        function minutes(value) {
          const [hours, mins] = value.split(":").map(Number);
          return hours * 60 + mins;
        }
        function colorForName(name) {
          let hash = 0;
          for (const character of name.trim().toLocaleLowerCase()) hash = Math.imul(hash, 31) + character.charCodeAt(0) | 0;
          return palette[Math.abs(hash) % palette.length];
        }
        function colorForCourse(course) {
          return validColor(course.color) ? course.color : colorForName(course.name);
        }
        function selectedColorForName(name, fallback) {
          const normalizedName = name.trim().toLocaleLowerCase();
          return courses.find(course => course.name.trim().toLocaleLowerCase() === normalizedName)?.color || fallback;
        }
        function renderColorPicker() {
          courseColorPicker.replaceChildren();
          palette.forEach((color, index) => {
            const swatch = document.createElement("button");
            swatch.type = "button";
            swatch.className = "course-color-swatch";
            swatch.style.setProperty("--swatch", color);
            swatch.dataset.color = color;
            swatch.setAttribute("role", "radio");
            const selected = color.toLowerCase() === selectedCourseColor.toLowerCase();
            swatch.setAttribute("aria-label", `Course color ${index + 1} (${color})`);
            swatch.setAttribute("aria-checked", String(selected));
            swatch.tabIndex = selected ? 0 : -1;
            swatch.addEventListener("click", () => {
              selectedCourseColor = color;
              renderColorPicker();
            });
            swatch.addEventListener("keydown", event => {
              const delta = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1
                : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0;
              if (!delta) return;
              event.preventDefault();
              const nextIndex = (index + delta + palette.length) % palette.length;
              selectedCourseColor = palette[nextIndex];
              renderColorPicker();
              courseColorPicker.children[nextIndex].focus();
            });
            courseColorPicker.appendChild(swatch);
          });
        }
        function chooseCourseColor(color) {
          selectedCourseColor = validColor(color) ? color : palette[0];
          renderColorPicker();
        }
        function weekDate(dayIndex) {
          const now = new Date();
          const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7) + weekOffset * 7);
          monday.setDate(monday.getDate() + dayIndex);
          return monday;
        }
        function sanitizeNoteHtml(html) {
          const template = document.createElement("template");
          template.innerHTML = html;
          const allowed = new Set(["A", "B", "BLOCKQUOTE", "BR", "CODE", "DIV", "EM", "H1", "H2", "H3", "HR", "I", "LI", "OL", "P", "PRE", "S", "STRONG", "U", "UL"]);
          const clean = node => {
            if (node.nodeType === Node.TEXT_NODE) return document.createTextNode(node.textContent);
            if (node.nodeType !== Node.ELEMENT_NODE) return document.createDocumentFragment();
            if (["SCRIPT", "STYLE", "IFRAME", "OBJECT", "SVG", "MATH"].includes(node.tagName)) return document.createDocumentFragment();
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
        // ---- Code block editing ----
        // In the editor a block is an island (contenteditable=false) holding a language bar and an
        // editable <pre>. It is stored as <pre data-language="…">plain code</pre>.
        function codeTextOf(pre) {
          return pre.textContent.replace(/\n$/, "");
        }
        function textOffsetIn(element, container, offset) {
          const range = document.createRange();
          range.selectNodeContents(element);
          range.setEnd(container, offset);
          return range.toString().length;
        }
        function codeSelectionIn(pre) {
          const selection = window.getSelection();
          if (!selection.rangeCount) return null;
          const range = selection.getRangeAt(0);
          if (!pre.contains(range.startContainer) || !pre.contains(range.endContainer)) return null;
          const length = codeTextOf(pre).length;
          return {
            start: Math.min(textOffsetIn(pre, range.startContainer, range.startOffset), length),
            end: Math.min(textOffsetIn(pre, range.endContainer, range.endOffset), length)
          };
        }
        function placeCaret(element, offset) {
          const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
          const range = document.createRange();
          let remaining = offset;
          let node;
          let placed = false;
          while ((node = walker.nextNode())) {
            if (remaining <= node.length) { range.setStart(node, remaining); placed = true; break; }
            remaining -= node.length;
          }
          if (!placed) { range.selectNodeContents(element); range.collapse(false); }
          range.collapse(true);
          const selection = window.getSelection();
          selection.removeAllRanges();
          selection.addRange(range);
        }
        function renderCode(pre, code, caret = null) {
          const language = pre.closest(".code-block")?.dataset.language || "plaintext";
          // The trailing newline keeps an empty last line visible and is never part of the code.
          pre.innerHTML = highlightCode(code, language) + "\n";
          if (caret !== null) placeCaret(pre, caret);
        }
        function createCodeBlock(language, code) {
          const block = document.createElement("div");
          block.className = "code-block";
          block.contentEditable = "false";
          block.dataset.language = language;
          const bar = document.createElement("div");
          bar.className = "code-block-bar";
          const select = document.createElement("select");
          select.className = "code-block-language";
          select.setAttribute("aria-label", "Code language");
          Object.entries(codeLanguages).forEach(([id, definition]) => select.add(new Option(definition.label, id, false, id === language)));
          const copy = document.createElement("button");
          copy.type = "button";
          copy.className = "code-block-copy";
          copy.textContent = "Copy";
          bar.append(select, copy);
          const pre = document.createElement("pre");
          pre.className = "code-block-code";
          pre.contentEditable = "true";
          pre.spellcheck = false;
          pre.setAttribute("role", "textbox");
          pre.setAttribute("aria-multiline", "true");
          pre.setAttribute("aria-label", `${codeLanguages[language].label} code`);
          block.append(bar, pre);
          renderCode(pre, code);
          return block;
        }
        function hydrateCodeBlocks() {
          noteContentInput.querySelectorAll("pre").forEach(pre => {
            if (pre.closest(".code-block")) return;
            const language = Object.hasOwn(codeLanguages, pre.dataset.language) ? pre.dataset.language : "plaintext";
            pre.replaceWith(createCodeBlock(language, pre.textContent.replace(/\n$/, "")));
          });
        }
        function serializeNoteHtml() {
          const clone = noteContentInput.cloneNode(true);
          clone.querySelectorAll(".code-block").forEach(block => {
            const pre = document.createElement("pre");
            pre.dataset.language = block.dataset.language;
            pre.textContent = codeTextOf(block.querySelector(".code-block-code"));
            block.replaceWith(pre);
          });
          return sanitizeNoteHtml(clone.innerHTML);
        }
        function setNoteHtml(html) {
          noteContentInput.innerHTML = html;
          hydrateCodeBlocks();
        }
        function noteAsPlainText() {
          // innerText needs layout, so render the stored form off-screen (no language menus or buttons).
          const box = document.createElement("div");
          box.style.cssText = "position:fixed;left:-10000px;top:0;width:640px;";
          box.innerHTML = serializeNoteHtml();
          document.body.appendChild(box);
          const text = box.innerText;
          box.remove();
          return text;
        }
        function insertCodeText(pre, text) {
          const selection = codeSelectionIn(pre);
          if (!selection) return;
          const code = codeTextOf(pre);
          renderCode(pre, code.slice(0, selection.start) + text + code.slice(selection.end), selection.start + text.length);
          saveNote();
        }
        const codeBracketPairs = { "{": "}", "(": ")", "[": "]" };
        function autoCloses(block, event) {
          // Every language except plain text closes brackets automatically.
          return block.dataset.language !== "plaintext" && !event.ctrlKey && !event.altKey && !event.metaKey;
        }
        function replaceCode(pre, code, start, end, text, caret) {
          renderCode(pre, code.slice(0, start) + text + code.slice(end), caret);
          saveNote();
        }
        function createEmptyParagraph() {
          const paragraph = document.createElement("p");
          paragraph.appendChild(document.createElement("br"));
          return paragraph;
        }
        function moveCaretAfterCodeBlock(block) {
          let next = block.nextElementSibling;
          if (!next || next.classList.contains("code-block")) {
            next = createEmptyParagraph();
            block.after(next);
          }
          noteContentInput.focus();
          const range = document.createRange();
          range.setStart(next, 0);
          range.collapse(true);
          const selection = window.getSelection();
          selection.removeAllRanges();
          selection.addRange(range);
        }
        function selectionIsInCode() {
          const node = window.getSelection().anchorNode;
          const element = node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement;
          return Boolean(element?.closest(".code-block"));
        }
        function insertCodeBlock() {
          const selection = window.getSelection();
          const anchor = selection.rangeCount && noteContentInput.contains(selection.anchorNode) ? selection.anchorNode : null;
          if (selectionIsInCode()) return;
          const selectedText = anchor ? selection.toString() : "";
          let topLevel = anchor === noteContentInput ? noteContentInput.childNodes[selection.anchorOffset - 1] || null : anchor;
          while (topLevel && topLevel.parentNode !== noteContentInput) topLevel = topLevel.parentNode;
          if (selectedText) selection.deleteFromDocument();
          const block = createCodeBlock(lastCodeLanguage, selectedText);
          const emptyLine = topLevel?.nodeType === Node.ELEMENT_NODE && !topLevel.textContent.trim() && !topLevel.matches(".code-block");
          if (emptyLine) topLevel.replaceWith(block);
          else if (topLevel) topLevel.after(block);
          else noteContentInput.append(block);
          if (!block.nextElementSibling) block.after(createEmptyParagraph());
          const pre = block.querySelector(".code-block-code");
          pre.focus();
          placeCaret(pre, codeTextOf(pre).length);
          saveNote();
        }
        function appendInlineMarkdown(parent, text) {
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
        function markdownToSafeHtml(markdown) {
          const container = document.createElement("div");
          let paragraph = [];
          let list = null;
          let codeLines = null;
          let codeLanguageId = "plaintext";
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
        function noteAsMarkdown() {
          const container = document.createElement("div");
          container.innerHTML = serializeNoteHtml();
          return [...container.childNodes].map(node => {
            if (node.nodeType === Node.TEXT_NODE) return node.textContent.trim();
            if (node.nodeType !== Node.ELEMENT_NODE) return "";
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
        function renderNoteWordCount() {
          const words = noteAsPlainText().trim().match(/\S+/g)?.length || 0;
          document.getElementById("note-word-count").textContent = `${words} word${words === 1 ? "" : "s"}`;
        }
        function downloadNote(extension) {
          const safeName = noteTitleInput.value.trim()
            .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "")
            .replace(/\s+/g, "-")
            .replace(/[. ]+$/g, "")
            .slice(0, 80) || "study-notes";
          const content = extension === "md" ? noteAsMarkdown() : noteAsPlainText().replace(/\n{3,}/g, "\n\n").trim();
          const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
          const url = URL.createObjectURL(blob);
          const link = document.createElement("a");
          link.href = url;
          link.download = `${safeName}.${extension}`;
          link.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
          showToast(`Note downloaded as .${extension}`);
        }
        function renderSemesterProgress() {
          const start = parseLocalDate(semesterStartInput.value);
          const weeks = Number(semesterWeeksInput.value);
          if (!start || !Number.isInteger(weeks) || weeks < 1 || weeks > 52) return;
          const today = new Date();
          today.setHours(0, 0, 0, 0);
          const elapsedDays = dateOrdinal(today) - dateOrdinal(start);
          const totalDays = weeks * 7;
          const completed = Math.max(0, Math.min(100, Math.round(elapsedDays / totalDays * 100)));
          const elapsedWeeks = Math.max(0, Math.floor(elapsedDays / 7) + 1);
          const label = elapsedDays < 0
            ? `Starts in ${Math.ceil(-elapsedDays / 7)} week${Math.ceil(-elapsedDays / 7) === 1 ? "" : "s"} · 0% done`
            : elapsedDays >= totalDays
              ? "Semester complete · 100% done"
              : `Week ${elapsedWeeks} of ${weeks} · ${completed}% done`;
          document.getElementById("semester-progress-fill").style.width = `${completed}%`;
          document.getElementById("semester-progress").setAttribute("aria-valuenow", String(completed));
          document.getElementById("semester-progress-label").textContent = label;
        }
        function renderWeek() {
          const visibleDayCount = weekendToggle.checked ? days.length : 5;
          const visibleCourses = courses.filter(course => course.day < visibleDayCount);
          const firstDate = weekDate(0);
          const lastDate = weekDate(visibleDayCount - 1);
          const dateFormat = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
          const dayNumberFormat = new Intl.DateTimeFormat(undefined, { day: "numeric" });
          document.getElementById("week-label").textContent = `${dateFormat.format(firstDate)} – ${dateFormat.format(lastDate)}`;
          const columnsStyle = `57px repeat(${visibleDayCount}, minmax(105px, 1fr))`;
          headings.style.gridTemplateColumns = columnsStyle;
          headings.style.setProperty("--visible-day-count", visibleDayCount);
          calendarBody.style.gridTemplateColumns = columnsStyle;
          calendarBody.style.setProperty("--visible-day-count", visibleDayCount);
          document.querySelector(".timetable").style.minWidth = `${57 + visibleDayCount * 105}px`;
          headings.innerHTML = '<div></div>' + days.slice(0, visibleDayCount).map((day, index) => {
            const date = weekDate(index);
            const isToday = date.toDateString() === new Date().toDateString();
            return `<div class="day-heading${isToday ? " today" : ""}">${day}<strong>${dayNumberFormat.format(date)}</strong></div>`;
          }).join("");
          calendarBody.querySelectorAll(".day-column").forEach(column => column.remove());
          const timeColumn = document.getElementById("time-column");
          timeColumn.innerHTML = Array.from({ length: 12 }, (_, i) => {
            const hour = i + 8;
            return `<div class="time-label">${hour < 12 ? hour + " AM" : hour === 12 ? "12 PM" : (hour - 12) + " PM"}</div>`;
          }).join("");
          for (let day = 0; day < visibleDayCount; day++) {
            const column = document.createElement("div");
            column.className = "day-column";
            column.dataset.day = String(day);
            if (weekDate(day).toDateString() === new Date().toDateString()) column.classList.add("today");
            const dayCourses = courses.filter(course => course.day === day);
            dayCourses.forEach(course => {
              const start = minutes(course.start);
              const end = minutes(course.end);
              const pixelsPerMinute = 56 / 60;
              const top = (start - 8 * 60) * pixelsPerMinute;
              const height = (end - start) * pixelsPerMinute;
              const color = colorForCourse(course);
              const card = document.createElement("button");
              card.type = "button";
              card.className = "course-card" + (height < 58 ? " compact" : "");
              card.style.cssText = `--course-start-offset:${start - 8 * 60};--course-duration:${end - start};--course-bg:color-mix(in srgb, ${color} 27%, var(--paper));--course-color:${color};--course-text:var(--ink)`;
              card.style.animationDelay = `${dayCourses.indexOf(course) * 35}ms`;
              card.dataset.courseId = course.id;
              const formatLabel = course.format === "online" ? "Online" : "In person";
              const typeLabel = course.type === "tutorial" ? "Tutorial" : "Lecture";
              card.setAttribute("aria-label", `${course.name}, ${typeLabel}, ${formatLabel}, ${course.start} to ${course.end}, ${course.venue}. Select to edit.`);
              card.innerHTML = `<div class="course-name"></div><div class="course-meta"></div>`;
              card.querySelector(".course-name").textContent = course.name;
              card.querySelector(".course-meta").textContent = `${typeLabel} · ${formatLabel} · ${formatTime(course.start)} – ${formatTime(course.end)} · ${course.venue}`;
              card.addEventListener("click", () => editCourse(course.id));
              column.appendChild(card);
            });
            calendarBody.appendChild(column);
          }
          if (visibleCourses.length === 0) {
            const empty = document.createElement("div");
            empty.className = "empty-state";
            empty.innerHTML = `<div><span>✳</span>${courses.length && !weekendToggle.checked ? "Your weekday schedule is clear.<br>Weekend classes are hidden." : "Your week is wide open.<br>Add a course to get started."}</div>`;
            calendarBody.appendChild(empty);
          } else {
            const empty = calendarBody.querySelector(".empty-state");
            if (empty) empty.remove();
          }
          document.getElementById("course-count").textContent = String(courses.length);
          const totalMinutes = courses.reduce((total, course) => total + minutes(course.end) - minutes(course.start), 0);
          document.getElementById("hours-count").textContent = `${Math.floor(totalMinutes / 60)}h${totalMinutes % 60 ? ` ${totalMinutes % 60}m` : ""}`;
        }
        function formatTime(value) {
          const [hour, minute] = value.split(":").map(Number);
          return `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
        }
        function showToast(message) {
          toast.textContent = message;
          toast.classList.add("visible");
          clearTimeout(toastTimer);
          toastTimer = setTimeout(() => toast.classList.remove("visible"), 2500);
        }
        function showPage(page) {
          const pages = {
            planner: ["planner-page", "planner-tab", "#timetable"],
            study: ["study-page", "study-tab", "#study-hub"],
            notes: ["notes-page", "notes-tab", "#notes"]
          };
          const selectedPage = pages[page] ? page : "planner";
          Object.entries(pages).forEach(([name, [pageId, tabId]]) => {
            document.getElementById(pageId).hidden = name !== selectedPage;
            document.getElementById(tabId).setAttribute("aria-selected", String(name === selectedPage));
          });
          const nextHash = pages[selectedPage][2];
          if (window.location.hash !== nextHash) window.history.replaceState(null, "", nextHash);
        }
        function renderExams() {
          const list = document.getElementById("exam-list");
          list.replaceChildren();
          const today = new Date();
          today.setHours(0, 0, 0, 0);
          const validExams = exams.filter(exam => exam && typeof exam.id === "string" && typeof exam.name === "string" && parseLocalDate(exam.date))
            .sort((a, b) => a.date.localeCompare(b.date));
          if (!validExams.length) {
            const empty = document.createElement("p");
            empty.className = "study-empty";
            empty.textContent = "No exams yet. Add one to start your countdown.";
            list.appendChild(empty);
            return;
          }
          validExams.forEach(exam => {
            const examDate = parseLocalDate(exam.date);
            const daysAway = dateOrdinal(examDate) - dateOrdinal(today);
            const item = document.createElement("div");
            item.className = "exam-item";
            const copy = document.createElement("div");
            copy.style.minWidth = "0";
            copy.style.flex = "1";
            const title = document.createElement("div");
            title.className = "exam-title";
            title.textContent = exam.name;
            const date = document.createElement("div");
            date.className = "exam-date";
            date.textContent = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(examDate);
            const countdown = document.createElement("div");
            countdown.className = "exam-countdown";
            countdown.textContent = daysAway === 0 ? "Today" : daysAway === 1 ? "Tomorrow" : daysAway > 0 ? `In ${daysAway} days` : `${Math.abs(daysAway)} days ago`;
            const remove = document.createElement("button");
            remove.className = "exam-remove";
            remove.type = "button";
            remove.textContent = "×";
            remove.setAttribute("aria-label", `Remove ${exam.name}`);
            remove.addEventListener("click", () => {
              exams = exams.filter(item => item.id !== exam.id);
              saveCollection(examsStorageKey, exams);
              renderExams();
            });
            copy.append(title, date);
            item.append(copy, countdown, remove);
            list.appendChild(item);
          });
        }
        function renderTodos() {
          const list = document.getElementById("todo-list");
          list.replaceChildren();
          const validTodos = todos.filter(todo => todo && typeof todo.id === "string" && typeof todo.title === "string" && parseLocalDate(todo.deadline))
            .sort((a, b) => Number(a.done) - Number(b.done) || a.deadline.localeCompare(b.deadline));
          if (!validTodos.length) {
            const empty = document.createElement("p");
            empty.className = "study-empty";
            empty.textContent = "Your list is clear. Add a task when you are ready.";
            list.appendChild(empty);
            return;
          }
          const today = localDateString(new Date());
          validTodos.forEach(todo => {
            const item = document.createElement("div");
            item.className = `todo-item${todo.done ? " completed" : ""}`;
            const checkbox = document.createElement("input");
            checkbox.type = "checkbox";
            checkbox.checked = Boolean(todo.done);
            checkbox.setAttribute("aria-label", `Mark ${todo.title} as ${todo.done ? "incomplete" : "complete"}`);
            checkbox.addEventListener("change", () => {
              todos = todos.map(entry => entry.id === todo.id ? { ...entry, done: checkbox.checked } : entry);
              saveCollection(todosStorageKey, todos);
              renderTodos();
            });
            const copy = document.createElement("div");
            copy.className = "todo-copy";
            const title = document.createElement("div");
            title.className = "todo-title";
            title.textContent = todo.title;
            const deadline = document.createElement("div");
            deadline.className = `todo-deadline${!todo.done && todo.deadline < today ? " todo-overdue" : ""}`;
            const deadlineDate = parseLocalDate(todo.deadline);
            deadline.textContent = `${!todo.done && todo.deadline < today ? "Overdue · " : "Due "}${new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(deadlineDate)}`;
            const remove = document.createElement("button");
            remove.className = "todo-remove";
            remove.type = "button";
            remove.textContent = "×";
            remove.setAttribute("aria-label", `Remove task ${todo.title}`);
            remove.addEventListener("click", () => {
              todos = todos.filter(entry => entry.id !== todo.id);
              saveCollection(todosStorageKey, todos);
              renderTodos();
            });
            copy.append(title, deadline);
            item.append(checkbox, copy, remove);
            list.appendChild(item);
          });
        }
        function timerDuration(mode) {
          const value = Number(document.getElementById(mode === "focus" ? "focus-minutes" : "break-minutes").value);
          return Math.min(mode === "focus" ? 90 : 30, Math.max(1, Number.isFinite(value) ? value : mode === "focus" ? 25 : 5)) * 60;
        }
        function renderPomodoro() {
          const minutes = Math.floor(timerRemaining / 60);
          const seconds = timerRemaining % 60;
          document.getElementById("pomodoro-time").textContent = `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
          document.getElementById("pomodoro-mode").textContent = timerMode === "focus" ? "Focus time" : "Break time";
          document.getElementById("pomodoro-toggle").textContent = timerRunning ? "Pause" : timerRemaining === timerDuration(timerMode) ? `Start ${timerMode}` : "Resume";
          const progress = Math.max(0, Math.min(100, (1 - timerRemaining / timerDuration(timerMode)) * 100));
          document.getElementById("pomodoro-clock").style.setProperty("--timer-progress", `${progress}%`);
        }
        function stopPomodoroInterval() {
          if (timerInterval !== null) clearInterval(timerInterval);
          timerInterval = null;
        }
        function preparePomodoroAudio() {
          const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
          if (!AudioContextConstructor) {
            showToast("This browser does not support the focus timer chime.");
            return Promise.resolve(false);
          }
          try {
            if (!audioContext) audioContext = new AudioContextConstructor();
            if (audioContext.state === "suspended") {
              return audioContext.resume().then(() => audioContext.state === "running").catch(audioError => {
                console.error("Could not enable the Pomodoro chime.", audioError);
                showToast("Allow audio in your browser to hear the timer chime.");
                return false;
              });
            }
            return Promise.resolve(audioContext.state === "running");
          } catch (audioError) {
            console.error("Could not enable the Pomodoro chime.", audioError);
            showToast("Could not enable the timer chime in this browser.");
            return Promise.resolve(false);
          }
        }
        function playPomodoroChime() {
          if (!audioContext || audioContext.state !== "running") return;
          const notes = [880, 1174.66, 1396.91, 1760, 1396.91, 1760];
          const startAt = audioContext.currentTime;
          notes.forEach((frequency, index) => {
            const noteStart = startAt + index * 0.3;
            [[frequency, "sine", 0.3], [frequency * 2, "triangle", 0.08]].forEach(([tone, shape, peak]) => {
              const oscillator = audioContext.createOscillator();
              const volume = audioContext.createGain();
              oscillator.type = shape;
              oscillator.frequency.value = tone;
              volume.gain.setValueAtTime(0.0001, noteStart);
              volume.gain.exponentialRampToValueAtTime(peak, noteStart + 0.025);
              volume.gain.exponentialRampToValueAtTime(0.0001, noteStart + 0.48);
              oscillator.connect(volume);
              volume.connect(audioContext.destination);
              oscillator.start(noteStart);
              oscillator.stop(noteStart + 0.5);
            });
          });
        }
        function tickPomodoro() {
          timerRemaining = Math.max(0, Math.ceil((timerDeadline - Date.now()) / 1000));
          if (timerRemaining === 0) {
            timerRunning = false;
            stopPomodoroInterval();
            if (pomodoroChimeToggle.checked) playPomodoroChime();
            timerMode = timerMode === "focus" ? "break" : "focus";
            timerRemaining = timerDuration(timerMode);
            showToast(timerMode === "break" ? "Focus session complete. Take a break!" : "Break is over. Ready to focus?");
          }
          renderPomodoro();
        }
        function savePomodoroSettings() {
          const focus = document.getElementById("focus-minutes");
          const pause = document.getElementById("break-minutes");
          focus.value = String(Math.min(90, Math.max(1, Number(focus.value) || 25)));
          pause.value = String(Math.min(30, Math.max(1, Number(pause.value) || 5)));
          timerRunning = false;
          stopPomodoroInterval();
          timerRemaining = timerDuration(timerMode);
          renderPomodoro();
        }
        function resetForm() {
          editingId = null;
          form.reset();
          courseStart.value = "09:00";
          courseEnd.value = "10:00";
          chooseCourseColor(palette[0]);
          updateVenueField();
          document.getElementById("form-title").textContent = "Add a course";
          document.getElementById("submit-button").innerHTML = 'Add to timetable <span class="button-icon">↗</span>';
          document.getElementById("delete-course-button").hidden = true;
          error.style.display = "none";
        }
        function editCourse(id) {
          const course = courses.find(item => item.id === id);
          if (!course) return;
          if (course.day >= 5 && !weekendToggle.checked) {
            weekendToggle.checked = true;
            savePreference(weekendStorageKey, "true");
            updateWeekendOptions();
            renderWeek();
          }
          editingId = id;
          courseName.value = course.name;
          courseType.value = course.type || "lecture";
          courseVenue.value = course.venue;
          courseDay.value = String(course.day);
          courseStart.value = course.start;
          courseEnd.value = course.end;
          courseFormat.value = course.format || "physical";
          chooseCourseColor(colorForCourse(course));
          updateVenueField();
          document.getElementById("form-title").textContent = "Edit course";
          document.getElementById("submit-button").innerHTML = 'Save changes <span class="button-icon">↗</span>';
          document.getElementById("delete-course-button").hidden = false;
          error.style.display = "none";
          courseName.focus();
          if (window.matchMedia("(max-width: 760px)").matches) document.querySelector(".form-panel").scrollIntoView({ behavior: "smooth", block: "center" });
        }
        function updateWeekendOptions() {
          [...courseDay.options].forEach(option => {
            if (Number(option.value) >= 5) {
              option.disabled = !weekendToggle.checked;
              option.textContent = weekendToggle.checked ? days[Number(option.value)] : `${days[Number(option.value)]} (enable weekends)`;
            }
          });
        }
        function updateVenueField() {
          const online = courseFormat.value === "online";
          venueLabel.textContent = online ? "Platform or meeting link" : "Venue";
          courseVenue.placeholder = online ? "e.g. Zoom · course.example.edu" : "e.g. Arts Building · 204";
        }
        function icalEscape(value) {
          return value.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
        }
        function foldIcalLine(line) {
          const chunks = [];
          let current = "";
          let byteLength = 0;
          for (const character of line) {
            const size = new TextEncoder().encode(character).length;
            if (byteLength + size > 75) {
              chunks.push(current);
              current = " ";
              byteLength = 1;
            }
            current += character;
            byteLength += size;
          }
          chunks.push(current);
          return chunks.join("\r\n");
        }
        function icalDateTime(date, time) {
          return `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}${String(date.getDate()).padStart(2, "0")}T${time.replace(":", "")}00`;
        }
        function nextCourseDate(day, start) {
          const now = new Date();
          const date = new Date(now.getFullYear(), now.getMonth(), now.getDate());
          let daysAhead = (day - ((now.getDay() + 6) % 7) + 7) % 7;
          if (daysAhead === 0 && minutes(start) <= now.getHours() * 60 + now.getMinutes()) daysAhead = 7;
          date.setDate(date.getDate() + daysAhead);
          return date;
        }
        function exportCalendar() {
          const dayCodes = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"];
          const exportEndDate = calendarEndInput.value ? parseLocalDate(calendarEndInput.value) : null;
          if (calendarEndInput.value && !exportEndDate) {
            showToast("Choose a valid calendar export end date.");
            return;
          }
          const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
          const lines = [
            "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Weekwise//Timetable//EN",
            "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "X-WR-CALNAME:Weekwise timetable",
            "X-WR-CALDESC:Weekly class timetable exported from Weekwise"
          ];
          let omittedCourses = 0;
          courses.forEach(course => {
            const startDate = nextCourseDate(course.day, course.start);
            if (exportEndDate && dateOrdinal(startDate) > dateOrdinal(exportEndDate)) {
              omittedCourses++;
              return;
            }
            const untilRule = exportEndDate
              ? `;UNTIL=${localDateString(exportEndDate).replace(/-/g, "")}T235959`
              : "";
            lines.push(
              "BEGIN:VEVENT",
              `UID:${course.id}@weekwise.app`,
              `DTSTAMP:${stamp}`,
              `DTSTART:${icalDateTime(startDate, course.start)}`,
              `DTEND:${icalDateTime(startDate, course.end)}`,
              `RRULE:FREQ=WEEKLY;BYDAY=${dayCodes[course.day]}${untilRule}`,
              `SUMMARY:${icalEscape(course.name)}`,
              `LOCATION:${icalEscape(course.venue)}`,
              `DESCRIPTION:${icalEscape(`${course.type === "tutorial" ? "Tutorial" : "Lecture"} · ${course.format === "online" ? "Online class" : "In-person class"} at ${course.venue}`)}`,
              "END:VEVENT"
            );
          });
          lines.push("END:VCALENDAR");
          const blob = new Blob([lines.map(foldIcalLine).join("\r\n") + "\r\n"], { type: "text/calendar;charset=utf-8" });
          const url = URL.createObjectURL(blob);
          const link = document.createElement("a");
          link.href = url;
          link.download = "weekwise-timetable.ics";
          link.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
          showToast(omittedCourses
            ? `Calendar exported; ${omittedCourses} class${omittedCourses === 1 ? "" : "es"} start after the end date.`
            : "Recurring calendar file exported");
        }

        form.addEventListener("submit", event => {
          event.preventDefault();
          const name = courseName.value.trim();
          const type = courseType.value === "tutorial" ? "tutorial" : "lecture";
          const venue = courseVenue.value.trim();
          const format = courseFormat.value === "online" ? "online" : "physical";
          const color = editingId ? selectedCourseColor : selectedColorForName(name, selectedCourseColor);
          const day = Number(courseDay.value);
          const start = courseStart.value;
          const end = courseEnd.value;
          if (!name || !venue) {
            error.textContent = format === "online" ? "Add a course name and online platform or meeting link to continue." : "Add a course name and venue to continue.";
            error.style.display = "block";
            return;
          }
          if (!validTime(start) || !validTime(end) || minutes(end) <= minutes(start)) {
            error.textContent = "The end time must be later than the start time.";
            error.style.display = "block";
            return;
          }
          if (minutes(start) < 8 * 60 || minutes(end) > 20 * 60) {
            error.textContent = "Choose times between 8:00 AM and 8:00 PM.";
            error.style.display = "block";
            return;
          }
          if (!Number.isInteger(day) || day < 0 || day >= days.length || (day >= 5 && !weekendToggle.checked)) {
            error.textContent = "Enable weekends before scheduling a Saturday or Sunday class.";
            error.style.display = "block";
            return;
          }
          const overlapping = courses.some(course => course.id !== editingId && course.day === day &&
            minutes(start) < minutes(course.end) && minutes(end) > minutes(course.start));
          if (overlapping) {
            error.textContent = "This class overlaps another course on that day.";
            error.style.display = "block";
            return;
          }
          const wasEditing = Boolean(editingId);
          if (editingId) {
            const updatedName = name.toLocaleLowerCase();
            courses = courses.map(course => {
              if (course.id === editingId) return { ...course, name, type, venue, format, day, start, end, color };
              return course.name.trim().toLocaleLowerCase() === updatedName ? { ...course, color } : course;
            });
          } else {
            courses.push({ id: crypto.randomUUID(), name, type, venue, format, day, start, end, color: selectedColorForName(name, color) });
          }
          courses.sort((a, b) => a.day - b.day || minutes(a.start) - minutes(b.start));
          saveCourses();
          renderWeek();
          resetForm();
          showToast(wasEditing ? "Course updated" : "Course added to your week");
        });

        themeSelect.addEventListener("change", () => {
          document.body.dataset.theme = themeSelect.value;
          savePreference("weekwise-theme-v1", themeSelect.value);
        });
        courseName.addEventListener("input", () => {
          const matchingColor = selectedColorForName(courseName.value, "");
          if (matchingColor) chooseCourseColor(matchingColor);
        });
        weekendToggle.addEventListener("change", () => {
          updateWeekendOptions();
          savePreference(weekendStorageKey, String(weekendToggle.checked));
          renderWeek();
        });
        courseFormat.addEventListener("change", updateVenueField);
        [semesterStartInput, semesterWeeksInput].forEach(input => input.addEventListener("change", saveSemesterSettings));
        document.getElementById("previous-week").addEventListener("click", () => { weekOffset--; renderWeek(); });
        document.getElementById("next-week").addEventListener("click", () => { weekOffset++; renderWeek(); });
        document.getElementById("today-button").addEventListener("click", () => { weekOffset = 0; renderWeek(); });
        document.getElementById("planner-tab").addEventListener("click", () => showPage("planner"));
        document.getElementById("study-tab").addEventListener("click", () => showPage("study"));
        document.getElementById("notes-tab").addEventListener("click", () => showPage("notes"));
        window.addEventListener("hashchange", () => {
          const pages = { "#study-hub": "study", "#notes": "notes" };
          showPage(pages[window.location.hash] || "planner");
        });
        noteTitleInput.addEventListener("input", saveNote);
        noteContentInput.addEventListener("input", saveNote);
        noteContentInput.addEventListener("paste", event => {
          event.preventDefault();
          const text = (event.clipboardData?.getData("text/plain") || "").replace(/\r\n?/g, "\n");
          const pre = event.target.closest?.(".code-block-code");
          if (pre) insertCodeText(pre, text);
          else document.execCommand("insertText", false, text);
        });
        // Re-colour code as it is typed, keeping the caret where it was.
        noteContentInput.addEventListener("input", event => {
          const pre = event.target.closest?.(".code-block-code");
          if (!pre || event.isComposing) return;
          const selection = codeSelectionIn(pre);
          renderCode(pre, codeTextOf(pre), selection ? selection.end : null);
        });
        noteContentInput.addEventListener("compositionend", event => {
          const pre = event.target.closest?.(".code-block-code");
          if (!pre) return;
          const selection = codeSelectionIn(pre);
          renderCode(pre, codeTextOf(pre), selection ? selection.end : null);
          saveNote();
        });
        noteContentInput.addEventListener("keydown", event => {
          const pre = event.target.closest?.(".code-block-code");
          if (!pre && (event.key === "Backspace" || event.key === "Delete")) {
            // Stop the browser from deleting a whole code block when backspacing into it.
            const selection = window.getSelection();
            if (!selection.rangeCount || !selection.isCollapsed) return;
            const range = selection.getRangeAt(0);
            let line = range.startContainer;
            while (line && line.parentNode !== noteContentInput) line = line.parentNode;
            if (!line || line.nodeType !== Node.ELEMENT_NODE) return;
            const beforeCaret = textOffsetIn(line, range.startContainer, range.startOffset);
            const neighbour = event.key === "Backspace" ? line.previousElementSibling : line.nextElementSibling;
            const atEdge = event.key === "Backspace" ? beforeCaret === 0 : beforeCaret >= line.textContent.length;
            if (atEdge && neighbour?.classList.contains("code-block")) {
              event.preventDefault();
              if (event.key === "Backspace" && !line.textContent.trim()) line.remove();
              const target = neighbour.querySelector(".code-block-code");
              target.focus();
              placeCaret(target, event.key === "Backspace" ? codeTextOf(target).length : 0);
              saveNote();
            }
            return;
          }
          if (!pre || event.isComposing) return;
          const block = pre.closest(".code-block");
          const selection = codeSelectionIn(pre);
          const code = codeTextOf(pre);
          if (event.key === "Tab" && !event.shiftKey) {
            event.preventDefault();
            insertCodeText(pre, "    ");
          } else if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
            event.preventDefault();
            moveCaretAfterCodeBlock(block);
          } else if (event.key === "Enter") {
            event.preventDefault();
            const caret = selection ? selection.start : code.length;
            const lineStart = code.lastIndexOf("\n", caret - 1) + 1;
            const indent = code.slice(lineStart).match(/^[ \t]*/)[0];
            const opensBlock = /[:{[(]\s*$/.test(code.slice(lineStart, caret));
            const end = selection ? selection.end : caret;
            if (selection && selection.start === end && codeBracketPairs[code[caret - 1]] === code[caret]) {
              // Enter between a pair like {} puts the closer on its own line with the caret indented inside.
              const inner = "\n" + indent + "    ";
              replaceCode(pre, code, caret, caret, inner + "\n" + indent, caret + inner.length);
            } else {
              insertCodeText(pre, "\n" + indent + (opensBlock ? "    " : ""));
            }
          } else if (autoCloses(block, event) && selection && codeBracketPairs[event.key]) {
            // Typing an opening bracket adds its closer. With code selected, the selection is wrapped.
            const { start, end } = selection;
            const closer = codeBracketPairs[event.key];
            if (start !== end) {
              event.preventDefault();
              replaceCode(pre, code, start, end, event.key + code.slice(start, end) + closer, end + 2);
            } else if (/^(?:\s|[)\]};,]|$)/.test(code.slice(start, start + 1))) {
              event.preventDefault();
              replaceCode(pre, code, start, start, event.key + closer, start + 1);
            }
          } else if (["}", "]", ")"].includes(event.key) && selection && selection.start === selection.end) {
            if (autoCloses(block, event) && code[selection.start] === event.key) {
              // The closer is already there (added automatically), so step over it instead of doubling it.
              event.preventDefault();
              placeCaret(pre, selection.start + 1);
              return;
            }
            // A closing bracket typed on a blank, indented line drops back one level.
            const lineStart = code.lastIndexOf("\n", selection.start - 1) + 1;
            const beforeCaret = code.slice(lineStart, selection.start);
            if (beforeCaret.length >= 4 && /^ +$/.test(beforeCaret)) {
              event.preventDefault();
              const next = code.slice(0, selection.start - 4) + event.key + code.slice(selection.start);
              renderCode(pre, next, selection.start - 3);
              saveNote();
            }
          } else if (event.key === "ArrowDown" && selection && selection.start === selection.end && selection.end >= code.length) {
            event.preventDefault();
            moveCaretAfterCodeBlock(block);
          } else if (event.key === "Backspace" && !code) {
            event.preventDefault();
            const paragraph = createEmptyParagraph();
            block.replaceWith(paragraph);
            noteContentInput.focus();
            const range = document.createRange();
            range.setStart(paragraph, 0);
            range.collapse(true);
            window.getSelection().removeAllRanges();
            window.getSelection().addRange(range);
            saveNote();
          } else if ((event.key === "Backspace" || event.key === "Delete") && selection && !event.ctrlKey && !event.altKey && !event.metaKey) {
            // Deleting is done here so the browser never removes the block's hidden end-of-code newline.
            event.preventDefault();
            let { start, end } = selection;
            if (start === end) {
              if (event.key === "Backspace") {
                // Backspace inside an empty pair like {} removes both brackets.
                if (codeBracketPairs[code[start - 1]] && codeBracketPairs[code[start - 1]] === code[start]) end += 1;
                start = Math.max(0, start - 1);
              } else end = Math.min(code.length, end + 1);
            }
            renderCode(pre, code.slice(0, start) + code.slice(end), start);
            saveNote();
          }
        });
        // Keep the caret inside the code itself, never after the hidden end-of-code newline.
        document.addEventListener("selectionchange", () => {
          const selection = window.getSelection();
          if (!selection.rangeCount || !selection.isCollapsed) return;
          const node = selection.anchorNode;
          const pre = (node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement)?.closest(".code-block-code");
          if (!pre) return;
          const length = codeTextOf(pre).length;
          if (textOffsetIn(pre, node, selection.anchorOffset) > length) placeCaret(pre, length);
        });
        noteContentInput.addEventListener("change", event => {
          if (!event.target.matches(".code-block-language")) return;
          const block = event.target.closest(".code-block");
          const pre = block.querySelector(".code-block-code");
          block.dataset.language = event.target.value;
          lastCodeLanguage = event.target.value;
          pre.setAttribute("aria-label", `${codeLanguages[event.target.value].label} code`);
          renderCode(pre, codeTextOf(pre));
          saveNote();
        });
        noteContentInput.addEventListener("click", event => {
          const copyButton = event.target.closest?.(".code-block-copy");
          if (!copyButton) return;
          const code = codeTextOf(copyButton.closest(".code-block").querySelector(".code-block-code"));
          navigator.clipboard.writeText(code)
            .then(() => showToast("Code copied"))
            .catch(() => showToast("Couldn't copy. Select the code and press Ctrl+C."));
        });
        document.querySelectorAll(".note-format-button").forEach(button => {
          button.addEventListener("mousedown", event => event.preventDefault());
        });
        document.querySelectorAll(".note-format-button[data-command]").forEach(button => {
          button.addEventListener("click", () => {
            if (selectionIsInCode()) return;
            noteContentInput.focus();
            document.execCommand(button.dataset.command, false, null);
            saveNote();
          });
        });
        document.getElementById("note-code-button").addEventListener("click", () => {
          if (!noteContentInput.contains(window.getSelection().anchorNode)) noteContentInput.focus();
          insertCodeBlock();
        });
        document.getElementById("download-txt-button").addEventListener("click", () => downloadNote("txt"));
        document.getElementById("download-md-button").addEventListener("click", () => downloadNote("md"));
        document.getElementById("exam-form").addEventListener("submit", event => {
          event.preventDefault();
          const name = document.getElementById("exam-name").value.trim();
          const date = document.getElementById("exam-date").value;
          if (!name || !parseLocalDate(date)) return;
          exams.push({ id: crypto.randomUUID(), name, date });
          exams.sort((a, b) => a.date.localeCompare(b.date));
          saveCollection(examsStorageKey, exams);
          event.currentTarget.reset();
          renderExams();
          showToast("Exam countdown added");
        });
        document.getElementById("todo-form").addEventListener("submit", event => {
          event.preventDefault();
          const title = document.getElementById("todo-title-input").value.trim();
          const deadline = document.getElementById("todo-deadline-input").value;
          if (!title || !parseLocalDate(deadline)) return;
          todos.push({ id: crypto.randomUUID(), title, deadline, done: false });
          saveCollection(todosStorageKey, todos);
          event.currentTarget.reset();
          renderTodos();
          showToast("Task added to your list");
        });
        document.getElementById("pomodoro-toggle").addEventListener("click", () => {
          if (timerRunning) {
            tickPomodoro();
            timerRunning = false;
            stopPomodoroInterval();
          } else {
            if (pomodoroChimeToggle.checked) preparePomodoroAudio();
            timerDeadline = Date.now() + timerRemaining * 1000;
            timerRunning = true;
            timerInterval = setInterval(tickPomodoro, 250);
          }
          renderPomodoro();
        });
        document.getElementById("pomodoro-chime-preview").addEventListener("click", () => {
          preparePomodoroAudio().then(ready => {
            if (ready) playPomodoroChime();
          });
        });
        document.getElementById("pomodoro-reset").addEventListener("click", () => {
          timerRunning = false;
          stopPomodoroInterval();
          timerRemaining = timerDuration(timerMode);
          renderPomodoro();
        });
        ["focus-minutes", "break-minutes"].forEach(id => document.getElementById(id).addEventListener("change", savePomodoroSettings));
        pomodoroChimeToggle.addEventListener("change", () => {
          savePreference(chimeStorageKey, String(pomodoroChimeToggle.checked));
          if (pomodoroChimeToggle.checked) preparePomodoroAudio();
        });
        document.getElementById("clear-button").addEventListener("click", () => {
          if (!courses.length) { showToast("Your timetable is already clear"); return; }
          if (!window.confirm("Remove all courses from your timetable?")) return;
          courses = [];
          saveCourses();
          renderWeek();
          resetForm();
          showToast("All courses removed");
        });
        document.getElementById("delete-course-button").addEventListener("click", () => {
          const course = courses.find(item => item.id === editingId);
          if (!course || !window.confirm(`Remove "${course.name}" from your timetable?`)) return;
          courses = courses.filter(item => item.id !== course.id);
          saveCourses();
          renderWeek();
          resetForm();
          showToast("Course removed");
        });
        document.getElementById("export-button").addEventListener("click", () => {
          const previousTitle = document.title;
          document.title = "my-timetable";
          window.addEventListener("afterprint", () => { document.title = previousTitle; }, { once: true });
          window.print();
        });
        document.getElementById("calendar-export-button").addEventListener("click", exportCalendar);
        window.addEventListener("storage", event => {
          if (event.key === storageKey) {
            try { courses = normalizeCourses(JSON.parse(event.newValue || "[]")); }
            catch (storageError) { console.error("Could not read timetable updated in another tab.", storageError); }
            renderWeek();
            setSaveStatus("saved", "Updated in another tab");
          } else if (event.key === examsStorageKey) {
            exams = loadCollection(examsStorageKey);
            renderExams();
          } else if (event.key === todosStorageKey) {
            todos = loadCollection(todosStorageKey);
            renderTodos();
          } else if (event.key === semesterStorageKey) {
            const settings = loadSemesterSettings();
            semesterStartInput.value = settings.start;
            semesterWeeksInput.value = String(settings.weeks);
            renderSemesterProgress();
          } else if (event.key === weekendStorageKey) {
            weekendToggle.checked = event.newValue === "true";
            updateWeekendOptions();
            renderWeek();
          } else if (event.key === "weekwise-theme-v1") {
            const theme = event.newValue;
            if (["mint", "lemon", "peach", "dusk", "pine"].includes(theme)) {
              document.body.dataset.theme = theme;
              themeSelect.value = theme;
            }
          } else if (event.key === notesStorageKey) {
            const note = loadNote();
            noteTitleInput.value = note.title;
            setNoteHtml(note.format === "rich-html"
              ? sanitizeNoteHtml(note.content)
              : markdownToSafeHtml(note.content));
            renderNoteWordCount();
          } else if (event.key === chimeStorageKey) {
            pomodoroChimeToggle.checked = event.newValue !== "false";
          }
        });
        updateWeekendOptions();
        updateVenueField();
        renderColorPicker();
        renderWeek();
        renderSemesterProgress();
        renderExams();
        renderTodos();
        renderPomodoro();
        renderNoteWordCount();
        showPage(({ "#study-hub": "study", "#notes": "notes" })[window.location.hash] || "planner");
        setInterval(renderExams, 60000);
        setInterval(renderSemesterProgress, 3600000);
      })();
