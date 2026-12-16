/* =====================================================================
   Wspólne: podgląd kodu jako drzewo — numery linii, zwijanie, kolorowanie
   i ścieżka klikniętej linii (XPath dla XML/HTML, $.a.b[0] dla JSON).
   Działa na sformatowanym tekście: zakres zwijania wynika z wcięć,
   więc jeden mechanizm obsługuje XML, HTML i JSON.
   Duże listy (elementy tablicy JSON, elementy-dzieci w XML/HTML) są dzielone
   na grupy po CODE_TREE_GROUP_SIZE, domyślnie zwinięte — jak w przeglądarce JSON Firefoksa.
   Na stronie powstają tylko wiersze widoczne w oknie (wszystkie mają tę samą wysokość),
   więc szybkość nie zależy od długości wyniku.
   Użycie: const tree = createCodeTree(kontener, { onSelect(ścieżka) });
           tree.render(tekst, "xml" | "html" | "json");
           tree.expandAll(); tree.collapseAll(); tree.showLevel(n);
   ===================================================================== */
const CODE_TREE_MAX_LINES = 500000;
const CODE_TREE_GROUP_SIZE = 100;

function createCodeTree(container, { onSelect } = {}) {
  let lines = [], info = [], lang = null;
  let groups = [];              // grupy po CODE_TREE_GROUP_SIZE: { start, end, parent, from, to, collapsed, … }
  let groupsAt = new Map();     // linia → grupy zaczynające się na niej (od zewnętrznej)
  let lineShift = [];           // w ilu grupach leży linia (dodatkowe wcięcie w drzewie)
  let visible = [];             // widoczne wiersze po kolei: numer linii albo { group }
  let currentKey = null;        // wybrany wiersz: "l<linia>" albo "g<nr grupy>"
  let marked = null;            // linie trafień wyszukiwania (słabsze podświetlenie) albo null
  let htmlCache = [], markupModes = null;

  const span = (cls, s) => s ? `<span class="${cls}">${escapeHtml(s)}</span>` : "";
  const indentOf = line => /^[ \t]*/.exec(line)[0].replace(/\t/g, "    ").length;
  const isMarkup = () => lang === "xml" || lang === "html";

  /* ---------- kolorowanie ---------- */

  // XML/HTML: stan przechodzi między liniami (komentarz, CDATA i tag mogą mieć kilka linii).
  // highlightMarkupLine(linia, stan na początku) → [html, stan na końcu].
  function highlightMarkupLine(line, mode) {
    let out = "", i = 0;
    while (i < line.length) {
      if (mode === "comment" || mode === "cdata" || mode === "pi") {
        const end = { comment: "-->", cdata: "]]>", pi: "?>" }[mode];
        const j = line.indexOf(end, i);
        const stop = j === -1 ? line.length : j + end.length;
        out += span("tk-com", line.slice(i, stop));
        if (j !== -1) mode = "text";
        i = stop;
      } else if (mode === "tag") {
        const rest = line.slice(i);
        let m;
        if ((m = /^\s+/.exec(rest))) { out += m[0]; }
        else if ((m = /^\/?>/.exec(rest))) { out += span("tk-tag", m[0]); mode = "text"; }
        else if ((m = /^"[^"]*"?|^'[^']*'?/.exec(rest))) { out += span("tk-val", m[0]); }
        else if ((m = /^=/.exec(rest))) { out += span("tk-punc", m[0]); }
        else { m = /^[^\s=>"'\/]+|^./.exec(rest); out += span("tk-attr", m[0]); }
        i += m[0].length;
      } else {
        const rest = line.slice(i);
        let m;
        if (rest.startsWith("<!--")) mode = "comment";
        else if (rest.startsWith("<![CDATA[")) mode = "cdata";
        else if (rest.startsWith("<?") || /^<!DOCTYPE/i.test(rest)) mode = "pi";
        else if ((m = /^<\/?[^\s>\/!?]+/.exec(rest))) { out += span("tk-tag", m[0]); i += m[0].length; mode = "tag"; continue; }
        if (mode !== "text") {
          if (mode === "pi" && /^<!DOCTYPE/i.test(rest)) {
            const j = rest.indexOf(">");
            out += span("tk-com", j === -1 ? rest : rest.slice(0, j + 1));
            i += j === -1 ? rest.length : j + 1;
            mode = j === -1 ? "pi" : "text";
          }
          continue;
        }
        m = /^[^<&]+|^&[^;\s<]*;?|^</.exec(rest);
        out += span(m[0][0] === "&" ? "tk-ent" : "tk-text", m[0]);
        i += m[0].length;
      }
    }
    return [out, mode];
  }

  function highlightJson(line) {
    let out = "", m;
    const re = /("(?:\\.|[^"\\])*"?)(\s*:)?|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|(true|false|null)\b|([{}\[\],:])|(\s+)|(.)/g;
    while ((m = re.exec(line))) {
      if (m[1]) out += span(m[2] ? "tk-key" : "tk-str", m[1]) + (m[2] ? span("tk-punc", m[2]) : "");
      else if (m[3]) out += span("tk-num", m[3]);
      else if (m[4]) out += span("tk-lit", m[4]);
      else if (m[5]) out += span("tk-punc", m[5]);
      else out += escapeHtml(m[0]);
    }
    return out;
  }

  // Kolorowanie liczone dopiero dla wierszy, które trafiają na ekran. Dla XML/HTML stan na początku
  // każdej linii (komentarz, CDATA, tag w kilku liniach) zbiera jedno przejście w render().
  function lineHtml(i) {
    if (htmlCache[i] === undefined) {
      htmlCache[i] = isMarkup() ? highlightMarkupLine(lines[i], markupModes[i])[0] : highlightJson(lines[i]);
    }
    return htmlCache[i];
  }

  /* ---------- struktura: zakresy zwijania i ścieżki ---------- */

  const isCloser = t => isMarkup() ? /^<\//.test(t) : /^[}\]]/.test(t);
  const isTagContinuation = t => isMarkup() && /^\/?>/.test(t);   // „>” zamykające tag z atrybutami w kilku liniach (Prettier)

  function analyze() {
    info = lines.map((line, i) => ({ indent: indentOf(line), text: line.trim(), i }));

    // Zakres zwijania: linie głębiej wcięte + linia zamykająca na tym samym poziomie.
    info.forEach((a, i) => {
      if (!a.text) return;
      let j = i + 1, deeper = false;
      while (j < info.length) {
        const b = info[j];
        if (!b.text || b.indent > a.indent) { if (b.text) deeper = true; j++; }
        else if (b.indent === a.indent && isTagContinuation(b.text)) j++;
        else break;
      }
      if (!deeper) return;
      let end = j - 1;
      while (end > i && !info[end].text) end--;
      if (j < info.length && info[j].indent === a.indent && isCloser(info[j].text)) { end = j; a.closer = info[j].text; }
      a.end = end;
    });

    // Węzły i rodzice — stos według wcięć.
    const stack = [];
    info.forEach(a => {
      if (!a.text) return;
      while (stack.length && stack[stack.length - 1].indent > a.indent) stack.pop();
      const top = stack[stack.length - 1];
      if (top && top.indent === a.indent && (isCloser(a.text) || isTagContinuation(a.text))) {
        a.owner = top;
        if (isCloser(a.text)) stack.pop();
        return;
      }
      while (stack.length && stack[stack.length - 1].indent >= a.indent) stack.pop();
      const parent = stack[stack.length - 1] || null;
      const label = nodeLabel(a.text, parent);
      if (label === null) { a.owner = parent; return; }
      a.node = true;
      a.label = label;
      a.parent = parent;
      stack.push(a);
    });

    // Numer wśród rodzeństwa o tej samej nazwie (XML) albo pozycja w tablicy (JSON).
    const groups = new Map();
    info.forEach(a => {
      if (!a.node) return;
      const key = (a.parent ? a.parent.i : -1) + "\u0000" + (a.label.name ?? "#item");
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(a);
    });
    groups.forEach(list => list.forEach((a, k) => { a.pos = k; a.count = list.length; }));
    buildGroups();
  }

  // Grupy po CODE_TREE_GROUP_SIZE: elementy tablicy JSON, w XML/HTML wszystkie elementy-dzieci.
  // Grupa obejmuje linie od pierwszego dziecka do ostatniej linii ostatniego dziecka (z tekstem,
  // komentarzami i przecinkami pomiędzy). Domyślnie zwinięta.
  function buildGroups() {
    groups = [];
    groupsAt = new Map();
    const children = new Map();
    info.forEach(a => {
      if (!a.node || !a.parent) return;
      if (!children.has(a.parent)) children.set(a.parent, []);
      children.get(a.parent).push(a);
    });
    const lastLine = a => {
      let end = a.end !== undefined ? a.end : a.i;
      while (end + 1 < info.length && info[end + 1].owner === a) end++;
      return end;
    };
    children.forEach((list, parent) => {
      if (list.length <= CODE_TREE_GROUP_SIZE) return;
      if (!isMarkup() && !/\[$/.test(parent.text)) return;   // w JSON tylko tablice
      for (let k = 0; k < list.length; k += CODE_TREE_GROUP_SIZE) {
        const chunk = list.slice(k, k + CODE_TREE_GROUP_SIZE);
        const next = list[k + CODE_TREE_GROUP_SIZE];
        const g = {
          parent,
          from: k,
          to: k + chunk.length - 1,
          start: chunk[0].i,
          end: next ? next.i - 1 : lastLine(chunk[chunk.length - 1]),
          collapsed: true,
          // XML/HTML: ten sam element w całej grupie → „object[1…100]” z numerami jak w XPath
          // (pozycja wśród elementów o tej nazwie, od 1).
          name: isMarkup() && chunk.every(c => c.label.name === chunk[0].label.name) ? chunk[0].label.name : null,
          namePos: [chunk[0].pos, chunk[chunk.length - 1].pos]
        };
        while (g.end > g.start && !info[g.end].text) g.end--;
        chunk.forEach(c => { c.group = g; });
        groups.push(g);
      }
    });
    groups.sort((x, y) => x.start - y.start || y.end - x.end);
    groups.forEach((g, k) => {
      g.id = k;
      if (!groupsAt.has(g.start)) groupsAt.set(g.start, []);
      groupsAt.get(g.start).push(g);
    });

    // Dodatkowe wcięcie linii w grupach, żeby było widać, co do grupy należy.
    lineShift = new Array(info.length).fill(0);
    groups.forEach(g => { for (let i = g.start; i <= g.end; i++) lineShift[i]++; });
  }

  function nodeLabel(text, parent) {
    if (isMarkup()) {
      const m = /^<([^\s\/>!?]+)/.exec(text);
      return m ? { name: m[1] } : null;
    }
    if (isCloser(text)) return null;
    const key = /^("(?:\\.|[^"\\])*")\s*:/.exec(text);
    if (key) {
      let name;
      try { name = JSON.parse(key[1]); } catch (e) { name = key[1].slice(1, -1); }
      return { name };
    }
    return parent && /\[$/.test(parent.text) ? { index: true } : parent ? null : { root: true };
  }

  function pathOf(a) {
    while (a && !a.node) a = a.owner;
    const chain = [];
    for (let n = a; n; n = n.parent) chain.unshift(n);
    if (!chain.length) return "";
    if (isMarkup()) return "/" + chain.map(n => n.label.name + (n.count > 1 ? `[${n.pos + 1}]` : "")).join("/");
    return "$" + chain.map(n => {
      if (n.label.root) return "";
      if (n.label.index) return `[${n.pos}]`;
      return /^[A-Za-z_$][\w$]*$/.test(n.label.name) ? "." + n.label.name : `[${JSON.stringify(n.label.name)}]`;
    }).join("");
  }

  /* ---------- wyświetlanie ---------- */

  const linesWord = n => plural(n, "linia", "linie", "linii");

  function summary(a) {
    const hidden = a.end - a.i - (a.closer ? 1 : 0);
    return `<span class="ct-sum"> … ${a.closer ? escapeHtml(a.closer) + " " : ""}<em>(${hidden} ${linesWord(hidden)})</em></span>`;
  }

  // JSON: indeksy tablicy (od 0). XML/HTML: numery jak w XPath (od 1) — dla grupy jednego elementu
  // pozycje wśród elementów o tej nazwie, dla mieszanej kolejne numery dzieci.
  function groupLabel(g) {
    if (!isMarkup()) return `[${g.from}…${g.to}]`;
    if (g.name) return `${escapeHtml(g.name)}[${g.namePos[0] + 1}…${g.namePos[1] + 1}]`;
    return `[${g.from + 1}…${g.to + 1}]`;
  }

  function groupSummary(g) {
    const n = g.to - g.from + 1, count = g.end - g.start + 1;
    return `<span class="ct-sum"><em>(${n} ${plural(n, "element", "elementy", "elementów")}, ${count} ${linesWord(count)})</em></span>`;
  }

  // Lista widocznych wierszy: pomija linie w zwiniętych węzłach i grupach.
  // Bez operacji na stronie — kilka milisekund nawet dla setek tysięcy linii.
  function rebuildVisible() {
    visible = [];
    let hideUntil = -1;
    for (let i = 0; i < info.length; i++) {
      const gs = groupsAt.get(i);
      if (gs) gs.forEach(g => {
        if (i > hideUntil) {
          visible.push({ group: g });
          if (g.collapsed) hideUntil = Math.max(hideUntil, g.end);
        }
      });
      if (i > hideUntil) {
        visible.push(i);
        if (info[i].collapsed) hideUntil = Math.max(hideUntil, info[i].end);
      }
    }
  }

  /* Na stronie są tylko wiersze w oknie (z zapasem OVERSCAN w górę i w dół). Każdy wiersz ma
     wysokość jednej linii, więc jego pozycję wyznacza numer na liście widocznych. */
  const OVERSCAN = 60;
  let spacer = null, rowsEl = null, rendered = [0, 0], rowH = 20;

  function rowHeight() {
    const lh = parseFloat(getComputedStyle(container).lineHeight);
    return lh > 0 ? lh : 20;
  }

  function padTop() { return parseFloat(getComputedStyle(container).paddingTop) || 0; }

  const shiftStyle = n => n > 0 ? ` style="padding-left:${n * 2}ch"` : "";

  function rowHtml(item) {
    if (typeof item === "object") {
      const g = item.group, key = "g" + g.id;
      return `<div class="ct-line ct-node ct-group${currentKey === key ? " ct-current" : ""}" data-k="${key}" aria-expanded="${!g.collapsed}">` +
        `<span class="ct-ln"></span><span class="ct-fold" aria-hidden="true">${g.collapsed ? "▸" : "▾"}</span>` +
        `<span class="ct-tx"${shiftStyle(lineShift[g.start] - 1)}>${" ".repeat(info[g.start].indent)}<span class="ct-glabel">${groupLabel(g)}</span>${g.collapsed ? " " + groupSummary(g) : ""}</span></div>`;
    }
    const i = item, a = info[i], key = "l" + i;
    // Strzałka to zwykły <span>, nie <button> — inaczej styl „prosty” zrobiłby z niej natywny przycisk.
    const node = a.end !== undefined;
    return `<div class="ct-line${node ? " ct-node" : ""}${marked && marked.has(i) ? " ct-match" : ""}${currentKey === key ? " ct-current" : ""}" data-k="${key}"${node ? ` aria-expanded="${!a.collapsed}"` : ""}>` +
      `<span class="ct-ln">${i + 1}</span><span class="ct-fold" aria-hidden="true">${node ? (a.collapsed ? "▸" : "▾") : ""}</span>` +
      `<span class="ct-tx"${shiftStyle(lineShift[i])}>${lineHtml(i) || " "}${a.collapsed ? summary(a) : ""}</span></div>`;
  }

  // force: przebuduj wiersze także wtedy, gdy okno mieści się w już wyświetlonym zakresie (po zwinięciu, rozwinięciu…).
  function paint(force) {
    if (!rowsEl) return;
    const h = rowHeight();
    if (h !== rowH) { rowH = h; force = true; }
    spacer.style.height = visible.length * rowH + "px";
    const top = container.scrollTop - padTop();
    const first = Math.max(0, Math.floor(top / rowH));
    const last = Math.min(visible.length, Math.ceil((top + container.clientHeight) / rowH));
    if (!force && first >= rendered[0] && last <= rendered[1]) return;
    const from = Math.max(0, first - OVERSCAN), to = Math.min(visible.length, last + OVERSCAN);
    rendered = [from, to];
    rowsEl.style.top = from * rowH + "px";
    let html = "";
    for (let k = from; k < to; k++) html += rowHtml(visible[k]);
    rowsEl.innerHTML = html;
  }

  // Przewijanie: zdarzenie przychodzi najwyżej raz na klatkę, a paint() bez force nic nie robi,
  // dopóki okno mieści się w zapasie wyświetlonych wierszy.
  container.addEventListener("scroll", () => paint(false), { passive: true });
  // Zmiana wysokości (uchwyt, pełny widok, przełączenie Tekst / Drzewo) — dorysuj wiersze.
  if (window.ResizeObserver) new ResizeObserver(() => paint(true)).observe(container);

  function refresh() {
    rebuildVisible();
    paint(true);
  }

  function render(text, language) {
    lang = language;
    lines = text.split("\n");
    currentKey = null;
    marked = null;
    htmlCache = [];
    markupModes = null;
    const tooBig = lines.length > CODE_TREE_MAX_LINES;
    container.classList.toggle("ct-message", tooBig);   // sam komunikat — bez kolumny numerów w tle
    if (tooBig) {
      rowsEl = spacer = null;
      container.innerHTML = `<div class="ct-too-big">Wynik ma ${lines.length} linii — drzewo pokazuje najwyżej ${CODE_TREE_MAX_LINES}. Przełącz na „Tekst”.</div>`;
      return false;
    }
    analyze();
    if (isMarkup()) {
      markupModes = new Array(lines.length);
      let mode = "text";
      for (let i = 0; i < lines.length; i++) { markupModes[i] = mode; mode = highlightMarkupLine(lines[i], mode)[1]; }
    }
    // Szerokość do przewijania w poziomie: najdłuższa linia (tabulator = 4 znaki, wcięcie grup)
    // i zapas na podsumowanie zwiniętego węzła.
    let maxCols = 0;
    for (let i = 0; i < lines.length; i++) {
      const tabs = (lines[i].match(/\t/g) || []).length;
      maxCols = Math.max(maxCols, lines[i].length + 3 * tabs + 2 * lineShift[i]);
    }
    const digits = Math.max(2, String(lines.length).length);   // jak numery w polach tekstowych (js/numery-linii.js)
    container.style.setProperty("--ct-digits", digits);
    container.innerHTML = `<div class="ct-spacer" style="--ct-cols:${maxCols + 40}"><div class="ct-rows"></div></div>`;
    spacer = container.firstChild;
    rowsEl = spacer.firstChild;
    rendered = [0, 0];
    container.scrollTop = 0;
    container.scrollLeft = 0;
    refresh();
    return true;
  }

  function itemOf(key) {
    return key[0] === "g" ? { group: groups[Number(key.slice(1))] } : Number(key.slice(1));
  }

  // Kliknięcie w linię węzła (albo grupy) zwija / rozwija go jak strzałka — ale nie po zaznaczeniu tekstu myszą.
  // Dwuklik (zaznaczenie słowa) przełącza dwa razy, więc węzeł zostaje jak był.
  container.addEventListener("click", e => {
    const row = e.target.closest(".ct-line");
    if (!row || !row.dataset.k) return;
    const item = itemOf(row.dataset.k);
    const onArrow = !!e.target.closest(".ct-fold, .ct-sum");
    const selecting = !onArrow && e.detail === 1 && String(window.getSelection()).length > 0;
    const target = typeof item === "object" ? item.group : info[item].end !== undefined ? info[item] : null;
    const toggle = target && !selecting && e.detail <= 2;
    if (toggle) target.collapsed = !target.collapsed;
    select(row.dataset.k);
    if (toggle) refresh();
  });

  function select(key) {
    currentKey = key;
    if (rowsEl) {
      rowsEl.querySelectorAll(".ct-current").forEach(r => r.classList.remove("ct-current"));
      const row = rowsEl.querySelector(`[data-k="${key}"]`);
      if (row) row.classList.add("ct-current");
    }
    const item = itemOf(key);
    if (onSelect) onSelect(pathOf(typeof item === "object" ? item.group.parent : info[item]));
  }

  // Poziom na ekranie: węzły nadrzędne i grupy (grupa to osobny poziom, jak w Firefoksie).
  function depthOf(a) {
    let d = 0;
    for (let n = a; n.parent; n = n.parent) d += n.group ? 2 : 1;
    return d;
  }

  const foldable = a => a.end !== undefined && !!a.node;

  return {
    render,
    expandAll() {
      info.forEach(a => { a.collapsed = false; });
      groups.forEach(g => { g.collapsed = false; });
      refresh();
    },
    collapseAll() {
      info.forEach(a => { a.collapsed = foldable(a); });
      groups.forEach(g => { g.collapsed = true; });
      refresh();
    },
    // Rozwija n poziomów, głębsze zwija (1 = element główny rozwinięty, jego dzieci zwinięte).
    // Grupa po 100 liczy się jako poziom — tak, jak widać ją w drzewie.
    showLevel(n) {
      info.forEach(a => { a.collapsed = foldable(a) && depthOf(a) >= n; });
      groups.forEach(g => { g.collapsed = depthOf(g.parent) + 1 >= n; });
      refresh();
    },
    // Linie trafień wyszukiwania (numery od 0) — słabsze podświetlenie; null wyłącza.
    setMarked(lineNumbers) {
      marked = lineNumbers && lineNumbers.length ? new Set(lineNumbers) : null;
      paint(true);
    },
    // Zdejmuje zaznaczenie wiersza (przycisk „wyczyść” w nawigacji formatera).
    clearSelection() {
      currentKey = null;
      if (rowsEl) rowsEl.querySelectorAll(".ct-current").forEach(r => r.classList.remove("ct-current"));
    },
    // Lista węzłów do nawigacji: numer linii (od 0) i ścieżka.
    nodes() { return info.filter(a => a.node).map(a => ({ line: a.i, path: pathOf(a) })); },
    // Rozwija węzły i grupy nad linią oraz sam węzeł, zaznacza linię i przewija do niej (na środek).
    reveal(i) {
      info.forEach(a => { if (a.collapsed && a.i <= i && i <= a.end) a.collapsed = false; });
      groups.forEach(g => { if (g.collapsed && g.start <= i && i <= g.end) g.collapsed = false; });
      currentKey = "l" + i;
      refresh();   // najpierw nowa wysokość drzewa — inaczej przewinięcie zatrzymałoby się na starej
      const k = visible.indexOf(i);
      container.scrollTop = Math.max(0, padTop() + k * rowH - container.clientHeight / 2 + rowH / 2);
      paint(true);
      select(currentKey);
    }
  };
}
