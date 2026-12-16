/* =====================================================================
   Formater: JSON, XML (własne, bez internetu), SQL (warstwa T-SQL + sql-formatter),
   JavaScript i HTML (Prettier)
   ===================================================================== */
(function () {
  const STORAGE_KEY = "formater:settings";
  const $ = id => document.getElementById(id);
  const inputEl = $("fmtInput");
  const outputEl = $("fmtOutput");
  const langEl = $("fmtLang");
  const indentEl = $("fmtIndent");
  const widthEl = $("fmtWidth");
  const errorEl = $("fmtError");
  const inMetaEl = $("fmtInMeta");
  const outMetaEl = $("fmtOutMeta");
  const formatBtn = $("fmtFormatBtn");
  const minifyBtn = $("fmtMinifyBtn");
  const wezyrBtn = $("fmtWezyrBtn");
  const normalizeBtn = $("fmtNormalizeBtn");
  const xmlDropCommentsEl = $("fmtXmlDropComments");
  const xmlDropPIsEl = $("fmtXmlDropPIs");
  const xmlSummaryEl = $("fmtXmlSummary");
  const viewSwitchEl = $("fmtViewSwitch");
  const treeEl = $("fmtTree");
  const treeBarEl = $("fmtTreeBar");
  const fullBtn = $("fmtFullBtn");
  const outCardEl = outputEl.closest(".field");
  const treeNavEl = $("fmtTreeNav");
  const nodeFilterEl = $("fmtNodeFilter");
  const nodeListEl = $("fmtNodeList");
  const pathEl = $("fmtTreePath");
  const pathCopyBtn = $("fmtTreePathCopy");
  const sqlCaseEl = $("fmtSqlCase");

  const LANG_NAMES = { json: "JSON", xml: "XML", sql: "SQL", js: "JavaScript", html: "HTML" };

  function saveSettings() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        lang: langEl.value, indent: indentEl.value, width: widthEl.value,
        sqlCase: sqlCaseEl.value, view,
        xmlDropComments: xmlDropCommentsEl.checked, xmlDropPIs: xmlDropPIsEl.checked
      }));
    } catch (e) {}
  }

  function loadSettings() {
    try {
      const s = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
      if (!s) return;
      if (s.lang) langEl.value = s.lang;
      if (s.indent) indentEl.value = s.indent;
      if (s.width) widthEl.value = s.width;
      if (s.sqlCase) sqlCaseEl.value = s.sqlCase;
      if (s.view === "text" || s.view === "tree") view = s.view;
      if (typeof s.xmlDropComments === "boolean") xmlDropCommentsEl.checked = s.xmlDropComments;
      if (typeof s.xmlDropPIs === "boolean") xmlDropPIsEl.checked = s.xmlDropPIs;
    } catch (e) {}
  }

  function meta(text) {
    return text ? `${text.length} znaków, ${text.split("\n").length} linii` : "";
  }

  function refreshMeta() {
    inMetaEl.textContent = meta(inputEl.value);
    outMetaEl.textContent = meta(outputEl.value);
  }

  function indentUnit() {
    return indentEl.value === "tab" ? "\t" : " ".repeat(Number(indentEl.value));
  }

  function detectLang(text) {
    const t = text.trimStart();
    if (/^[[{]/.test(t)) return "json";
    if (t.startsWith("<")) {
      if (/^<\?xml/i.test(t)) return "xml";
      if (/^<!doctype html|<(html|head|body|div|span|p|a|table|form|script|style|ul|ol|li|br|img|h[1-6])\b/i.test(t)) return "html";
      return "xml";
    }
    if (looksLikeSql(t)) return "sql";
    return "js";
  }

  function looksLikeSql(text) {
    return /^\s*(--|(select|insert|update|delete|merge|with|create|alter|drop|truncate|declare|exec|execute|begin|use|set|if|print|grant)\b)/i.test(text);
  }

  // Pokazuje tylko opcje i przyciski przydatne dla bieżącego języka (atrybut data-langs).
  // Przy „Automatycznie” liczy się język rozpoznany we wpisanym tekście; przy pustym polu
  // opcje dodatkowe są ukryte, a przyciski widoczne.
  function refreshOptions() {
    const text = inputEl.value;
    const lang = langEl.value !== "auto" ? langEl.value : (text.trim() ? detectLang(text) : null);
    document.querySelectorAll("#panel-formater [data-langs]").forEach(el => {
      el.hidden = lang ? !el.dataset.langs.split(" ").includes(lang) : el.tagName !== "BUTTON";
    });
  }

  function lineCol(text, pos) {
    const before = text.slice(0, pos).split("\n");
    return { line: before.length, column: before[before.length - 1].length + 1 };
  }

  /* ---------- JSON ---------- */

  // Formatowanie na poziomie tekstu (nie przez JSON.parse/stringify), żeby liczby
  // typu 12345678901234567890 czy 1.50 zostały dokładnie takie, jak w źródle.
  function formatJson(text, minify) {
    text = text.replace(/^﻿/, "");
    try {
      JSON.parse(text);
    } catch (e) {
      const lc = /line (\d+) column (\d+)/.exec(e.message);
      const pos = /position (\d+)/.exec(e.message);
      const where = lc ? { line: lc[1], column: lc[2] } : pos ? lineCol(text, Number(pos[1])) : null;
      throw new Error("Niepoprawny JSON" + (where ? ` (linia ${where.line}, kolumna ${where.column})` : "") + ": " + e.message);
    }

    const unit = indentUnit();
    let out = "";
    let depth = 0;
    const newline = () => minify ? "" : "\n" + unit.repeat(depth);

    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (c === '"') {
        let j = i + 1;
        while (j < text.length && text[j] !== '"') j += text[j] === "\\" ? 2 : 1;
        out += text.slice(i, j + 1);
        i = j;
      } else if (c === "{" || c === "[") {
        let j = i + 1;
        while (/\s/.test(text[j] || "")) j++;
        if (text[j] === (c === "{" ? "}" : "]")) {
          out += c + text[j];
          i = j;
        } else {
          depth++;
          out += c + newline();
        }
      } else if (c === "}" || c === "]") {
        depth--;
        out += newline() + c;
      } else if (c === ",") {
        out += "," + newline();
      } else if (c === ":") {
        out += minify ? ":" : ": ";
      } else if (!/\s/.test(c)) {
        out += c;
      }
    }
    return out;
  }

  /* ---------- XML (wspólny kod w js/xml.js) ---------- */

  function formatXml(text, minify) {
    return xmlFormat(text, { indent: indentUnit(), minify });
  }

  /* ---------- JavaScript / HTML (Prettier) ---------- */

  async function formatWithPrettier(text, lang) {
    const p = window.prettierPlugins;
    const useTabs = indentEl.value === "tab";
    try {
      return await window.prettier.format(text, {
        parser: lang === "js" ? "babel" : "html",
        plugins: lang === "js" ? [p.babel, p.estree] : [p.html, p.postcss, p.babel, p.estree],
        printWidth: Number(widthEl.value),
        tabWidth: useTabs ? 2 : Number(indentEl.value),
        useTabs,
        htmlWhitespaceSensitivity: "css"
      });
    } catch (err) {
      const loc = err.loc && err.loc.start;
      throw new Error(`Błąd ${LANG_NAMES[lang]}` + (loc ? ` (linia ${loc.line}, kolumna ${loc.column})` : "") +
        ": " + err.message.split("\n")[0].replace(/\s*\(\d+:\d+\)$/, ""));
    }
  }

  /* ---------- SQL ---------- */

  async function formatSql(text) {
    const useTabs = indentEl.value === "tab";
    const options = {
      language: "tsql",
      tabWidth: useTabs ? 2 : Number(indentEl.value),
      useTabs,
      keywordCase: sqlCaseEl.value
    };
    const formatQuery = source => window.sqlFormatter.format(source, options);

    // Bloki DECLARE / IF / BEGIN…END układa warstwa z tsql.js, zapytania — sql-formatter.
    return formatTsql(text, { indent: indentUnit(), keywordCase: sqlCaseEl.value, formatQuery });
  }

  /* ---------- ukryty tryb „Wezyr Style”: wszystko w jednej linii ---------- */

  // W SQL komentarz „-- …” po złączeniu linii zakomentowałby resztę zapytania,
  // więc zamieniamy go na „/* … */” (z pominięciem tekstu w cudzysłowach i [nawiasach]).
  function sqlLineCommentsToBlock(text) {
    let out = "";
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      const close = c === "'" ? "'" : c === '"' ? '"' : c === "[" ? "]" : null;
      if (close) {
        let j = i + 1;
        while (j < text.length && text[j] !== close) j++;
        out += text.slice(i, j + 1);
        i = j;
      } else if (c === "/" && text[i + 1] === "*") {
        const end = text.indexOf("*/", i + 2);
        const j = end === -1 ? text.length : end + 2;
        out += text.slice(i, j);
        i = j - 1;
      } else if (c === "-" && text[i + 1] === "-") {
        let j = text.indexOf("\n", i);
        if (j === -1) j = text.length;
        out += "/* " + text.slice(i + 2, j).trim().replace(/\*\//g, "* /") + " */";
        i = j - 1;
      } else {
        out += c;
      }
    }
    return out;
  }

  function wezyr(text) {
    const source = looksLikeSql(text) ? sqlLineCommentsToBlock(text) : text;
    return source.split(/\r?\n/).map(line => line.trim()).filter(Boolean).join(" ");
  }

  /* ---------- widok wyniku: Tekst | Drzewo (js/drzewo-kodu.js) ---------- */

  const TREE_LANGS = ["json", "xml", "html"];
  const outputWrap = outputEl.closest(".ln-wrap") || outputEl;
  let view = "tree";
  let outputLang = null;   // język bieżącego wyniku, gdy da się go pokazać jako drzewo
  let treeText = null;     // tekst, dla którego drzewo jest już zbudowane
  let treeOk = false;
  let treeShown = false;   // czy widać drzewo (a nie pole tekstowe)

  const tree = createCodeTree(treeEl, {
    onSelect(path) {
      pathEl.textContent = path || "(poza elementem głównym)";
      pathCopyBtn.disabled = !path;
    }
  });

  function resetPath() {
    pathEl.textContent = "Kliknij linię, żeby zobaczyć jej ścieżkę.";
    pathCopyBtn.disabled = true;
  }

  let savedLang = null;   // język wyniku (także SQL i JS) — końcówka pliku przy „Zapisz wynik…”

  function setOutput(text, lang) {
    savedLang = text ? lang : null;
    outputEl.value = text;
    outputLang = text && TREE_LANGS.includes(lang) ? lang : null;
    treeText = null;
    nodeCache = null;
    refreshView();
  }

  function refreshView() {
    const showTree = !!outputLang && view === "tree";
    if (showTree && treeText !== outputEl.value) {
      treeText = outputEl.value;
      treeOk = tree.render(treeText, outputLang);
      resetPath();
    }
    treeShown = showTree && treeOk;
    const hasOutput = !!outputEl.value;
    viewSwitchEl.hidden = !outputLang;
    viewSwitchEl.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.view === view)));
    outputWrap.hidden = showTree;
    treeEl.hidden = !showTree;
    treeBarEl.hidden = !treeShown;
    // Nawigacja: w drzewie lista węzłów, w tekście wyszukiwanie w liniach wyniku.
    treeNavEl.hidden = !hasOutput;
    nodeFilterEl.placeholder = treeShown ? "Szukaj węzła…" : "Szukaj w wyniku…";
    nodeFilterEl.value = "";
    closeNodeList();
    refreshMatches();
  }

  viewSwitchEl.addEventListener("click", e => {
    const b = e.target.closest("button[data-view]");
    if (!b) return;
    view = b.dataset.view;
    refreshView();
    saveSettings();
  });

  $("fmtTreeExpand").addEventListener("click", () => tree.expandAll());
  $("fmtTreeCollapse").addEventListener("click", () => tree.collapseAll());
  treeBarEl.querySelectorAll("[data-level]").forEach(b => b.addEventListener("click", () => tree.showLevel(Number(b.dataset.level))));

  pathCopyBtn.addEventListener("click", async () => {
    flashButton(pathCopyBtn, await copyText(pathEl.textContent) ? "Skopiowano" : "Błąd kopiowania");
  });

  /* ---------- wysokość wyniku = wysokość pola „Wejście” ---------- */

  // Obok wejścia wynik wypełnia kartę (css/formater.css), więc przeciągnięcie uchwytu w rogu wyniku
  // przenosimy na pole wejścia: zmiana wysokości wyniku = taka sama zmiana wysokości wejścia.
  const sideBySide = () => getComputedStyle(outCardEl.parentElement).gridTemplateColumns.split(" ").length > 1;

  // currentHeight — wysokość, jaką element ma bez uchwytu: drzewo mierzymy wprost (flex ignoruje
  // jego height), pole tekstowe przez opakowanie z numerami linii (pole od razu przyjmuje height).
  function followInput(el, currentHeight) {
    new MutationObserver(() => {
      const h = parseFloat(el.style.height);
      if (!h || outCardEl.classList.contains("fmt-full") || !sideBySide()) return;
      const delta = h - currentHeight();
      el.style.height = "";
      if (Math.abs(delta) >= 1) inputEl.style.height = Math.max(0, inputEl.getBoundingClientRect().height + delta) + "px";
    }).observe(el, { attributes: true, attributeFilter: ["style"] });
  }

  followInput(outputEl, () => outputWrap.clientHeight);
  followInput(treeEl, () => treeEl.getBoundingClientRect().height);

  /* ---------- pełny widok wyniku ---------- */

  function setFullView(on) {
    if (outCardEl.classList.contains("fmt-full") === on) return;
    outCardEl.classList.toggle("fmt-full", on);
    document.documentElement.classList.toggle("fmt-full-open", on);
    fullBtn.textContent = on ? "⤡ Zamknij pełny widok" : "⤢ Pełny widok";
    closeNodeList();
    if (on) (treeShown ? treeEl : outputEl).focus();
  }

  fullBtn.addEventListener("click", () => setFullView(!outCardEl.classList.contains("fmt-full")));

  document.addEventListener("keydown", e => {
    if (e.key !== "Escape") return;
    if (!nodeListEl.hidden) { closeNodeList(); return; }
    if (outCardEl.classList.contains("fmt-full")) setFullView(false);
  });

  /* ---------- nawigacja po wyniku: początek / koniec, wyszukiwanie z poprzednim / następnym ---------- */

  /* Działa jak nawigacja po różnicach w porównywarce: wpisany tekst daje listę trafień,
     ▲ ▼ (albo Shift+Enter / Enter) przeskakują po nich po kolei, licznik „k / n” stoi w polu.
     Drzewo: węzły, których ścieżka zawiera wpisany tekst (bez tekstu — wszystkie węzły).
     Tekst (każdy język): każde wystąpienie wpisanego tekstu. Bez rozróżniania wielkości liter.
     Wszystkie trafienia są słabiej podświetlone, bieżące mocniej. */
  const NODE_LIST_MAX = 300;
  const TEXT_MATCH_MAX = 50000;   // dalsze wystąpienia nie są liczone (licznik pokazuje „+”)
  let nodeCache = null;   // lista węzłów bieżącego drzewa (budowana przy pierwszym użyciu)
  let nodeActive = -1;    // podświetlona pozycja na rozwiniętej liście
  let matches = [];       // trafienia: drzewo { line, path }, tekst { line, at, text }
  let matchesCapped = false;
  let matchIndex = -1;    // ostatnio pokazane trafienie
  const findPrevBtn = $("fmtFindPrev");
  const findNextBtn = $("fmtFindNext");
  const findClearBtn = $("fmtFindClear");
  const findPosEl = $("fmtFindPos");

  const scroller = () => treeShown ? treeEl : outputEl;
  $("fmtTreeTop").addEventListener("click", () => { scroller().scrollTop = 0; });
  $("fmtTreeBottom").addEventListener("click", () => { scroller().scrollTop = scroller().scrollHeight; });

  const query = () => nodeFilterEl.value.trim().toLowerCase();

  function findMatches() {
    const q = query();
    matchesCapped = false;
    if (treeShown) {
      if (!nodeCache) nodeCache = tree.nodes();
      return q ? nodeCache.filter(n => n.path.toLowerCase().includes(q)) : nodeCache;
    }
    if (!q) return [];
    const found = [];
    const lines = outputEl.value.split("\n");
    for (let i = 0; i < lines.length; i++) {
      const low = lines[i].toLowerCase();
      for (let at = low.indexOf(q); at !== -1; at = low.indexOf(q, at + q.length)) {
        if (found.length >= TEXT_MATCH_MAX) { matchesCapped = true; return found; }
        found.push({ line: i, at, text: lines[i] });
      }
    }
    return found;
  }

  function updateFindNav() {
    const q = query();
    findPrevBtn.disabled = matchIndex <= 0;
    findNextBtn.disabled = !matches.length || matchIndex >= matches.length - 1;
    findClearBtn.disabled = !q && matchIndex < 0;
    const total = matches.length + (matchesCapped ? "+" : "");
    findPosEl.textContent = q || matches.length ? `${matchIndex < 0 ? "–" : matchIndex + 1} / ${total}` : "";
    // Miejsce na licznik po prawej stronie pola — tekst wpisywany nie wchodzi pod licznik.
    nodeFilterEl.style.paddingRight = `calc(${findPosEl.textContent.length}ch + 16px)`;
  }

  // Nowe wyszukiwanie (zmiana tekstu albo widoku): trafienia od nowa, pozycja przed pierwszym.
  function refreshMatches() {
    matches = findMatches();
    matchIndex = -1;
    updateFindNav();
    markMatches();
  }

  /* ---------- podświetlenie wszystkich trafień ---------- */

  // Drzewo: wiersze trafień (tylko przy wpisanym tekście — bez niego trafieniami są wszystkie węzły).
  // Tekst: warstwa pod polem tekstowym z prostokątami w miejscu trafień, rysowana tylko dla widocznych linii.
  const markLayer = document.createElement("div");
  markLayer.className = "find-layer";
  markLayer.setAttribute("aria-hidden", "true");
  outputWrap.insertBefore(markLayer, outputEl);

  let charWidth = 0;
  function measureChar() {
    const probe = document.createElement("span");
    const st = getComputedStyle(outputEl);
    probe.style.cssText = `position:absolute;visibility:hidden;white-space:pre;font:${st.font}`;
    probe.textContent = "0".repeat(100);
    document.body.appendChild(probe);
    charWidth = probe.getBoundingClientRect().width / 100;
    probe.remove();
  }

  // Kolumna na ekranie (tabulator do najbliższej wielokrotności tab-size).
  function visualCol(text, upTo, tab) {
    let col = 0;
    for (let k = 0; k < upTo; k++) col = text[k] === "\t" ? col + tab - (col % tab) : col + 1;
    return col;
  }

  function firstMatchFrom(line) {
    let lo = 0, hi = matches.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (matches[mid].line < line) lo = mid + 1; else hi = mid; }
    return lo;
  }

  function paintTextMarks() {
    if (treeShown || !query() || !matches.length || outputWrap.hidden) { markLayer.replaceChildren(); return; }
    const st = getComputedStyle(outputEl);
    measureChar();
    const lh = parseFloat(st.lineHeight) || 20;
    const padT = parseFloat(st.paddingTop) || 0, padL = parseFloat(st.paddingLeft) || 0;
    const tab = parseInt(st.tabSize, 10) || 4;
    markLayer.style.left = outputEl.offsetLeft + "px";
    markLayer.style.width = outputEl.clientWidth + "px";
    markLayer.style.height = outputEl.clientHeight + "px";
    const first = Math.max(0, Math.floor((outputEl.scrollTop - padT) / lh));
    const last = Math.ceil((outputEl.scrollTop - padT + outputEl.clientHeight) / lh);
    const qLen = query().length;
    let html = "";
    for (let k = firstMatchFrom(first); k < matches.length && matches[k].line <= last; k++) {
      const m = matches[k];
      const c0 = visualCol(m.text, m.at, tab), c1 = visualCol(m.text, m.at + qLen, tab);
      const top = padT + m.line * lh - outputEl.scrollTop, left = padL + c0 * charWidth - outputEl.scrollLeft;
      html += `<span class="find-mark${k === matchIndex ? " find-current" : ""}" style="top:${top}px;left:${left}px;width:${(c1 - c0) * charWidth}px;height:${lh}px"></span>`;
    }
    markLayer.innerHTML = html;
  }

  function markMatches() {
    if (treeShown) tree.setMarked(query() ? matches.map(m => m.line) : null);
    paintTextMarks();
  }

  outputEl.addEventListener("scroll", paintTextMarks, { passive: true });
  new ResizeObserver(paintTextMarks).observe(outputEl);

  /* ---------- lista trafień ---------- */

  function renderNodeList() {
    const q = query();
    if (!treeShown && !q) {
      nodeListEl.innerHTML = `<div class="ct-node-more">Wpisz tekst, żeby znaleźć go w wyniku.</div>`;
      openNodeList(-1);
      return;
    }
    const html = treeShown ? n => escapeHtml(n.path) : n => {
      const t = n.text.trim();
      const from = Math.max(0, n.at - (n.text.length - n.text.trimStart().length) - 30);
      return escapeHtml((from ? "…" : "") + t.slice(from, from + 120));
    };
    const shown = matches.slice(0, NODE_LIST_MAX);
    nodeListEl.innerHTML = shown.map((n, k) =>
      `<div class="ct-node-item" role="option" data-k="${k}"><span class="ct-node-ln">${n.line + 1}</span>${html(n)}</div>`).join("") +
      (matches.length > shown.length ? `<div class="ct-node-more">…i ${matches.length - shown.length}${matchesCapped ? "+" : ""} więcej — zawęź wyszukiwanie albo przechodź dalej przyciskiem „następne”.</div>` : "") +
      (!matches.length ? `<div class="ct-node-more">Brak ${treeShown ? "węzłów" : "trafień"} dla „${escapeHtml(q)}”.</div>` : "");
    openNodeList(shown.length ? Math.max(0, Math.min(matchIndex, shown.length - 1)) : -1);
  }

  function openNodeList(active) {
    nodeListEl.hidden = false;
    nodeFilterEl.setAttribute("aria-expanded", "true");
    setNodeActive(active);
  }

  function setNodeActive(k) {
    const items = nodeListEl.querySelectorAll(".ct-node-item");
    items.forEach(el => el.classList.remove("active"));
    nodeActive = items.length && k >= 0 ? Math.max(0, Math.min(k, items.length - 1)) : -1;
    if (nodeActive >= 0) {
      items[nodeActive].classList.add("active");
      items[nodeActive].scrollIntoView({ block: "nearest" });
    }
  }

  function closeNodeList() {
    nodeListEl.hidden = true;
    nodeFilterEl.setAttribute("aria-expanded", "false");
  }

  /* ---------- przechodzenie po trafieniach ---------- */

  // W polu tekstowym: zaznacza znaleziony tekst i przeskakuje tak, żeby linia była na środku.
  function goToTextLine(line, at, length) {
    const lines = outputEl.value.split("\n");
    let pos = 0;
    for (let i = 0; i < line; i++) pos += lines[i].length + 1;
    outputEl.focus({ preventScroll: true });
    outputEl.setSelectionRange(pos + at, pos + at + length);
    const lineHeight = parseFloat(getComputedStyle(outputEl).lineHeight) || 20;
    outputEl.scrollTop = Math.max(0, line * lineHeight - outputEl.clientHeight / 2);
  }

  // Pokazuje trafienie nr k: w drzewie rozwija i zaznacza węzeł, w tekście zaznacza znaleziony fragment.
  function goToMatch(k) {
    if (k < 0 || k >= matches.length) return;
    matchIndex = k;
    const m = matches[k];
    if (treeShown) tree.reveal(m.line);
    else goToTextLine(m.line, m.at, query().length);
    closeNodeList();
    updateFindNav();
    paintTextMarks();
  }

  // ✕: czyści wpisany tekst, trafienia, podświetlenia i zaznaczenie w wyniku.
  function clearFind() {
    nodeFilterEl.value = "";
    closeNodeList();
    if (treeShown) { tree.clearSelection(); resetPath(); }
    else outputEl.setSelectionRange(outputEl.selectionStart, outputEl.selectionStart);
    refreshMatches();
  }

  findPrevBtn.addEventListener("click", () => goToMatch(matchIndex - 1));
  findNextBtn.addEventListener("click", () => goToMatch(matchIndex + 1));
  findClearBtn.addEventListener("click", clearFind);

  let refocusing = false;   // powrót fokusu po Enter — bez ponownego otwierania listy
  nodeFilterEl.addEventListener("focus", () => {
    if (refocusing) return;
    if (treeShown && !nodeCache) refreshMatches();   // lista węzłów budowana przy pierwszym użyciu
    renderNodeList();
  });
  // Po wyborze z listy fokus zostaje w polu — kolejne kliknięcie w pole otwiera listę ponownie.
  nodeFilterEl.addEventListener("click", () => { if (nodeListEl.hidden) renderNodeList(); });
  nodeFilterEl.addEventListener("input", () => { refreshMatches(); renderNodeList(); });
  nodeFilterEl.addEventListener("keydown", e => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (nodeListEl.hidden) renderNodeList();
      else setNodeActive(nodeActive + (e.key === "ArrowDown" ? 1 : -1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      // Otwarta lista: idź do podświetlonej pozycji. Zamknięta: następne / (Shift) poprzednie trafienie.
      const items = nodeListEl.querySelectorAll(".ct-node-item");
      if (!nodeListEl.hidden && items[nodeActive]) goToMatch(Number(items[nodeActive].dataset.k));
      else goToMatch(matchIndex + (e.shiftKey ? -1 : 1));
      refocusing = true;   // Enter / Shift+Enter dalej działają z klawiatury
      nodeFilterEl.focus({ preventScroll: true });
      refocusing = false;
    } else if (e.key === "Escape" && nodeListEl.hidden && nodeFilterEl.value) {
      e.stopPropagation();   // nie zamykaj przy okazji pełnego widoku
      clearFind();
    }
  });
  nodeListEl.addEventListener("mousedown", e => e.preventDefault());   // nie odbieraj fokusu polu
  nodeListEl.addEventListener("click", e => {
    const item = e.target.closest(".ct-node-item");
    if (item) goToMatch(Number(item.dataset.k));
  });
  nodeFilterEl.addEventListener("blur", closeNodeList);

  /* ---------- zapis wyniku do pliku (js/plik-do-pola.js) ---------- */

  const SAVE_EXT = { json: ".json", xml: ".xml", sql: ".sql", js: ".js", html: ".html" };
  let loadedName = null;   // nazwa wczytanego pliku — zapis proponuje tę samą (z końcówką języka wyniku)
  inputEl.addEventListener("fileloaded", e => { loadedName = e.detail.file.name; });

  attachFileSave($("fmtSaveBtn"), {
    getText: () => outputEl.value,
    getName: () => fileNameWithExt(loadedName || "wynik", SAVE_EXT[savedLang] || ".txt"),
    emptyMessage: "Najpierw sformatuj tekst — zapisywany jest wynik.",
    onError: msg => { errorEl.textContent = msg; }
  });

  /* ---------- akcje ---------- */

  // minify: false = formatuj, true = minifikuj, "normalize" = normalizuj XML, "wezyr" = jedna linia
  async function run(minify) {
    errorEl.textContent = "";
    xmlSummaryEl.hidden = true;
    const text = inputEl.value;
    if (!text.trim()) {
      errorEl.textContent = "Wklej tekst do sformatowania.";
      return;
    }

    // Wezyr Style działa na każdym tekście, niezależnie od języka.
    if (minify === "wezyr") {
      setOutput(wezyr(text), null);
      outMetaEl.textContent = meta(outputEl.value);
      return;
    }

    const lang = langEl.value === "auto" ? detectLang(text) : langEl.value;
    if (minify === "normalize") {
      if (lang !== "xml") {
        errorEl.textContent = `Normalizacja jest dostępna dla XML, a rozpoznany język to ${LANG_NAMES[lang]}.`;
        return;
      }
      try {
        const { results, summary } = xmlNormalize([text], {
          indent: indentUnit(), dropComments: xmlDropCommentsEl.checked, dropPIs: xmlDropPIsEl.checked
        });
        setOutput(results[0], "xml");
        outMetaEl.textContent = meta(outputEl.value);
        xmlSummaryEl.textContent = summary;
        xmlSummaryEl.hidden = false;
      } catch (err) {
        setOutput("", null);
        outMetaEl.textContent = "";
        errorEl.textContent = err.message;
      }
      return;
    }

    const remote = lang === "js" || lang === "html" || lang === "sql";
    if (minify && remote) {
      errorEl.textContent = `Minifikacja jest dostępna dla JSON i XML, a rozpoznany język to ${LANG_NAMES[lang]}.`;
      return;
    }

    const button = minify ? minifyBtn : formatBtn;
    const label = button.textContent;
    button.disabled = true;
    if (remote) button.textContent = "Formatowanie…";

    try {
      const result = lang === "json" ? formatJson(text, minify)
        : lang === "xml" ? formatXml(text, minify)
        : lang === "sql" ? await formatSql(text)
        : await formatWithPrettier(text, lang);
      setOutput(result, lang);
      outMetaEl.textContent = meta(outputEl.value) + (langEl.value === "auto" ? `, wykryto: ${LANG_NAMES[lang]}` : "");
    } catch (err) {
      // Stary wynik nie zostaje obok błędu — nie wiadomo by było, do którego wejścia należy.
      setOutput("", null);
      outMetaEl.textContent = "";
      errorEl.textContent = err.message;
    } finally {
      button.disabled = false;
      button.textContent = label;
    }
  }

  formatBtn.addEventListener("click", () => run(false));
  minifyBtn.addEventListener("click", () => run(true));
  wezyrBtn.addEventListener("click", () => run("wezyr"));
  normalizeBtn.addEventListener("click", () => run("normalize"));

  inputEl.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      run(false);
    }
  });

  // Tab / Shift+Tab: wcięcia według listy „Wcięcie”, tak jak w podglądzie HTML (js/wciecia.js).
  enableTabIndent(inputEl, () => indentEl.value);

  inputEl.addEventListener("input", () => {
    errorEl.textContent = "";
    refreshMeta();
    if (langEl.value === "auto") refreshOptions();
  });

  $("fmtCopyBtn").addEventListener("click", async (e) => {
    const button = e.currentTarget;
    if (outputEl.value) flashButton(button, await copyText(outputEl.value) ? "Skopiowano" : "Błąd kopiowania");
  });

  $("fmtSwapBtn").addEventListener("click", () => {
    if (!outputEl.value) return;
    inputEl.value = outputEl.value;
    setOutput("", null);
    xmlSummaryEl.hidden = true;
    errorEl.textContent = "";
    refreshMeta();
    refreshOptions();
    inputEl.focus();
  });

  $("fmtClearBtn").addEventListener("click", () => {
    xmlSummaryEl.hidden = true;
    inputEl.value = "";
    setOutput("", null);
    errorEl.textContent = "";
    refreshMeta();
    refreshOptions();
    inputEl.focus();
  });

  [langEl, indentEl, widthEl, sqlCaseEl, xmlDropCommentsEl, xmlDropPIsEl].forEach(el => el.addEventListener("change", saveSettings));
  langEl.addEventListener("change", refreshOptions);

  loadSettings();
  refreshView();
  refreshOptions();
  refreshMeta();
})();

