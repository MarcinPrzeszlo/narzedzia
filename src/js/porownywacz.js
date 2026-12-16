/* =====================================================================
   Porównywacz tekstów
   ===================================================================== */
(function () {
  const text1El = document.getElementById("text1");
  const text2El = document.getElementById("text2");
  const meta1El = document.getElementById("meta1");
  const meta2El = document.getElementById("meta2");
  const modeEl = document.getElementById("mode");
  const typeEl = document.getElementById("cmpType");
  const xmlDropCommentsEl = document.getElementById("xmlDropComments");
  const xmlDropPIsEl = document.getElementById("xmlDropPIs");
  const xmlSummaryEl = document.getElementById("tcXmlSummary");
  const ignoreCaseEl = document.getElementById("ignoreCase");
  const ignoreWhitespaceEl = document.getElementById("ignoreWhitespace");
  const trimLinesEl = document.getElementById("trimLines");
  const errorEl = document.getElementById("tcError");
  const resultsSection = document.getElementById("resultsSection");
  const statsEl = document.getElementById("stats");
  const diffOutputEl = document.getElementById("diffOutput");
  const onlyDiffsEl = document.getElementById("onlyDiffs");
  const syncToggles = document.querySelectorAll(".sync-scroll-toggle");

  // Górna granica pracy algorytmu porównania (w przybliżeniu kwadrat liczby różnic).
  // Wystarcza na tysiące zmienionych linii; dla tekstów różniących się prawie wszystkim przerywa po kilku sekundach.
  const DIFF_BUDGET = 20_000_000;
  const DIFF_TOO_BIG = new Error("diff-too-big");
  const STORAGE_KEY = "porownywacz-tekstow:settings";

  function saveSettings() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        mode: modeEl.value,
        type: typeEl.value,
        xmlDropComments: xmlDropCommentsEl.checked,
        xmlDropPIs: xmlDropPIsEl.checked,
        ignoreCase: ignoreCaseEl.checked,
        ignoreWhitespace: ignoreWhitespaceEl.checked,
        trimLines: trimLinesEl.checked,
        onlyDiffs: onlyDiffsEl.checked,
        syncScroll: syncToggles[0].checked
      }));
    } catch (e) {}
  }

  function loadSettings() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const s = JSON.parse(raw);
      if (s.mode) modeEl.value = s.mode;
      if (s.type) typeEl.value = s.type;
      if (typeof s.xmlDropComments === "boolean") xmlDropCommentsEl.checked = s.xmlDropComments;
      if (typeof s.xmlDropPIs === "boolean") xmlDropPIsEl.checked = s.xmlDropPIs;
      if (typeof s.ignoreCase === "boolean") ignoreCaseEl.checked = s.ignoreCase;
      if (typeof s.ignoreWhitespace === "boolean") ignoreWhitespaceEl.checked = s.ignoreWhitespace;
      if (typeof s.trimLines === "boolean") trimLinesEl.checked = s.trimLines;
      if (typeof s.onlyDiffs === "boolean") onlyDiffsEl.checked = s.onlyDiffs;
      if (typeof s.syncScroll === "boolean") syncToggles.forEach(el => { el.checked = s.syncScroll; });
    } catch (e) {}
  }

  function applyTextAction(action, text) {
    switch (action) {
      case "lowercase":
        return text.toLowerCase();
      case "sortLines":
        return text.split("\n").sort((a, b) => a.localeCompare(b, "pl")).join("\n");
      case "linebreaksToSpaces":
        return text.split(/\r?\n/).join(" ").replace(/[ \t]+/g, " ").trim();
      case "removeExcessWhitespace":
        return text.split("\n").map(l => l.replace(/[ \t]+/g, " ").trim()).join("\n").replace(/\n{3,}/g, "\n\n").trim();
      default:
        return text;
    }
  }

  function countMeta(text) {
    const chars = text.length;
    const words = (text.match(/\S+/g) || []).length;
    const lines = text === "" ? 0 : text.split("\n").length;
    return `${chars} znaków, ${words} słów, ${lines} linii`;
  }

  function refreshMeta() {
    meta1El.textContent = countMeta(text1El.value);
    meta2El.textContent = countMeta(text2El.value);
  }

  const isXml = () => typeEl.value === "xml";

  // Dla XML opcje tekstowe (wielkość liter, spacje) nie działają — ukryłyby różnice w wartościach.
  // Zapis XML ujednolica przycisk „Normalizuj XML”.
  function preprocess(text) {
    if (isXml()) return text;
    let t = text;
    if (trimLinesEl.checked) {
      t = t.split("\n").map(line => line.replace(/^[ \t]+|[ \t]+$/g, "")).join("\n");
    }
    if (ignoreWhitespaceEl.checked) {
      t = t.split("\n").map(line => line.replace(/[ \t]+/g, " ")).join("\n");
    }
    return t;
  }

  function tokenize(text, mode) {
    if (mode === "char") return Array.from(text);
    if (mode === "line" || mode === "line-side") return text.split("\n");
    return text.split(/(\s+)/).filter(t => t.length > 0);
  }

  function compareKey(tok) {
    return ignoreCaseEl.checked && !isXml() ? tok.toLowerCase() : tok;
  }

  /* Najkrótszy skrypt zmian algorytmem Myersa (jak git diff) w wersji o liniowej pamięci:
     czas zależy od długości tekstów razy liczba różnic, a nie od iloczynu długości,
     więc tysiące linii z niewieloma zmianami liczą się w ułamku sekundy.
     Elementy zamieniamy na liczby (ten sam klucz porównania = ta sama liczba).
     Zwraca null, gdy teksty różnią się tak bardzo, że praca przekroczyłaby DIFF_BUDGET. */
  function computeDiff(a, b) {
    const ids = new Map();
    const toId = tok => {
      const key = compareKey(tok);
      let id = ids.get(key);
      if (id === undefined) { id = ids.size; ids.set(key, id); }
      return id;
    };
    const A = Int32Array.from(a, toId), B = Int32Array.from(b, toId);
    const ops = [];
    let work = 0;

    const emit = (type, from, to, src) => { for (let k = from; k < to; k++) ops.push({ type, text: src[k] }); };

    // Środkowy „wąż” optymalnej ścieżki: [x0, y0] → [x1, y1] (odcinek wspólny po jednej zmianie).
    function middleSnake(aLo, aHi, bLo, bHi) {
      const N = aHi - aLo, M = bHi - bLo, delta = N - M, odd = (delta & 1) !== 0;
      const max = Math.ceil((N + M) / 2), off = max + 1;
      const vf = new Int32Array(2 * max + 3), vb = new Int32Array(2 * max + 3);
      for (let d = 0; d <= max; d++) {
        for (let k = -d; k <= d; k += 2) {
          let x = k === -d || (k !== d && vf[off + k - 1] < vf[off + k + 1]) ? vf[off + k + 1] : vf[off + k - 1] + 1;
          let y = x - k;
          const x0 = x, y0 = y;
          while (x < N && y < M && A[aLo + x] === B[bLo + y]) { x++; y++; }
          vf[off + k] = x;
          const kb = delta - k;
          if (odd && kb >= -(d - 1) && kb <= d - 1 && x + vb[off + kb] >= N) return [aLo + x0, bLo + y0, aLo + x, bLo + y];
        }
        for (let k = -d; k <= d; k += 2) {
          let x = k === -d || (k !== d && vb[off + k - 1] < vb[off + k + 1]) ? vb[off + k + 1] : vb[off + k - 1] + 1;
          let y = x - k;
          const x0 = x, y0 = y;
          while (x < N && y < M && A[aHi - 1 - x] === B[bHi - 1 - y]) { x++; y++; }
          vb[off + k] = x;
          const kf = delta - k;
          if (!odd && kf >= -d && kf <= d && x + vf[off + kf] >= N) return [aLo + N - x, bLo + M - y, aLo + N - x0, bLo + M - y0];
        }
        work += 2 * d + 2;
        if (work > DIFF_BUDGET) throw DIFF_TOO_BIG;
      }
      return [aLo, bLo, aLo, bLo];
    }

    function diff(aLo, aHi, bLo, bHi) {
      // Wspólny początek i koniec od razu jako „bez zmian”.
      let pre = 0;
      while (aLo + pre < aHi && bLo + pre < bHi && A[aLo + pre] === B[bLo + pre]) pre++;
      emit("equal", aLo, aLo + pre, a);
      aLo += pre; bLo += pre;
      let suf = 0;
      while (aHi - suf > aLo && bHi - suf > bLo && A[aHi - 1 - suf] === B[bHi - 1 - suf]) suf++;
      const tailFrom = aHi - suf, tailTo = aHi;
      aHi -= suf; bHi -= suf;

      if (aLo === aHi) emit("added", bLo, bHi, b);
      else if (bLo === bHi) emit("removed", aLo, aHi, a);
      else {
        const [x0, y0, x1, y1] = middleSnake(aLo, aHi, bLo, bHi);
        diff(aLo, x0, bLo, y0);
        emit("equal", x0, x1, a);
        diff(x1, aHi, y1, bHi);
      }
      emit("equal", tailFrom, tailTo, a);
    }

    try {
      diff(0, A.length, 0, B.length);
    } catch (e) {
      if (e === DIFF_TOO_BIG) return null;
      throw e;
    }

    // W każdym bloku zmian najpierw usunięte, potem dodane (jak wcześniej) — od tego zależy
    // parowanie linii i podświetlanie zmian wewnątrz linii.
    for (let i = 0; i < ops.length;) {
      if (ops[i].type === "equal") { i++; continue; }
      let j = i;
      while (j < ops.length && ops[j].type !== "equal") j++;
      const block = ops.slice(i, j);
      const sorted = block.filter(o => o.type === "removed").concat(block.filter(o => o.type === "added"));
      for (let k = 0; k < sorted.length; k++) ops[i + k] = sorted[k];
      i = j;
    }
    return ops;
  }

  const LINE_PAIR_SIMILARITY_THRESHOLD = 0.3;

  // Podświetlanie zmian wewnątrz linii liczy diff znak po znaku dla każdej pary — przy setkach długich
  // zmienionych linii trwałoby to dziesiątki sekund, więc po tym czasie pozostałe pary są tylko parowane.
  const INNER_DIFF_MS = 1500;

  function annotateLinePairs(ops) {
    const deadline = performance.now() + INNER_DIFF_MS;
    let i = 0;
    while (i < ops.length) {
      if (ops[i].type === "equal") { i++; continue; }

      const removedIdxs = [];
      const addedIdxs = [];
      let j = i;
      while (j < ops.length && ops[j].type !== "equal") {
        if (ops[j].type === "removed") removedIdxs.push(j);
        else addedIdxs.push(j);
        j++;
      }

      const pairCount = Math.min(removedIdxs.length, addedIdxs.length);
      for (let k = 0; k < pairCount; k++) {
        const rIdx = removedIdxs[k], aIdx = addedIdxs[k];
        ops[rIdx].pairIndex = aIdx;
        ops[aIdx].pairIndex = rIdx;

        const rText = ops[rIdx].text, aText = ops[aIdx].text;
        if ((!rText.length && !aText.length) || performance.now() > deadline) continue;

        const charOps = computeDiff(Array.from(rText), Array.from(aText));
        if (!charOps) continue;

        const equalChars = charOps.filter(o => o.type === "equal").length;
        const totalChars = rText.length + aText.length;
        const similarity = totalChars === 0 ? 1 : (2 * equalChars) / totalChars;

        if (similarity >= LINE_PAIR_SIMILARITY_THRESHOLD) {
          ops[rIdx].innerOps = charOps.filter(o => o.type !== "added");
          ops[aIdx].innerOps = charOps.filter(o => o.type !== "removed");
        }
      }

      i = j;
    }
  }

  function renderLineContent(op) {
    if (!op.innerOps) return escapeHtml(op.text);
    let html = "";
    for (const sub of op.innerOps) {
      const safe = escapeHtml(sub.text);
      if (sub.type === "equal") html += safe;
      else if (sub.type === "removed") html += `<span class="char-diff-removed">${safe}</span>`;
      else html += `<span class="char-diff-added">${safe}</span>`;
    }
    return html;
  }

  function mergeOps(ops) {
    const merged = [];
    for (const op of ops) {
      const last = merged[merged.length - 1];
      if (last && last.type === op.type) {
        last.text += op.text;
      } else {
        merged.push({ type: op.type, text: op.text, group: op.group });
      }
    }
    return merged;
  }

  /* ---------- grupy różnic (nawigacja, statystyki) ---------- */

  // Grupa = ciąg kolejnych usunięć/dodań między fragmentami bez zmian. Każda operacja dostaje
  // op.group, a grupa zapamiętuje, w której linii obu tekstów się zaczyna i co zmienia.
  function buildGroups(ops, lineMode) {
    const groups = [];
    let oldLine = 1, newLine = 1, current = null;

    for (const op of ops) {
      if (op.type === "equal") {
        current = null;
      } else {
        if (!current) {
          current = { oldLine, newLine, removed: "", added: "" };
          groups.push(current);
        }
        op.group = groups.length - 1;
        if (op.type === "removed") current.removed += (lineMode && current.removed ? "\n" : "") + op.text;
        else current.added += (lineMode && current.added ? "\n" : "") + op.text;
      }

      const breaks = lineMode ? 1 : (op.text.match(/\n/g) || []).length;
      if (op.type !== "added") oldLine += breaks;
      if (op.type !== "removed") newLine += breaks;
    }
    return groups;
  }

  function shorten(text) {
    const flat = text.replace(/\n/g, " ⏎ ").replace(/\s+/g, " ").trim();
    if (!flat) return text ? "(białe znaki)" : "";
    return flat.length > 40 ? flat.slice(0, 39) + "…" : flat;
  }

  function groupLabel(group, index) {
    const where = !group.removed ? `linia ${group.newLine} (T2)`
      : !group.added ? `linia ${group.oldLine} (T1)`
      : group.oldLine === group.newLine ? `linia ${group.oldLine}` : `linia ${group.oldLine} → ${group.newLine}`;
    const parts = [];
    if (group.removed) parts.push(`− ${shorten(group.removed)}`);
    if (group.added) parts.push(`+ ${shorten(group.added)}`);
    return `${index + 1}. ${where}: ${parts.join("  ")}`;
  }

  function diffAttr(op) {
    return op.group === undefined ? "" : ` data-diff="${op.group}"`;
  }

  function skipRow(count, unit) {
    return `<div class="skip">⋯ ${count} ${plural(count, ...unit)} bez zmian</div>`;
  }

  const LINE_UNIT = ["linia", "linie", "linii"];

  function lnCell(num) {
    return `<span class="ln">${num === null ? "" : num}</span>`;
  }

  /* ---------- tryby słowa / znaki ---------- */

  // Wynik dzielony na wiersze z numerami linii; usunięty lub dodany znak nowej linii pokazujemy jako ↵.
  function renderInline(ops) {
    const rows = [];
    let oldLine = 1, newLine = 1;
    let row = null;

    function startRow() {
      row = { oldNum: oldLine, newNum: newLine, html: "", changed: false, hasOld: false, hasNew: false };
    }
    function endRow() { rows.push(row); }

    startRow();
    for (const op of mergeOps(ops)) {
      const parts = op.text.split("\n");
      parts.forEach((part, idx) => {
        if (idx > 0) {
          if (op.type === "equal") {
            row.hasOld = row.hasNew = true;
          } else {
            row.html += `<span class="tok-${op.type}"${diffAttr(op)}>↵</span>`;
            row.changed = true;
            if (op.type === "removed") row.hasOld = true; else row.hasNew = true;
          }
          endRow();
          if (op.type !== "added") oldLine++;
          if (op.type !== "removed") newLine++;
          startRow();
        }
        if (!part) return;
        if (op.type === "equal") {
          row.html += escapeHtml(part);
          row.hasOld = row.hasNew = true;
        } else {
          row.html += `<span class="tok-${op.type}"${diffAttr(op)}>${escapeHtml(part)}</span>`;
          row.changed = true;
          if (op.type === "removed") row.hasOld = true; else row.hasNew = true;
        }
      });
    }
    endRow();

    let html = "";
    let skipped = 0;
    rows.forEach((r, i) => {
      if (!r.changed) {
        if (skipped === 0) {
          let n = 0;
          for (let k = i; k < rows.length && !rows[k].changed; k++) n++;
          html += skipRow(n, LINE_UNIT);
        }
        skipped++;
      } else {
        skipped = 0;
      }
      const plain = !r.hasOld && !r.hasNew;
      html += `<div class="dl${r.changed ? "" : " eq"}">` +
        lnCell(r.hasOld || plain ? r.oldNum : null) + lnCell(r.hasNew || plain ? r.newNum : null) +
        `<span class="tx">${r.html || "&#8203;"}</span></div>`;
    });
    return { html, digits: String(Math.max(oldLine, newLine)).length };
  }

  /* ---------- tryby liniowe ---------- */

  function renderLines(ops) {
    let html = "";
    let oldLine = 0, newLine = 0;
    ops.forEach((op, i) => {
      if (op.type === "equal" && (i === 0 || ops[i - 1].type !== "equal")) {
        let n = 0;
        for (let k = i; k < ops.length && ops[k].type === "equal"; k++) n++;
        html += skipRow(n, LINE_UNIT);
      }
      const content = renderLineContent(op) || "&#8203;";
      if (op.type === "equal") {
        oldLine++; newLine++;
        html += `<div class="dl eq">${lnCell(oldLine)}${lnCell(newLine)}<span class="mk"> </span><span class="tx">${content}</span></div>`;
      } else if (op.type === "added") {
        newLine++;
        html += `<div class="dl added"${diffAttr(op)}>${lnCell(null)}${lnCell(newLine)}<span class="mk">+</span><span class="tx">${content}</span></div>`;
      } else {
        oldLine++;
        html += `<div class="dl removed"${diffAttr(op)}>${lnCell(oldLine)}${lnCell(null)}<span class="mk">−</span><span class="tx">${content}</span></div>`;
      }
    });
    return { html, digits: String(Math.max(oldLine, newLine)).length };
  }

  function sideRowHtml(num, text, type, side, op) {
    const cls = type === "gap" ? `side-row gap side-${side}` : `side-row ${type} side-${side}`;
    const attr = op ? diffAttr(op) : "";
    return `<div class="${cls}"${attr}><span class="side-linenum">${num === null ? "" : num}</span><span class="side-text">${text || "&#8203;"}</span></div>`;
  }

  function buildSideBySideRows(ops) {
    const rows = [];
    const consumed = new Array(ops.length).fill(false);
    for (let idx = 0; idx < ops.length; idx++) {
      if (consumed[idx]) continue;
      const op = ops[idx], pIdx = op.pairIndex;
      consumed[idx] = true;
      if (op.type === "equal") {
        rows.push({ kind: "equal", op });
      } else if (pIdx !== undefined && !consumed[pIdx]) {
        consumed[pIdx] = true;
        const [removedOp, addedOp] = op.type === "removed" ? [op, ops[pIdx]] : [ops[pIdx], op];
        rows.push({ kind: "paired", removedOp, addedOp });
      } else {
        rows.push({ kind: op.type === "removed" ? "removed-only" : "added-only", op });
      }
    }
    return rows;
  }

  function renderSideBySide(ops) {
    const rows = buildSideBySideRows(ops);
    let leftNum = 0, rightNum = 0;
    let html = "";
    rows.forEach((row, i) => {
      if (row.kind === "equal") {
        if (i === 0 || rows[i - 1].kind !== "equal") {
          let n = 0;
          for (let k = i; k < rows.length && rows[k].kind === "equal"; k++) n++;
          html += skipRow(n, LINE_UNIT);
        }
        leftNum++; rightNum++;
        const content = renderLineContent(row.op);
        html += sideRowHtml(leftNum, content, "equal eq", "left");
        html += sideRowHtml(rightNum, content, "equal eq", "right");
      } else if (row.kind === "paired") {
        leftNum++; rightNum++;
        html += sideRowHtml(leftNum, renderLineContent(row.removedOp), "removed", "left", row.removedOp);
        html += sideRowHtml(rightNum, renderLineContent(row.addedOp), "added", "right", row.addedOp);
      } else if (row.kind === "removed-only") {
        leftNum++;
        html += sideRowHtml(leftNum, renderLineContent(row.op), "removed", "left", row.op);
        html += sideRowHtml(null, "", "gap", "right", row.op);
      } else {
        rightNum++;
        html += sideRowHtml(null, "", "gap", "left", row.op);
        html += sideRowHtml(rightNum, renderLineContent(row.op), "added", "right", row.op);
      }
    });
    return { html: `<div class="side-by-side">${html}</div>`, digits: 3 };
  }

  /* ---------- nawigacja po różnicach ---------- */

  const navEl = document.getElementById("diffNav");
  const navListEl = document.getElementById("diffList");
  const navPrevBtn = document.getElementById("diffPrev");
  const navNextBtn = document.getElementById("diffNext");
  const navPosEl = document.getElementById("diffPos");
  let navCount = 0;
  let navIndex = -1;

  function setupNav(groups) {
    navCount = groups.length;
    navIndex = -1;
    navListEl.replaceChildren(
      new Option(navCount ? `Różnice (${navCount}) — wybierz…` : "Brak różnic", ""),
      ...groups.map((g, i) => new Option(groupLabel(g, i), String(i)))
    );
    navEl.hidden = navCount === 0;
    updateNav();
  }

  function updateNav() {
    navListEl.value = navIndex < 0 ? "" : String(navIndex);
    navPrevBtn.disabled = navIndex <= 0;
    navNextBtn.disabled = navIndex >= navCount - 1;
    navClearBtn.disabled = !diffOutputEl.querySelector(".nav-current");
    navPosEl.textContent = `${navIndex < 0 ? "–" : navIndex + 1} / ${navCount}`;
  }

  function clearHighlight() {
    diffOutputEl.querySelectorAll(".nav-current").forEach(n => n.classList.remove("nav-current"));
  }

  function goToDiff(index) {
    if (index < 0 || index >= navCount) return;
    navIndex = index;
    clearHighlight();
    const targets = diffOutputEl.querySelectorAll(`[data-diff="${index}"]`);
    targets.forEach(n => n.classList.add("nav-current"));
    if (targets[0]) targets[0].scrollIntoView({ block: "center" });   // przeskok, jak w formaterze
    updateNav();
  }

  // ✕ zdejmuje tylko podświetlenie; pozycja zostaje, więc ▲ ▼ idą dalej od tej różnicy.
  const navClearBtn = document.getElementById("diffClear");
  navClearBtn.addEventListener("click", () => {
    clearHighlight();
    updateNav();
  });

  // Wynik przewija się razem ze stroną: początek = góra sekcji wyników, koniec = dół pola z różnicami.
  document.getElementById("diffTop").addEventListener("click", () => {
    window.scrollTo({ top: resultsSection.getBoundingClientRect().top + window.scrollY - 16 });
  });
  document.getElementById("diffBottom").addEventListener("click", () => {
    const end = diffOutputEl.getBoundingClientRect().bottom + window.scrollY;
    window.scrollTo({ top: Math.max(0, end - window.innerHeight + 96) });   // 96 px zapasu na pasek nawigacji
  });

  navPrevBtn.addEventListener("click", () => goToDiff(navIndex - 1));
  navNextBtn.addEventListener("click", () => goToDiff(navIndex + 1));
  navListEl.addEventListener("change", () => {
    if (navListEl.value !== "") goToDiff(Number(navListEl.value));
  });

  // Podobieństwo w pełnych procentach. Zaokrąglenie nie może przekłamać skrajności:
  // teksty z różnicami nie dostają 100%, a teksty z czymś wspólnym nie dostają 0%.
  function similarityPercent(similarity, diffCount, equalCount) {
    const percent = Math.round(similarity);
    if (percent === 100 && diffCount > 0) return 99;
    if (percent === 0 && equalCount > 0) return 1;
    return percent;
  }

  function showError(msg) {
    errorEl.textContent = msg;
    errorEl.hidden = false;
    resultsSection.hidden = true;
  }

  function compare() {
    errorEl.hidden = true;

    const mode = modeEl.value;
    const raw1 = preprocess(text1El.value);
    const raw2 = preprocess(text2El.value);

    const tokens1 = tokenize(raw1, mode);
    const tokens2 = tokenize(raw2, mode);

    if (tokens1.length === 0 && tokens2.length === 0) {
      showError("Wklej tekst w co najmniej jedno z pól.");
      return;
    }

    const ops = computeDiff(tokens1, tokens2);
    if (ops === null) {
      showError(mode === "char" ? "Teksty różnią się zbyt mocno, żeby porównać je znak po znaku. Spróbuj trybu „słowa” lub „linie”."
        : mode === "word" ? "Teksty różnią się zbyt mocno, żeby porównać je słowo po słowie. Spróbuj trybu „linie”."
        : "Teksty różnią się zbyt mocno, żeby je porównać.");
      return;
    }

    if (mode === "line" || mode === "line-side") {
      annotateLinePairs(ops);
    }

    const lineMode = mode === "line" || mode === "line-side";
    const groups = buildGroups(ops, lineMode);

    const equalCount = ops.filter(o => o.type === "equal").length;
    const removedCount = ops.filter(o => o.type === "removed").length;
    const addedCount = ops.filter(o => o.type === "added").length;
    const total = tokens1.length + tokens2.length;
    const similarity = total === 0 ? 100 : (2 * equalCount / total) * 100;
    const unit = lineMode ? LINE_UNIT : mode === "char" ? ["znak", "znaki", "znaków"] : ["słowo", "słowa", "słów"];

    statsEl.innerHTML = `
      <span class="stat"><span class="value">${similarityPercent(similarity, groups.length, equalCount)}%</span><span class="label">podobieństwa</span></span>
      <span class="stat"><span class="value">${groups.length}</span><span class="label">${plural(groups.length, "różnica", "różnice", "różnic")}</span></span>
      <span class="stat removed"><span class="value">−${removedCount}</span><span class="label">${plural(removedCount, ...unit)}</span></span>
      <span class="stat added"><span class="value">+${addedCount}</span><span class="label">${plural(addedCount, ...unit)}</span></span>
    `;

    const result = mode === "line-side" ? renderSideBySide(ops)
      : mode === "line" ? renderLines(ops)
      : renderInline(ops);
    diffOutputEl.innerHTML = (groups.length ? "" : `<div class="skip">Brak różnic — teksty są takie same.</div>`) + result.html;
    diffOutputEl.style.setProperty("--ln-digits", result.digits);

    resultsSection.hidden = false;
    setupNav(groups);
  }

  function applyOnlyDiffs() {
    diffOutputEl.classList.toggle("only-diffs", onlyDiffsEl.checked);
  }

  onlyDiffsEl.addEventListener("change", () => {
    applyOnlyDiffs();
    saveSettings();
  });

  document.getElementById("compareBtn").addEventListener("click", compare);

  /* ---------- XML: formatowanie i normalizacja obu pól (wspólny kod w js/xml.js) ---------- */

  const XML_INDENT = "  ";

  function refreshType() {
    document.querySelectorAll("#panel-porownywacz [data-cmp]").forEach(el => {
      el.hidden = el.dataset.cmp !== typeEl.value;
    });
    if (!isXml()) xmlSummaryEl.hidden = true;
  }

  function hasAnyText() {
    if (text1El.value.trim() || text2El.value.trim()) return true;
    showError("Wklej XML w co najmniej jedno z pól.");
    return false;
  }

  function xmlError(err, index) {
    showError(`Tekst ${index + 1}: ${err.message}`);
  }

  function xmlFormatBoth() {
    xmlSummaryEl.hidden = true;
    if (!hasAnyText()) return;
    const fields = [text1El, text2El];
    const out = [];
    for (let i = 0; i < fields.length; i++) {
      try {
        out.push(fields[i].value.trim() ? xmlFormat(fields[i].value, { indent: XML_INDENT }) : fields[i].value);
      } catch (err) {
        xmlError(err, i);
        return;
      }
    }
    fields.forEach((el, i) => { el.value = out[i]; });
    refreshMeta();
    compare();
  }

  function xmlNormalizeBoth() {
    xmlSummaryEl.hidden = true;
    if (!hasAnyText()) return;
    let result;
    try {
      result = xmlNormalize([text1El.value, text2El.value], {
        indent: XML_INDENT, dropComments: xmlDropCommentsEl.checked, dropPIs: xmlDropPIsEl.checked
      });
    } catch (err) {
      xmlError(err, err.index || 0);
      return;
    }
    text1El.value = result.results[0];
    text2El.value = result.results[1];
    xmlSummaryEl.textContent = result.summary;
    xmlSummaryEl.hidden = false;
    refreshMeta();
    compare();
  }

  document.getElementById("xmlFormatBtn").addEventListener("click", xmlFormatBoth);
  document.getElementById("xmlNormalizeBtn").addEventListener("click", xmlNormalizeBoth);
  typeEl.addEventListener("change", () => {
    refreshType();
    saveSettings();
    if (text1El.value.trim() || text2El.value.trim()) compare();
  });
  [xmlDropCommentsEl, xmlDropPIsEl].forEach(el => el.addEventListener("change", saveSettings));
  [modeEl, ignoreCaseEl, ignoreWhitespaceEl, trimLinesEl].forEach(el => el.addEventListener("change", () => {
    compare();
    saveSettings();
  }));

  // Menu „Edytuj tekst” to popover (popovertarget w HTML): otwieranie, Esc i kliknięcie obok obsługuje przeglądarka.
  document.querySelectorAll(".dropdown-menu").forEach(menu => {
    menu.querySelectorAll("button[data-action]").forEach(btn => {
      btn.addEventListener("click", () => {
        const targetEl = document.getElementById(menu.dataset.menuFor);
        targetEl.value = applyTextAction(btn.dataset.action, targetEl.value);
        menu.hidePopover();
        refreshMeta();
        compare();
      });
    });
  });

  document.getElementById("swapBtn").addEventListener("click", () => {
    const tmp = text1El.value;
    text1El.value = text2El.value;
    text2El.value = tmp;
    refreshMeta();
    compare();
  });

  document.getElementById("clearBtn").addEventListener("click", () => {
    text1El.value = "";
    text2El.value = "";
    refreshMeta();
    resultsSection.hidden = true;
    errorEl.hidden = true;
    xmlSummaryEl.hidden = true;
  });

  text1El.addEventListener("input", refreshMeta);
  text2El.addEventListener("input", refreshMeta);

  document.querySelectorAll("#panel-porownywacz .copy-text").forEach(button => {
    button.addEventListener("click", async () => {
      const ok = await copyText(document.getElementById(button.dataset.copy).value);
      flashButton(button, ok ? "Skopiowano" : "Błąd kopiowania");
    });
  });

  // Tab w Tekście 1 → Tekst 2, Shift+Tab w Tekście 2 → Tekst 1 (z pominięciem menu „Edytuj tekst”
  // i „Kopiuj”). W pozostałych kierunkach Tab działa natywnie, więc menu są nadal osiągalne
  // z klawiatury; do porównania służy Ctrl+Enter.
  text1El.addEventListener("keydown", (e) => {
    if (e.key !== "Tab" || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey) return;
    e.preventDefault();
    text2El.focus();
  });
  text2El.addEventListener("keydown", (e) => {
    if (e.key !== "Tab" || !e.shiftKey || e.ctrlKey || e.altKey || e.metaKey) return;
    e.preventDefault();
    text1El.focus();
  });

  // Ctrl+Enter w Tekście 1 lub 2 porównuje bez sięgania po przycisk.
  [text1El, text2El].forEach(el => el.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || !(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    compare();
  }));

  // „Przewijaj razem” (pole w opcjach u góry; kod obsługuje listę pól .sync-scroll-toggle, wszystkie z tym samym stanem).
  // Przewinięcie jednego tekstu ustawia drugi na tej samej pozycji (te same numery linii).
  // Drugie pole też zgłasza przewinięcie — to echo pomijamy, żeby pola się nie przeciągały,
  // gdy krótszy tekst nie może dojechać tak daleko jak dłuższy.
  let scrollEcho = null;

  function syncScroll(source) {
    if (scrollEcho === source) { scrollEcho = null; return; }
    if (!syncToggles[0].checked) return;
    const other = source === text1El ? text2El : text1El;
    const top = other.scrollTop, left = other.scrollLeft;
    other.scrollTop = source.scrollTop;
    other.scrollLeft = source.scrollLeft;
    if (other.scrollTop !== top || other.scrollLeft !== left) scrollEcho = other;
  }

  [text1El, text2El].forEach(el => el.addEventListener("scroll", () => syncScroll(el)));

  syncToggles.forEach(toggle => toggle.addEventListener("change", () => {
    syncToggles.forEach(el => { el.checked = toggle.checked; });
    scrollEcho = null;
    if (toggle.checked) syncScroll(text1El);
    saveSettings();
  }));

  // Rozciągnięcie jednego pola (uchwyt w rogu) rozciąga drugie do tej samej wysokości.
  // Przeglądarka zapisuje nową wysokość w style.height pola, które ciągniemy.
  const resizeSync = new ResizeObserver(entries => {
    for (const entry of entries) {
      const source = entry.target;
      const other = source === text1El ? text2El : text1El;
      if (source.style.height && other.style.height !== source.style.height) {
        other.style.height = source.style.height;
      }
    }
  });
  resizeSync.observe(text1El);
  resizeSync.observe(text2El);

  loadSettings();
  refreshType();
  applyOnlyDiffs();
  refreshMeta();
})();

