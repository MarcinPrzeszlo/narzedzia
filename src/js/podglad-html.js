/* =====================================================================
   Podgląd HTML i Markdown
   Markdown zamienia na HTML biblioteka marked (js/marked.min.js, wbudowana — działa bez internetu),
   a wynik trafia do tej samej ramki co HTML, w otoczce ze stylem podobnym do GitHuba.
   ===================================================================== */
(function () {
  const STORAGE_KEY = "podglad-html:settings";

  const $ = id => document.getElementById(id);
  const inputEl = $("htmlInput");
  const previewEl = $("htmlPreview");
  const metaEl = $("htmlMeta");
  const noteEl = $("htmlNote");
  const errorEl = $("htmlError");
  const printWidthEl = $("htmlPrintWidth");
  const tabWidthEl = $("htmlTabWidth");
  const autoRefreshEl = $("htmlAutoRefresh");
  const allowScriptsEl = $("htmlAllowScripts");
  const formatBtn = $("htmlFormatBtn");
  const wrapEl = $("htmlWrap");
  const typeEl = $("htmlType");
  const isMarkdown = () => typeEl.value === "md";
  const syncScrollEl = $("htmlSyncScroll");

  /* ---------- otoczka dokumentu dla wklejonych fragmentów ---------- */

  // Wklejony fragment (np. sam <div> z szablonu maila) dostaje pełną strukturę dokumentu tylko
  // na potrzeby podglądu i nowej karty — kod w polu się nie zmienia. Bez <!doctype> nowa karta
  // włączyłaby tryb zgodności ze starymi stronami (quirks) i wyglądała inaczej niż podgląd.
  const WRAPPERS = {
    html5: body => `<!doctype html>
<html lang="pl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Podgląd</title>
</head>
<body>
${body}
</body>
</html>`,
    // Szkielet typowy dla maili: XHTML Transitional (tryb „prawie standardowy”, jak w klientach
    // pocztowych), przestrzenie nazw i ustawienia dla Outlooka, zerowe marginesy body.
    email: body => `<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office" lang="pl">
<head>
<meta http-equiv="Content-Type" content="text/html; charset=utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta http-equiv="X-UA-Compatible" content="IE=edge">
<title>Podgląd e-maila</title>
<!--[if mso]><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml><![endif]-->
<style>
body { margin: 0; padding: 0; -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%; }
table { border-collapse: collapse; }
img { border: 0; line-height: 100%; outline: none; text-decoration: none; }
</style>
</head>
<body style="margin: 0; padding: 0;">
${body}
</body>
</html>`
  };

  // Otoczka „Baseline (wydruk PDF)”: to, co Baseline dokleja przed kodem przy generowaniu wydruku
  // (App_Code, Pdf->GetPDFFromString): Resources/Styles/Custom/Print.css. Reguły czcionki z ustawień
  // DefaultFontFamilyForPDF / DefaultFontSizeForPDF tu nie ma — na prawdziwym wydruku jej nie widać (domyślny szeryf).
  // Działa też dla pełnych dokumentów, bo Baseline dokleja style zawsze. Maile Baseline wysyła bez
  // doklejania stylów (podmienia tylko obrazki cid:), więc dla nich wystarczy otoczka „E-mail”.
  const BASELINE_STYLE = `<style>
.recordset { display: inline-block; border-spacing: 1px; white-space: normal; }
.recordset th { text-align: center; border: solid 1px rgba(0,0,0,0.1); vertical-align: middle; color: #fff; background-color: #069ed3 !important; white-space: normal; min-height: 32px; height: 32px; }
.recordset .itm { border: solid 1px rgba(0,0,0,0.15); vertical-align: middle; min-height: 32px; height: 36px; padding: 0px 3px; text-align: left; }
.recordset .ico { margin: 4px 0px 0px 3px; width: 26px; height: 26px; opacity: 0.8; }
.recordset .rico:hover { opacity: 1.0; }
.recordset .num, .recordset .decimal, .recordset .integer { text-align: right; vertical-align: middle; min-height: 32px; height: 36px; padding-right: 3px; white-space: nowrap; }
.recordset .ftr { background: rgba(51, 51, 51, 0.03); font-weight: bold; white-space: nowrap; }
.recordset .cent { text-align: center; }
</style>`;

  /* ---------- Markdown ---------- */

  // Styl podglądu Markdown: czytelny dokument w stylu GitHuba (jasne tło, jak ramka podglądu HTML).
  // Kolory jak na GitHubie; motyw (jasny / ciemny) taki sam jak całej strony — <html data-theme> w dokumencie podglądu.
  const MD_STYLE = `
:root { color-scheme: light; --fg: #1f2328; --bg: #ffffff; --muted: #59636e; --border: #d1d9e0; --link: #0969da;
  --code-bg: #eff1f3; --pre-bg: #f6f8fa; }
:root[data-theme="dark"] { color-scheme: dark; --fg: #e6edf3; --bg: #0d1117; --muted: #9198a1; --border: #3d444d; --link: #4493f8;
  --code-bg: #262c36; --pre-bg: #151b23; }
body { margin: 0; padding: 24px 32px; color: var(--fg); background: var(--bg);
  font: 16px/1.6 -apple-system, "Segoe UI", system-ui, Roboto, Arial, sans-serif; word-wrap: break-word; }
body > :first-child, body > :first-child > :first-child { margin-top: 0; }
h1, h2, h3, h4, h5, h6 { margin: 24px 0 16px; font-weight: 600; line-height: 1.25; }
h1 { font-size: 2em; padding-bottom: .3em; border-bottom: 1px solid var(--border); }
h2 { font-size: 1.5em; padding-bottom: .3em; border-bottom: 1px solid var(--border); }
h3 { font-size: 1.25em; } h4 { font-size: 1em; } h5 { font-size: .875em; } h6 { font-size: .85em; color: var(--muted); }
p, ul, ol, blockquote, pre, table, dl { margin: 0 0 16px; }
ul, ol { padding-left: 2em; }
li + li { margin-top: .25em; }
li > ul, li > ol { margin: .25em 0 0; }
li:has(> input[type="checkbox"]) { list-style: none; margin-left: -1.4em; }
li > input[type="checkbox"] { margin: 0 .4em 0 0; vertical-align: middle; }
a { color: var(--link); text-decoration: underline; text-underline-offset: .2em; }
blockquote { padding: 0 1em; color: var(--muted); border-left: .25em solid var(--border); }
code, pre { font-family: "JetBrains Mono", Consolas, "Courier New", monospace; font-size: 85%; }
code { padding: .2em .4em; background: var(--code-bg); border-radius: 6px; }
pre { padding: 16px; overflow: auto; line-height: 1.45; background: var(--pre-bg); border-radius: 6px; }
pre code { padding: 0; background: none; font-size: 100%; }
table { border-collapse: collapse; display: block; max-width: 100%; overflow: auto; }
th, td { padding: 6px 13px; border: 1px solid var(--border); }
th { font-weight: 600; background: var(--pre-bg); }
tr:nth-child(2n) td { background: var(--pre-bg); }
hr { height: .25em; margin: 24px 0; border: 0; background: var(--border); }
img { max-width: 100%; }
`;

  /* Każdy blok (akapit, nagłówek, lista, tabela…) jest w <div data-line="n"> z numerem linii,
     od której zaczyna się w tekście (od 0) — po tym podgląd i pole tekstowe dopasowują przewijanie.
     Linię znajdujemy, szukając surowego tekstu bloku w źródle; marked zamienia tabulatory
     na początku linii na spacje, więc szukamy w tak samo zmienionej kopii (liczba linii ta sama). */
  function markdownBody(md) {
    const marked = window.marked;
    const tokens = marked.lexer(md, { gfm: true });
    const src = md.replace(/\r\n?/g, "\n").replace(/^( *)(\t+)/gm, (_, lead, tabs) => lead + "    ".repeat(tabs.length));
    let cursor = 0, line = 0, html = "";
    // Nagłówki dostają id jak na GitHubie (marked od wersji 8 ich nie nadaje), więc działają odnośniki [tekst](#nagłówek).
    const slugs = new Map();
    const withId = h => h.replace(/^<h([1-6])>([\s\S]*?)<\/h\1>/, (all, level, inner) => {
      const base = inner.replace(/<[^>]*>|&[^;\s]*;/g, "").toLowerCase().trim()
        .replace(/[^\p{L}\p{N}\s_-]/gu, "").replace(/\s/g, "-");
      const n = slugs.get(base) || 0;
      slugs.set(base, n + 1);
      return `<h${level} id="${n ? `${base}-${n}` : base}">${inner}</h${level}>`;
    });
    for (const token of tokens) {
      const at = src.indexOf(token.raw, cursor);
      if (at >= 0) {
        for (let k = cursor; k < at; k++) if (src.charCodeAt(k) === 10) line++;
        const start = line;
        for (let k = at; k < at + token.raw.length; k++) if (src.charCodeAt(k) === 10) line++;
        cursor = at + token.raw.length;
        if (token.type === "space") continue;
        const one = [token];
        one.links = tokens.links;   // odnośniki [tekst][id] z definicji w innym miejscu dokumentu
        html += `<div data-line="${start}">${withId(marked.parser(one, { gfm: true }))}</div>\n`;
      } else if (token.type !== "space") {
        const one = [token];
        one.links = tokens.links;
        html += withId(marked.parser(one, { gfm: true }));
      }
    }
    return { html, lines: line + 1 };
  }

  /* Skrypt synchronizacji w ramce podglądu. Ramka nie ma dostępu do tej strony (sandbox bez
     allow-same-origin), więc pozycję wymienia komunikatami: „scroll” (linia u góry podglądu)
     i „goto” (przewiń do linii). Działa tylko ten skrypt — CSP z jednorazowym kluczem (nonce)
     blokuje każdy inny <script> i atrybuty onclick / onerror z treści dokumentu. */
  const SYNC_SCRIPT = `(function () {
  var blocks = [], ignoreUntil = 0;
  function collect() {
    blocks = Array.prototype.map.call(document.querySelectorAll("[data-line]"), function (el) {
      return { line: Number(el.getAttribute("data-line")), top: el.getBoundingClientRect().top + window.scrollY };
    });
  }
  function end() { return { line: TOTAL_LINES, top: document.documentElement.scrollHeight - window.innerHeight }; }
  function lineAt(y) {
    if (!blocks.length) return 0;
    var prev = { line: 0, top: 0 }, next = end();
    for (var i = 0; i < blocks.length; i++) { if (blocks[i].top <= y) prev = blocks[i]; else { next = blocks[i]; break; } }
    if (next.top <= prev.top) return prev.line;
    return prev.line + (y - prev.top) / (next.top - prev.top) * (next.line - prev.line);
  }
  function topFor(line) {
    if (!blocks.length) return 0;
    var prev = { line: 0, top: 0 }, next = end();
    for (var i = 0; i < blocks.length; i++) { if (blocks[i].line <= line) prev = blocks[i]; else { next = blocks[i]; break; } }
    if (next.line <= prev.line) return prev.top;
    return prev.top + (line - prev.line) / (next.line - prev.line) * (next.top - prev.top);
  }
  function maxY() { return Math.max(0, document.documentElement.scrollHeight - window.innerHeight); }
  addEventListener("scroll", function () {
    if (Date.now() < ignoreUntil) return;
    var span = Math.min(window.innerHeight, maxY());
    var tail = span > 0 ? Math.min(1, Math.max(0, 1 - (maxY() - window.scrollY) / span)) : 0;
    parent.postMessage({ mdSync: "scroll", line: lineAt(window.scrollY), tail: tail }, "*");
  }, { passive: true });
  addEventListener("message", function (e) {
    if (e.source !== parent || !e.data || e.data.mdSync !== "goto") return;
    collect();
    var y = topFor(e.data.line);
    y = Math.max(0, Math.round(y + (maxY() - y) * (e.data.tail || 0)));
    if (Math.abs(y - window.scrollY) > 1) { ignoreUntil = Date.now() + 120; window.scrollTo(0, y); }
  });
  addEventListener("resize", collect);
  addEventListener("keydown", function (e) { if (e.key === "Escape") parent.postMessage({ mdSync: "escape" }, "*"); });
  addEventListener("load", function () { collect(); parent.postMessage({ mdSync: "ready" }, "*"); });
  collect();
})();`;

  const newNonce = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, "0")).join("");

  /* ---------- pole JS (z jQuery) i konsola ---------- */

  const jsEl = $("htmlJs");
  const jsMetaEl = $("htmlJsMeta");
  const consoleEl = $("htmlConsole");
  const consoleMetaEl = $("htmlConsoleMeta");
  const CONSOLE_MAX_ROWS = 1000;   // np. console.log w setInterval nie zapcha strony

  /* Skrypt wstawiany na początek dokumentu w ramce: przekazuje console.* i błędy do panelu „Konsola”.
     RUN_ID odróżnia komunikaty bieżącego uruchomienia od spóźnionych z poprzedniego. */
  const CONSOLE_SCRIPT = `(function () {
  var RUN = RUN_ID;
  function tag(n) {
    var cls = typeof n.className === "string" ? n.className.trim() : "";
    return "<" + n.nodeName.toLowerCase() + (n.id ? "#" + n.id : "") + (cls ? "." + cls.split(/\\s+/).join(".") : "") + ">";
  }
  function show(v, top) {
    if (typeof v === "string") return top ? v : JSON.stringify(v);
    if (v === undefined) return "undefined";
    if (typeof v === "function") return "ƒ " + (v.name || "anonymous") + "()";
    if (typeof v === "symbol" || typeof v === "bigint") return String(v);
    if (v instanceof Error) return v.name + ": " + v.message;
    if (v === window) return "Window";
    if (v && v.nodeType === 1) return tag(v);
    if (v && v.nodeType) return v.nodeName;
    if (v && v.jquery) return "jQuery(" + v.length + ") [" + Array.prototype.map.call(v, function (x) { return show(x); }).join(", ") + "]";
    var seen = [];
    try {
      return JSON.stringify(v, function (k, x) {
        if (x === undefined || typeof x === "function" || typeof x === "symbol" || typeof x === "bigint") return show(x);
        if (x && typeof x === "object") {
          if (k !== "" && (x.nodeType || x.jquery || x === window || x instanceof Error)) return show(x);
          if (seen.indexOf(x) >= 0) return "[cykl]";
          seen.push(x);
        }
        return x;
      });
    } catch (e) { return String(v); }
  }
  function send(level, args, line) {
    parent.postMessage({ jsConsole: RUN, level: level, line: line,
      text: Array.prototype.map.call(args, function (a) { return show(a, true); }).join(" ") }, "*");
  }
  ["log", "info", "warn", "error", "debug"].forEach(function (l) {
    var orig = console[l];
    console[l] = function () { send(l, arguments); return orig.apply(console, arguments); };
  });
  addEventListener("error", function (e) { send("error", [e.message], e.lineno); });
  addEventListener("unhandledrejection", function (e) { send("error", ["Uncaught (in promise)", e.reason]); });
})();`;

  let runId = 0;
  let jsLines = { first: 0, count: 0 };   // gdzie w dokumencie ramki stoi kod z pola JS (numery linii błędów)

  // Dokument z konsolą, jQuery (js/jquery.js) i na końcu <body> kodem z pola JS (przy włączonym „Uruchamiaj skrypty”).
  function withJs(doc, run) {
    doc = afterDoctype(doc,
      `<script>${CONSOLE_SCRIPT.replace("RUN_ID", String(run))}<\/script>\n` +
      `<script>(${jqueryForPreview})();<\/script>`);
    const js = jsEl.value.replace(/<\/(script)/gi, "<\\/$1");   // zamykający znacznik skryptu w napisie zamknąłby blok
    if (!js.trim()) return { doc, first: 0, count: 0 };
    const end = doc.search(/<\/body\s*>(?![\s\S]*<\/body\s*>)/i);
    const at = end < 0 ? doc.length : end;
    const before = doc.slice(0, at);
    return {
      doc: before + `<script>\n${js}\n<\/script>\n` + doc.slice(at),
      first: before.split("\n").length + 1,
      count: js.split("\n").length
    };
  }

  function refreshConsoleMeta() {
    const n = consoleEl.childElementCount;
    consoleMetaEl.textContent = n ? `${n} ${plural(n, "wpis", "wpisy", "wpisów")}` : "";
  }

  function clearConsole() {
    consoleEl.textContent = "";
    refreshConsoleMeta();
  }

  function addConsoleRow(level, text) {
    const atEnd = consoleEl.scrollHeight - consoleEl.scrollTop - consoleEl.clientHeight < 4;
    const row = document.createElement("div");
    row.className = level;
    row.textContent = text;
    consoleEl.append(row);
    if (consoleEl.childElementCount > CONSOLE_MAX_ROWS) consoleEl.firstElementChild.remove();
    if (atEnd) consoleEl.scrollTop = consoleEl.scrollHeight;
    refreshConsoleMeta();
  }

  window.addEventListener("message", e => {
    const d = e.data;
    if (e.source !== previewEl.contentWindow || !d || d.jsConsole !== runId) return;
    let text = String(d.text);
    // Błąd w kodzie z pola JS: numer linii w tym polu (a nie w całym dokumencie ramki).
    if (jsLines.count && d.line >= jsLines.first && d.line <= jsLines.first + jsLines.count)
      text += `  (JS, linia ${Math.min(d.line - jsLines.first + 1, jsLines.count)})`;
    addConsoleRow(["log", "info", "warn", "error", "debug"].includes(d.level) ? d.level : "log", text);
  });

  // Motyw podglądu Markdown: „auto” = jak motyw strony, albo na stałe jasny / ciemny.
  const mdThemeEl = $("htmlMdTheme");
  const darkTheme = () => mdThemeEl.value === "auto"
    ? document.documentElement.getAttribute("data-theme") === "dark"
    : mdThemeEl.value === "dark";

  // sync: true — skrypt przewijania razem; frame: true — dokument dla ramki podglądu (nie dla nowej karty).
  // W ramce srcdoc adresy liczą się względem tej strony, więc „#nagłówek” przeładowałby ramkę zamiast
  // ją przewinąć — <base href="about:srcdoc"> to naprawia (obrazki z adresem względnym się wtedy nie wczytają).
  function markdownDocument(md, sync, frame) {
    const { html, lines } = markdownBody(md);
    let head = frame ? `<base href="about:srcdoc">\n` : "";
    let script = "";
    if (sync) {
      const nonce = newNonce();
      head += `<meta http-equiv="Content-Security-Policy" content="script-src 'nonce-${nonce}'">\n`;
      script = `<script nonce="${nonce}">${SYNC_SCRIPT.replace("TOTAL_LINES", String(lines))}<\/script>\n`;
    }
    return `<!doctype html>
<html lang="pl" data-theme="${darkTheme() ? "dark" : "light"}">
<head>
${head}<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Podgląd Markdown</title>
<style>${MD_STYLE}</style>
</head>
<body>
${html}${script}</body>
</html>`;
  }

  function isFullDocument(code) {
    return /^\s*(<!--[\s\S]*?-->\s*)*<!doctype\b/i.test(code) || /<html[\s>]/i.test(code);
  }

  function buildDocument(code) {
    if (isMarkdown()) return markdownDocument(code, false);
    if (wrapEl.value === "baseline") {
      // Silnik PDF Baseline (stary EvoPdf) nie zna flex ani grid i pomija takie „display” — np. <td style="display:flex">
      // zostaje zwykłą komórką. Chrome zrobiłby z niej kontener flex i rozbił tabelę, więc wartość psujemy tak samo.
      code = code.replace(/(display\s*:\s*)((?:inline-)?(?:flex|grid))\b/gi, "$1-brak-w-pdf-$2");
      return afterDoctype(isFullDocument(code) ? code : WRAPPERS.html5(code), BASELINE_STYLE);
    }
    const wrap = WRAPPERS[wrapEl.value];
    return wrap && !isFullDocument(code) ? wrap(code) : code;
  }

  // Blokada skryptów w nowej karcie (podgląd blokuje je atrybutem sandbox ramki).
  // Polityka CSP wstawiona na samym początku dokumentu, ale za <!doctype>, żeby nie
  // przełączyć strony w tryb zgodności.
  const NO_SCRIPTS_META = `<meta http-equiv="Content-Security-Policy" content="script-src 'none'">`;

  function blockScripts(doc) {
    return afterDoctype(doc, NO_SCRIPTS_META);
  }

  // Wstawia html na początku dokumentu, ale za <!doctype> (inaczej strona przeszłaby w tryb zgodności).
  function afterDoctype(doc, html) {
    const doctype = /^\s*(<!--[\s\S]*?-->\s*)*<!doctype[^>]*>/i.exec(doc);   // komentarze przed <!doctype> jak w isFullDocument
    return doctype
      ? doctype[0] + "\n" + html + doc.slice(doctype[0].length)
      : html + "\n" + doc;
  }

  function saveSettings() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        printWidth: printWidthEl.value,
        tabWidth: tabWidthEl.value,
        autoRefresh: autoRefreshEl.checked,
        allowScripts: allowScriptsEl.checked,
        wrap: wrapEl.value,
        type: typeEl.value,
        syncScroll: syncScrollEl.checked,
        mdTheme: mdThemeEl.value
      }));
    } catch (e) {}
  }

  function loadSettings() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const s = JSON.parse(raw);
      if (s.printWidth) printWidthEl.value = s.printWidth;
      if (s.tabWidth) tabWidthEl.value = s.tabWidth;
      if (typeof s.autoRefresh === "boolean") autoRefreshEl.checked = s.autoRefresh;
      if (typeof s.allowScripts === "boolean") allowScriptsEl.checked = s.allowScripts;
      if (s.wrap) wrapEl.value = s.wrap;
      if (s.type === "html" || s.type === "md") typeEl.value = s.type;
      if (typeof s.syncScroll === "boolean") syncScrollEl.checked = s.syncScroll;
      if (["auto", "light", "dark"].includes(s.mdTheme)) mdThemeEl.value = s.mdTheme;
    } catch (e) {}
  }

  function refreshMeta() {
    const text = inputEl.value;
    const lines = text === "" ? 0 : text.split("\n").length;
    metaEl.textContent = `${text.length} znaków, ${lines} linii`;
  }

  function refreshPreview() {
    // Sandbox bez allow-same-origin: nawet z włączonymi skryptami podgląd nie ma dostępu do tej strony.
    const scripts = allowScriptsEl.checked && !isMarkdown();   // w Markdown skrypty z treści są zawsze wyłączone
    const sync = isMarkdown() && syncScrollEl.checked;
    // Przewijanie razem: ramka uruchamia tylko własny skrypt synchronizacji (CSP z nonce, patrz SYNC_SCRIPT).
    previewEl.setAttribute("sandbox", scripts ? "allow-scripts allow-modals" : sync ? "allow-scripts" : "");
    previewEl.classList.toggle("md-dark", isMarkdown() && darkTheme());
    clearConsole();
    if (isMarkdown()) {
      previewEl.srcdoc = markdownDocument(inputEl.value, sync, true);
    } else if (scripts) {
      const built = withJs(buildDocument(inputEl.value), ++runId);
      jsLines = built;
      previewEl.srcdoc = built.doc;
    } else {
      previewEl.srcdoc = buildDocument(inputEl.value);
    }
    noteEl.textContent = isMarkdown() ? "Markdown (GitHub), skrypty wyłączone" : scripts ? "skrypty włączone" : "skrypty wyłączone";
  }

  // Opcje i przyciski z data-type widać tylko dla wybranego typu (np. „Otoczka” tylko dla HTML).
  function refreshType() {
    const md = isMarkdown();
    document.querySelectorAll("#panel-html [data-type]").forEach(el => {
      // data-scripts: pole JS i konsola tylko przy włączonym „Uruchamiaj skrypty”
      el.hidden = el.dataset.type !== typeEl.value || ("scripts" in el.dataset && !allowScriptsEl.checked);
    });
    inputEl.placeholder = md ? "Wklej tekst Markdown albo przeciągnij tu plik..." : "Wklej kod HTML albo przeciągnij tu plik...";
    previewEl.title = md ? "Podgląd Markdown" : "Podgląd HTML";
  }

  /* ---------- przewijanie razem (Markdown) ---------- */

  // Pole tekstowe nie zawija linii (white-space: pre), więc linia u góry = przewinięcie / wysokość linii.
  let editorIgnoreUntil = 0;

  function editorMetrics() {
    const st = getComputedStyle(inputEl);
    return { lh: parseFloat(st.lineHeight) || 20, pad: parseFloat(st.paddingTop) || 0 };
  }

  function editorTopLine() {
    const { lh, pad } = editorMetrics();
    return Math.max(0, (inputEl.scrollTop - pad) / lh);
  }

  const syncOn = () => isMarkdown() && syncScrollEl.checked;

  // Teksty w polu i w podglądzie mają różną wysokość, więc samo dopasowanie linii nie dojeżdża do końca.
  // Na ostatnim ekranie (tail 0 → 1) pozycja przechodzi płynnie w „koniec drugiej strony”.
  function editorTail() {
    const max = inputEl.scrollHeight - inputEl.clientHeight;
    const span = Math.min(inputEl.clientHeight, max);   // krótki tekst: od początku do końca przewijania
    return span > 0 ? Math.min(1, Math.max(0, 1 - (max - inputEl.scrollTop) / span)) : 0;
  }

  function previewGoTo(line) {
    if (previewEl.contentWindow) previewEl.contentWindow.postMessage({ mdSync: "goto", line, tail: editorTail() }, "*");
  }

  inputEl.addEventListener("scroll", () => {
    if (!syncOn() || performance.now() < editorIgnoreUntil) return;
    previewGoTo(editorTopLine());
  }, { passive: true });

  window.addEventListener("message", e => {
    if (e.source !== previewEl.contentWindow || !e.data || !syncOn()) return;
    if (e.data.mdSync === "ready") {
      // Po odświeżeniu (pisanie) podgląd wraca do miejsca, które widać w polu tekstowym.
      previewGoTo(editorTopLine());
    } else if (e.data.mdSync === "escape") {
      setFullView(false);   // Esc wciśnięty w podglądzie (fokus w ramce) zamyka pełny widok
    } else if (e.data.mdSync === "scroll") {
      const { lh, pad } = editorMetrics();
      const max = inputEl.scrollHeight - inputEl.clientHeight;
      const line = pad + e.data.line * lh;
      const top = Math.max(0, Math.round(line + (max - line) * (e.data.tail || 0)));
      if (Math.abs(top - inputEl.scrollTop) > 1) {
        editorIgnoreUntil = performance.now() + 120;
        inputEl.scrollTop = top;
      }
    }
  });

  /* ---------- „Kopiuj znacznik” (Markdown) ---------- */

  // Najczęściej używane znaczniki: wybór kopiuje wzór do schowka i lista wraca na „Kopiuj znacznik”.
  const MD_SNIPPETS = [
    ["Nagłówek 1", "# Nagłówek"],
    ["Nagłówek 2", "## Nagłówek"],
    ["Nagłówek 3", "### Nagłówek"],
    ["Pogrubienie", "**tekst**"],
    ["Kursywa", "*tekst*"],
    ["Przekreślenie", "~~tekst~~"],
    ["Kod w tekście", "`kod`"],
    ["Blok kodu", "```sql\nSELECT 1\n```"],
    ["Link", "[opis](https://adres)"],
    ["Obrazek", "![opis](https://adres/obrazek.png)"],
    ["Lista punkt.", "- pierwszy\n- drugi\n- trzeci"],
    ["Lista num.", "1. pierwszy\n2. drugi\n3. trzeci"],
    ["Lista zadań", "- [x] zrobione\n- [ ] do zrobienia"],
    ["Cytat", "> cytat"],
    ["Tabela", "| Kolumna 1 | Kolumna 2 |\n| --- | --- |\n| wartość | wartość |"],
    ["Linia pozioma", "---"]
  ];
  const snippetEl = $("htmlMdSnippet");
  const SNIPPET_LABEL = "Kopiuj znacznik…";
  // Dwie kolumny: nazwa, a od równej linii przykład. Lista ma czcionkę o stałej szerokości
  // (css/podglad-html.css), a nazwy są dopełnione twardymi spacjami (zwykłe lista by zwinęła).
  const nameWidth = Math.max(...MD_SNIPPETS.map(([name]) => name.length)) + 2;
  snippetEl.append(new Option(SNIPPET_LABEL, ""), ...MD_SNIPPETS.map(([name, code], k) =>
    new Option(name.padEnd(nameWidth, " ") + code.split("\n")[0] + (code.includes("\n") ? " …" : ""), String(k))));

  snippetEl.addEventListener("change", async () => {
    const k = snippetEl.value;
    if (k === "") return;
    const [name, code] = MD_SNIPPETS[Number(k)];
    const ok = await copyText(code);
    snippetEl.value = "";
    // Potwierdzenie w samej liście (pierwsza pozycja), po chwili wraca „Kopiuj znacznik…”.
    snippetEl.options[0].text = ok ? `Skopiowano: ${name}` : "Nie udało się skopiować";
    clearTimeout(snippetEl._timer);
    snippetEl._timer = setTimeout(() => { snippetEl.options[0].text = SNIPPET_LABEL; }, 1500);
  });

  let refreshTimer = null;

  function scheduleRefresh() {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(refreshPreview, 300);
  }

  async function formatHtml() {
    errorEl.textContent = "";
    if (!inputEl.value.trim()) {
      errorEl.textContent = isMarkdown() ? "Wklej tekst Markdown do sformatowania." : "Wklej kod HTML do sformatowania.";
      return;
    }

    const original = formatBtn.textContent;
    formatBtn.disabled = true;
    formatBtn.textContent = "Formatowanie…";

    try {
      const p = window.prettierPlugins;
      const useTabs = tabWidthEl.value === "tab";
      // Markdown: łamanie akapitów zostaje jak w tekście (proseWrap „preserve”), więc szerokość linii nie gra roli.
      inputEl.value = await window.prettier.format(inputEl.value, isMarkdown() ? {
        parser: "markdown",
        plugins: [p.markdown],
        proseWrap: "preserve",
        tabWidth: useTabs ? 2 : Number(tabWidthEl.value),
        useTabs: useTabs
      } : {
        parser: "html",
        plugins: [p.html, p.postcss, p.babel, p.estree],
        printWidth: Number(printWidthEl.value),
        tabWidth: useTabs ? 2 : Number(tabWidthEl.value),
        useTabs: useTabs,
        htmlWhitespaceSensitivity: "css"
      });
      refreshMeta();
      refreshPreview();
    } catch (err) {
      errorEl.textContent = "Błąd formatowania: " + err.message.split("\n")[0];
    } finally {
      formatBtn.disabled = false;
      formatBtn.textContent = original;
    }
  }

  inputEl.addEventListener("input", () => {
    errorEl.textContent = "";
    refreshMeta();
    if (autoRefreshEl.checked) scheduleRefresh();
  });

  // Ctrl+Enter: od razu odśwież podgląd, a potem sformatuj kod (po udanym formatowaniu
  // podgląd odświeża się jeszcze raz; przy błędzie zostaje podgląd bieżącego kodu).
  inputEl.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      refreshPreview();
      formatHtml();
    }
  });

  // Tab / Shift+Tab: wcięcia według listy „Wcięcie” (js/wciecia.js).
  enableTabIndent(inputEl, () => tabWidthEl.value);
  enableTabIndent(jsEl, () => tabWidthEl.value);

  // shortcut: nieskończona pętla w JS zawiesza kartę (ramka srcdoc działa w tym samym procesie) —
  // jeśli to będzie problem, uruchamiać kod JS tylko Ctrl+Enter / „Odśwież podgląd”.
  function refreshJsMeta() {
    const lines = jsEl.value === "" ? 0 : jsEl.value.split("\n").length;
    jsMetaEl.textContent = lines ? `${lines} ${plural(lines, "linia", "linie", "linii")}` : "";
  }

  jsEl.addEventListener("input", () => {
    refreshJsMeta();
    if (autoRefreshEl.checked) scheduleRefresh();
  });

  jsEl.addEventListener("keydown", e => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      refreshPreview();
    }
  });

  $("htmlConsoleClearBtn").addEventListener("click", clearConsole);

  formatBtn.addEventListener("click", formatHtml);
  $("htmlRefreshBtn").addEventListener("click", refreshPreview);

  $("htmlCopyBtn").addEventListener("click", async (e) => {
    const button = e.currentTarget;
    if (await copyText(inputEl.value)) flashButton(button, "Skopiowano");
    else errorEl.textContent = "Nie udało się skopiować — zaznacz i skopiuj ręcznie.";
  });

  /* ---------- pełny widok podglądu ---------- */

  const outCardEl = previewEl.closest(".field");
  const fullBtn = $("htmlFullBtn");

  function setFullView(on) {
    if (outCardEl.classList.contains("html-full") === on) return;
    outCardEl.classList.toggle("html-full", on);
    document.documentElement.classList.toggle("html-full-open", on);
    fullBtn.textContent = on ? "⤡ Zamknij pełny widok" : "⤢ Pełny widok";
  }

  fullBtn.addEventListener("click", () => setFullView(!outCardEl.classList.contains("html-full")));

  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && outCardEl.classList.contains("html-full")) setFullView(false);
  });

  // Kodowanie podane jawnie: fragmenty bez <meta charset> (np. szablony maili) przeglądarka
  // czytałaby inaczej jako Windows-1250/1252 i polskie znaki zamieniałyby się w krzaki.
  // Nowa karta dostaje tę samą otoczkę co podgląd, a przy wyłączonych skryptach — blokadę CSP.
  $("htmlOpenBtn").addEventListener("click", () => {
    let doc = buildDocument(inputEl.value);
    doc = allowScriptsEl.checked && !isMarkdown() ? withJs(doc, 0).doc : blockScripts(doc);
    const blob = new Blob([doc], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    window.open(url, "_blank");
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  });

  // „Wstaw otoczkę”: ta sama struktura co w podglądzie, ale zapisana w kodzie.
  // Zamiana przez execCommand, żeby Ctrl+Z ją cofał.
  $("htmlWrapBtn").addEventListener("click", () => {
    errorEl.textContent = "";
    const code = inputEl.value;
    const wrap = WRAPPERS[wrapEl.value];
    if (wrapEl.value === "baseline") {
      errorEl.textContent = "Style Baseline dokłada sam system przy wydruku — nie wstawiaj ich do kodu. Do wstawienia wybierz stronę HTML5 albo e-mail.";
      return;
    }
    if (!wrap) {
      errorEl.textContent = "Wybierz na liście „Otoczka” stronę HTML5 albo e-mail.";
      return;
    }
    if (isFullDocument(code)) {
      errorEl.textContent = "Kod ma już własną strukturę dokumentu (<!doctype> albo <html>), więc otoczka nie jest potrzebna.";
      return;
    }
    const wrapped = wrap(code.trim());
    inputEl.focus();
    inputEl.setSelectionRange(0, code.length);
    // Długi kod bez execCommand — w Chrome trwałoby to sekundy (FILE_UNDO_MAX_CHARS w js/plik-do-pola.js).
    if (wrapped.length > FILE_UNDO_MAX_CHARS || !document.execCommand("insertText", false, wrapped)) {
      inputEl.value = wrapped;
      inputEl.dispatchEvent(new Event("input", { bubbles: true }));
    }
    inputEl.setSelectionRange(0, 0);
    inputEl.scrollTop = 0;
    refreshPreview();
  });

  $("htmlClearBtn").addEventListener("click", () => {
    inputEl.value = "";
    jsEl.value = "";
    refreshJsMeta();
    errorEl.textContent = "";
    refreshMeta();
    refreshPreview();
  });

  [printWidthEl, tabWidthEl, autoRefreshEl].forEach(el => el.addEventListener("change", saveSettings));
  [allowScriptsEl, wrapEl, syncScrollEl, mdThemeEl].forEach(el => el.addEventListener("change", () => {
    if (el === allowScriptsEl) refreshType();
    saveSettings();
    refreshPreview();
  }));

  // „Zapisz…”: zawartość pola, nazwa wczytanego pliku (jeśli był) z końcówką typu.
  let loadedName = null;
  attachFileSave($("htmlSaveBtn"), {
    getText: () => inputEl.value,
    getName: () => fileNameWithExt(loadedName || (isMarkdown() ? "notatka" : "strona"), isMarkdown() ? ".md" : ".html"),
    emptyMessage: "Pole jest puste — nie ma czego zapisać.",
    onError: msg => { errorEl.textContent = msg; }
  });

  // Wczytany plik (js/plik-do-pola.js): typ podglądu według rozszerzenia (.md → Markdown, .html → HTML).
  inputEl.addEventListener("fileloaded", e => {
    loadedName = e.detail.file.name;
    const ext = (/\.([^.]+)$/.exec(e.detail.file.name) || [])[1]?.toLowerCase();
    const type = ext === "md" || ext === "markdown" ? "md" : ext === "html" || ext === "htm" ? "html" : null;
    if (type && type !== typeEl.value) {
      typeEl.value = type;
      typeEl.dispatchEvent(new Event("change"));
    } else {
      refreshPreview();
    }
  });

  typeEl.addEventListener("change", () => {
    errorEl.textContent = "";
    refreshType();
    saveSettings();
    refreshPreview();
  });

  // Przełączenie motywu strony (js/zakladki.js ustawia data-theme) — podgląd Markdown w nowym motywie.
  new MutationObserver(() => { if (isMarkdown()) refreshPreview(); })
    .observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

  loadSettings();
  refreshType();
  refreshMeta();
  refreshPreview();
})();

