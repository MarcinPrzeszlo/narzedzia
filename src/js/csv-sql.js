/* =====================================================================
   CSV → SQL
   ===================================================================== */
(function () {
  const STORAGE_KEY = "csv-sql:settings";
  const TEXT_TYPES = ["VARCHAR", "NVARCHAR"];
  const TYPES = ["VARCHAR", "NVARCHAR", "INT", "BIGINT", "DECIMAL", "DATE", "DATETIME2", "BIT"];
  const SEPARATOR_CANDIDATES = [",", ";", "\t", "|"];
  const MAX_WARNINGS = 20;
  const SAMPLE_COUNT = 3;
  const BIT_VALUES = {
    "1": "1", "0": "0", "true": "1", "false": "0", "tak": "1", "nie": "0",
    "t": "1", "n": "0", "y": "1", "yes": "1", "no": "0"
  };

  const $ = id => document.getElementById(id);
  const inputEl = $("csvInput");
  const metaEl = $("csvMeta");
  const sepEl = $("csvSep");
  const sepCustomEl = $("csvSepCustom");
  const quoteEl = $("csvQuote");
  const dequoteEl = $("csvDequote");
  const headerEl = $("csvHeader");
  const trimEl = $("csvTrim");
  const skipEmptyEl = $("csvSkipEmpty");
  const encodingEl = $("csvEncoding");
  const fileEl = $("csvFile");
  const columnsEl = $("csvColumns");
  const tableKindEl = $("csvTableKind");
  const tableNameEl = $("csvTableName");
  const batchEl = $("csvBatch");
  const createEl = $("csvCreate");
  const dropEl = $("csvDrop");
  const nullEl = $("csvNull");
  const errorEl = $("csvError");
  const warningsEl = $("csvWarnings");
  const statsEl = $("csvStats");
  const outputEl = $("csvOutput");
  const copyNoteEl = $("csvCopyNote");
  const identityEl = $("csvIdentity");
  const identityNameEl = $("csvIdentityName");
  const identityTypeEl = $("csvIdentityType");
  const identitySeedEl = $("csvIdentitySeed");
  const identityStepEl = $("csvIdentityStep");
  const identityFields = [identityNameEl, identityTypeEl, identitySeedEl, identityStepEl];
  const modeEl = $("csvMode");
  const mergeUpdateEl = $("csvMergeUpdate");
  const mergeOnlyChangedEl = $("csvMergeOnlyChanged");
  const mergeDeleteEl = $("csvMergeDelete");
  const mergeOutputEl = $("csvMergeOutput");
  const mergeTargetEl = $("csvMergeTarget");
  const mergeDropEl = $("csvMergeDropSrc");
  const MERGE_SOURCE = "#src";

  // Duże teksty spowalniają pola tekstowe, więc powyżej limitów pokazujemy tylko początek.
  const INPUT_PREVIEW_LIMIT = 1_000_000;
  const INPUT_PREVIEW_CHARS = 20_000;
  const OUTPUT_PREVIEW_LIMIT = 300_000;
  const COPY_LIMIT = 5_000_000;
  const FILE_WARN_BYTES = 20 * 1024 * 1024;
  const FILE_MAX_BYTES = 100 * 1024 * 1024;
  const LARGE_ROW_COUNT = 50_000;

  let sourceText = null;
  let fullOutput = "";

  let rows = [];
  let columns = [];
  let loadedFile = null;
  let loadedEncoding = "";   // kodowanie, w jakim odczytano plik (rozpoznane albo wybrane)

  /* ---------- ustawienia ---------- */

  const SETTING_FIELDS = {
    // „fileEncoding” (nie „encoding”): dawny zapis ręcznego UTF-8 nie wyłącza automatycznego rozpoznawania.
    sep: sepEl, sepCustom: sepCustomEl, quote: quoteEl, fileEncoding: encodingEl,
    tableKind: tableKindEl, tableName: tableNameEl, batch: batchEl,
    identityName: identityNameEl, identityType: identityTypeEl,
    identitySeed: identitySeedEl, identityStep: identityStepEl, mode: modeEl, mergeTarget: mergeTargetEl
  };
  const SETTING_CHECKS = {
    dequote: dequoteEl, header: headerEl, trim: trimEl, skipEmpty: skipEmptyEl,
    create: createEl, drop: dropEl, nullAsNull: nullEl, identity: identityEl,
    mergeUpdate: mergeUpdateEl, mergeOnlyChanged: mergeOnlyChangedEl,
    mergeDelete: mergeDeleteEl, mergeOutput: mergeOutputEl, mergeDropSrc: mergeDropEl
  };

  function saveSettings() {
    const s = {};
    for (const [key, el] of Object.entries(SETTING_FIELDS)) s[key] = el.value;
    for (const [key, el] of Object.entries(SETTING_CHECKS)) s[key] = el.checked;
    s.bulk = bulk;   // „Ustaw dla wszystkich kolumn” (np. nvarchar zamiast domyślnego varchar)
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(s)); } catch (e) {}
  }

  function loadSettings() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const s = JSON.parse(raw);
      for (const [key, el] of Object.entries(SETTING_FIELDS)) if (typeof s[key] === "string") el.value = s[key];
      for (const [key, el] of Object.entries(SETTING_CHECKS)) if (typeof s[key] === "boolean") el.checked = s[key];
      if (s.bulk && (s.bulk.type === "" || TYPES.includes(s.bulk.type))) {
        for (const key of Object.keys(bulk)) if (typeof s.bulk[key] === "string") bulk[key] = s.bulk[key];
      }
    } catch (e) {}
  }

  /* ---------- parsowanie ---------- */

  function countOutsideQuotes(line, sep, quote) {
    let count = 0, inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      if (line[i] === quote) inQuotes = !inQuotes;
      else if (!inQuotes && line.startsWith(sep, i)) count++;
    }
    return count;
  }

  function detectSeparator(text) {
    const firstLine = text.split(/\r?\n/).find(l => l.trim()) || "";
    let best = ",", bestCount = 0;
    for (const sep of SEPARATOR_CANDIDATES) {
      const count = countOutsideQuotes(firstLine, sep, quoteEl.value);
      if (count > bestCount) { best = sep; bestCount = count; }
    }
    return best;
  }

  function currentSeparator(text) {
    if (sepEl.value === "auto") return detectSeparator(text);
    if (sepEl.value === "tab") return "\t";
    if (sepEl.value === "custom") return sepCustomEl.value.replace(/\\t/g, "\t") || ",";
    return sepEl.value;
  }

  function parseCsv(text, sep, quote, dequote) {
    const out = [];

    if (!dequote) {
      for (const line of text.split(/\r\n|\n|\r/)) out.push(line.split(sep));
    } else {
      let row = [], field = "", inQuotes = false, i = 0;
      while (i < text.length) {
        const ch = text[i];
        if (inQuotes) {
          if (ch === quote) {
            if (text[i + 1] === quote) { field += quote; i += 2; continue; }
            inQuotes = false; i++; continue;
          }
          field += ch; i++; continue;
        }
        if (ch === quote && field.trim() === "") { field = ""; inQuotes = true; i++; continue; }
        if (text.startsWith(sep, i)) { row.push(field); field = ""; i += sep.length; continue; }
        if (ch === "\r" && text[i + 1] === "\n") { i++; continue; }
        if (ch === "\n" || ch === "\r") { row.push(field); out.push(row); row = []; field = ""; i++; continue; }
        field += ch; i++;
      }
      if (field !== "" || row.length) { row.push(field); out.push(row); }
    }

    // Końcowy znak nowej linii daje pusty ostatni wiersz.
    const last = out[out.length - 1];
    if (last && last.length === 1 && last[0] === "") out.pop();
    return out;
  }

  /* ---------- rozpoznawanie wartości ---------- */

  function isBlank(raw) {
    const t = raw.trim();
    return t === "" || t.toUpperCase() === "NULL";
  }

  function normalizeNumber(raw) {
    let s = raw.trim().replace(/[\s ]/g, "");
    if (/^[+-]?\d+,\d+$/.test(s)) s = s.replace(",", ".");
    return /^[+-]?\d+(\.\d+)?$/.test(s) ? s : null;
  }

  function hasLeadingZero(raw) {
    return /^[+-]?0\d/.test(raw.trim());
  }

  function validDate(y, m, d) {
    const date = new Date(Date.UTC(y, m - 1, d));
    return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
  }

  function parseDate(raw) {
    const s = raw.trim();
    let y, mo, d, time = null;
    let m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2})(\.\d{1,7})?)?)?$/.exec(s);
    if (m) {
      [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
      if (m[4] !== undefined) time = [m[4], m[5], m[6], m[7]];
    } else {
      m = /^(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2})(\.\d{1,7})?)?)?$/.exec(s);
      if (!m) return null;
      [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
      if (m[4] !== undefined) time = [m[4], m[5], m[6], m[7]];
    }
    if (!validDate(y, mo, d)) return null;

    const pad = n => String(n).padStart(2, "0");
    const date = `${y}-${pad(mo)}-${pad(d)}`;
    if (!time) return { date, time: null };
    if (Number(time[0]) > 23 || Number(time[1]) > 59 || Number(time[2] || 0) > 59) return null;
    return { date, time: `${pad(time[0])}:${time[1]}:${time[2] || "00"}${time[3] || ""}` };
  }

  function detectType(index) {
    let allInt = true, allDec = true, allDate = true, anyTime = false, any = false;
    let maxLen = 0, intDigits = 1, scale = 0, bigint = false;

    for (const row of rows) {
      const raw = row[index];
      if (raw === undefined || isBlank(raw)) continue;
      any = true;
      maxLen = Math.max(maxLen, raw.length);

      const num = hasLeadingZero(raw) ? null : normalizeNumber(raw);
      if (num === null) {
        allInt = allDec = false;
      } else {
        const [ip, fp = ""] = num.replace(/^[+-]/, "").split(".");
        intDigits = Math.max(intDigits, ip.length);
        scale = Math.max(scale, fp.length);
        if (fp.length) allInt = false;
        else if (Math.abs(Number(num)) > 2147483647) bigint = true;
      }

      if (allDate) {
        const d = parseDate(raw);
        if (!d) allDate = false;
        else if (d.time) anyTime = true;
      }
    }

    const base = { length: "50", precision: "18", scale: "2" };
    if (!any) return { ...base, type: "VARCHAR" };
    if (allInt && intDigits <= 18) return { ...base, type: bigint ? "BIGINT" : "INT" };
    if ((allInt || allDec) && intDigits + scale <= 38) {
      return { ...base, type: "DECIMAL", precision: String(Math.max(1, intDigits + scale)), scale: String(scale) };
    }
    if (allDate) return { ...base, type: anyTime ? "DATETIME2" : "DATE" };
    return { ...base, type: "VARCHAR", length: textLengthFor("VARCHAR", maxLen) };
  }

  function textLengthFor(type, maxLen) {
    return maxLen > (type === "VARCHAR" ? 8000 : 4000) ? "MAX" : String(Math.max(1, maxLen));
  }

  /* Wiersz „Ustaw dla wszystkich kolumn”: pusty typ = wykrywanie z danych,
     puste długość / precyzja / skala = wartości wynikające z danych danej kolumny. */
  const bulk = { type: "", length: "", precision: "", scale: "" };

  function bulkType(index) {
    const detected = detectType(index);
    const result = { length: detected.length, precision: detected.precision, scale: detected.scale, type: bulk.type };
    if (TEXT_TYPES.includes(bulk.type)) {
      const maxLen = rows.reduce((max, r) => r[index] === undefined ? max : Math.max(max, r[index].length), 0);
      result.length = bulk.length.trim() || textLengthFor(bulk.type, maxLen);
    }
    if (bulk.type === "DECIMAL") {
      const fromData = detected.type === "DECIMAL";
      result.precision = bulk.precision || (fromData ? detected.precision : "18");
      result.scale = bulk.scale || (fromData ? detected.scale : "2");
    }
    return result;
  }

  function autoType(index) {
    return bulk.type ? bulkType(index) : detectType(index);
  }

  function applyBulk() {
    saveSettings();
    columns.forEach((col, i) => {
      Object.assign(col, autoType(i));
      col.manualType = false;
    });
    renderColumns();
    scheduleGenerate();
  }

  /* ---------- przetwarzanie wejścia ---------- */

  function parseInput() {
    errorEl.textContent = "";
    let text = (sourceText !== null ? sourceText : inputEl.value).replace(/^﻿/, "");

    if (!text.trim()) {
      rows = [];
      columns = [];
      metaEl.textContent = "";
      renderColumns();
      generate();
      return;
    }

    const sep = currentSeparator(text);
    let parsed = parseCsv(text, sep, quoteEl.value, dequoteEl.checked);

    if (trimEl.checked) parsed = parsed.map(r => r.map(v => v.trim()));
    if (skipEmptyEl.checked) parsed = parsed.filter(r => r.some(v => v.trim() !== ""));

    const headerRow = headerEl.checked && parsed.length ? parsed.shift() : null;
    rows = parsed;

    const colCount = rows.reduce((max, r) => Math.max(max, r.length), headerRow ? headerRow.length : 0);

    const next = [];
    for (let i = 0; i < colCount; i++) {
      const col = columns[i] || { include: true, manualName: false, manualType: false };
      if (!col.manualName) {
        const name = headerRow && headerRow[i] ? headerRow[i].trim() : "";
        col.name = name || `Kolumna${i + 1}`;
      }
      if (!col.manualType) Object.assign(col, autoType(i));
      next.push(col);
    }
    columns = next;

    const sepLabel = sep === "\t" ? "tabulator" : sep;
    metaEl.textContent = `${rows.length} wierszy, ${colCount} kolumn, separator: ${sepLabel}` +
      (loadedFile ? `, plik: ${loadedFile.name} (${formatFileSize(loadedFile.size)}${loadedEncoding ? ", " + loadedEncoding : ""})` : "") +
      (loadedFile && loadedFile.size > FILE_WARN_BYTES ? ", duży plik, generowanie może chwilę potrwać" : "");

    renderColumns();
    generate();
  }

  let parseTimer = null;

  function scheduleParse() {
    clearTimeout(parseTimer);
    parseTimer = setTimeout(parseInput, 300);
  }

  /* ---------- tabela kolumn ---------- */

  function el(tag, props, children) {
    const node = document.createElement(tag);
    Object.assign(node, props || {});
    (children || []).forEach(c => node.appendChild(c));
    return node;
  }

  const MANUAL = "__manual";

  // Po ręcznej zmianie typu, długości albo skali kolumny lista „dla wszystkich” pokazuje
  // „zmienione ręcznie” (bez przebudowy tabeli, żeby nie przerywać pisania).
  function markManual() {
    const bulkSelect = columnsEl.querySelector(".bulk-row select");
    if (bulkSelect) bulkSelect.value = MANUAL;
  }

  // Wiersz z typem, długością i skalą dla wszystkich kolumn naraz.
  function bulkRow(leadCells) {
    const isText = TEXT_TYPES.includes(bulk.type);
    const isDecimal = bulk.type === "DECIMAL";

    // „zmienione ręcznie” jest wybrane, gdy któraś kolumna ma typ ustawiony ręcznie — dzięki temu
    // wybór „Auto” (albo tego samego typu co wcześniej) zawsze zmienia wartość listy i działa.
    const type = el("select", { className: "col-type" }, [
      el("option", { value: "", textContent: "Auto (z danych)", title: "Typ wykrywany z danych" }),
      ...TYPES.map(t => el("option", { value: t, textContent: t.toLowerCase() })),
      el("option", { value: MANUAL, textContent: "zmienione ręcznie", hidden: true })
    ]);
    type.value = columns.some(c => c.manualType) ? MANUAL : bulk.type;
    type.setAttribute("aria-label", "Typ dla wszystkich kolumn");
    type.addEventListener("change", () => {
      bulk.type = type.value;
      applyBulk();
    });

    const length = el("input", {
      type: isDecimal ? "number" : "text",
      className: "col-len",
      value: isText ? bulk.length : isDecimal ? bulk.precision : "",
      disabled: !isText && !isDecimal,
      placeholder: isText || isDecimal ? "z danych" : ""
    });
    length.setAttribute("aria-label", (isDecimal ? "Precyzja" : "Długość") + " dla wszystkich kolumn");
    if (isDecimal) { length.min = 1; length.max = 38; }

    const scale = el("input", { type: "number", className: "col-len", value: isDecimal ? bulk.scale : "", disabled: !isDecimal, min: 0, max: 38, placeholder: isDecimal ? "z danych" : "" });
    scale.setAttribute("aria-label", "Skala dla wszystkich kolumn");

    // Zastosowanie po zmianie (Enter / wyjście z pola), żeby przebudowa tabeli nie przerywała pisania.
    // setTimeout: fokus zdąży przejść do następnego pola i zostanie przywrócony po przebudowie.
    length.addEventListener("change", () => {
      if (isDecimal) bulk.precision = length.value.trim();
      else bulk.length = length.value.trim();
      setTimeout(applyBulk);
    });
    scale.addEventListener("change", () => {
      bulk.scale = scale.value.trim();
      setTimeout(applyBulk);
    });

    return el("tr", { className: "bulk-row" }, [
      el("td", { colSpan: leadCells, className: "bulk-label", textContent: "Ustaw dla wszystkich kolumn" }),
      el("td", {}, [type]),
      el("td", {}, [length]),
      el("td", {}, [scale]),
      el("td"),
      el("td", { className: "bulk-hint", textContent: bulk.type ? "Zmiana nadpisuje typy ustawione ręcznie." : "Auto — typ wykrywany osobno dla każdej kolumny." })
    ]);
  }

  function renderColumns() {
    // Przebudowa tabeli nie gubi fokusu: odtwarzamy go po etykiecie pola.
    const active = columnsEl.contains(document.activeElement) ? document.activeElement.getAttribute("aria-label") : null;
    columnsEl.replaceChildren();

    if (!columns.length) {
      columnsEl.appendChild(el("p", { className: "hint", textContent: "Wklej dane, żeby zobaczyć kolumny." }));
      return;
    }

    const isMerge = modeEl.value === "merge";
    const headers = ["Uwzględnij", ...(isMerge ? ["Klucz"] : []), "#", "Nazwa kolumny", "Typ", "Długość / precyzja", "Skala", "IN", "Przykładowe wartości"];
    const centered = ["Uwzględnij", "Klucz", "#", "IN"];
    const narrow = ["Uwzględnij", "Klucz", "#", "Typ", "Długość / precyzja", "Skala", "IN"];
    const headRow = el("tr", {}, headers.map(t => el("th", {
      textContent: t,
      className: [centered.includes(t) ? "center" : "", narrow.includes(t) ? "narrow" : "", t === "Nazwa kolumny" ? "col-name-head" : ""].join(" ").trim()
    })));
    const tbody = el("tbody");
    tbody.appendChild(bulkRow(isMerge ? 4 : 3));

    columns.forEach((col, i) => {
      const tr = el("tr", { className: col.include ? "" : "excluded" });

      const include = el("input", { type: "checkbox", checked: col.include });
      include.setAttribute("aria-label", "Uwzględnij kolumnę " + (i + 1));
      include.addEventListener("change", () => {
        col.include = include.checked;
        tr.className = col.include ? "" : "excluded";
        scheduleGenerate();
      });

      const key = el("input", { type: "checkbox", checked: !!col.key });
      key.setAttribute("aria-label", "Kolumna " + (i + 1) + " jest kluczem MERGE");
      key.addEventListener("change", () => {
        col.key = key.checked;
        scheduleGenerate();
      });

      const name = el("input", { type: "text", className: "col-name", value: col.name });
      name.setAttribute("aria-label", "Nazwa kolumny " + (i + 1));
      name.addEventListener("input", () => {
        col.name = name.value;
        col.manualName = true;
        scheduleGenerate();
      });

      const type = el("select", { className: "col-type" }, TYPES.map(t => el("option", { value: t, textContent: t.toLowerCase() })));
      type.value = col.type;
      type.setAttribute("aria-label", "Typ kolumny " + (i + 1));
      type.addEventListener("change", () => {
        col.type = type.value;
        col.manualType = true;
        renderColumns();
        scheduleGenerate();
      });

      const isText = TEXT_TYPES.includes(col.type);
      const isDecimal = col.type === "DECIMAL";

      const length = el("input", {
        type: isDecimal ? "number" : "text",
        className: "col-len",
        value: isText ? col.length : isDecimal ? col.precision : "",
        disabled: !isText && !isDecimal,
        placeholder: isText ? "MAX" : ""
      });
      length.setAttribute("aria-label", (isDecimal ? "Precyzja" : "Długość") + " kolumny " + (i + 1));
      if (isDecimal) { length.min = 1; length.max = 38; }
      length.addEventListener("input", () => {
        if (isDecimal) col.precision = length.value;
        else col.length = length.value;
        col.manualType = true;
        markManual();
        scheduleGenerate();
      });

      const scale = el("input", { type: "number", className: "col-len", value: isDecimal ? col.scale : "", disabled: !isDecimal, min: 0, max: 38 });
      scale.setAttribute("aria-label", "Skala kolumny " + (i + 1));
      scale.addEventListener("input", () => {
        col.scale = scale.value;
        col.manualType = true;
        markManual();
        scheduleGenerate();
      });

      const inBtn = el("button", { type: "button", className: "btn-mini", textContent: "IN (…)" });
      inBtn.title = "Kopiuje unikalne, niepuste wartości kolumny jako listę do WHERE … IN (…), sformatowane według typu kolumny";
      inBtn.setAttribute("aria-label", "Kopiuj wartości kolumny " + (i + 1) + " jako listę IN");
      inBtn.addEventListener("click", async () => {
        const list = inList(col, i);
        const ok = list.count > 0 && await copyText(list.text);
        flashButton(inBtn, !list.count ? "Brak wartości" : ok ? `Skopiowano (${list.count})` : "Błąd kopiowania", 1500);
      });

      const samples = rows.slice(0, SAMPLE_COUNT).map(r => r[i] === undefined ? "" : r[i]).join(" | ");

      [
        el("td", { className: "center" }, [include]),
        ...(isMerge ? [el("td", { className: "center" }, [key])] : []),
        el("td", { className: "num", textContent: i + 1 }),
        el("td", {}, [name]),
        el("td", {}, [type]),
        el("td", {}, [length]),
        el("td", {}, [scale]),
        el("td", { className: "center" }, [inBtn]),
        el("td", { className: "samples", textContent: samples, title: samples })
      ].forEach(td => tr.appendChild(td));

      tbody.appendChild(tr);
    });

    columnsEl.appendChild(el("table", { className: "cols-table" }, [el("thead", {}, [headRow]), tbody]));

    if (active) {
      const target = [...columnsEl.querySelectorAll("[aria-label]")].find(n => n.getAttribute("aria-label") === active);
      if (target) target.focus();
    }
  }

  /* ---------- literały SQL ---------- */

  // Wartość z CSV jako literał SQL zgodny z typem kolumny (wspólne dla INSERT i listy IN).
  // Niepoprawna wartość trafia jako tekst w apostrofach, a onWarn dostaje opis problemu.
  function sqlLiteral(raw, col, onWarn) {
    switch (col.type) {
      case "INT":
      case "BIGINT":
      case "DECIMAL": {
        if (raw.trim() === "") return "NULL";
        const n = normalizeNumber(raw);
        if (n === null || (col.type !== "DECIMAL" && n.includes("."))) {
          onWarn(`„${raw}” nie jest poprawną liczbą dla ${col.type.toLowerCase()}`);
          return sqlString(raw, false);
        }
        return n;
      }
      case "DATE":
      case "DATETIME2": {
        if (raw.trim() === "") return "NULL";
        const d = parseDate(raw);
        if (!d) {
          onWarn(`„${raw}” nie jest rozpoznaną datą`);
          return sqlString(raw, false);
        }
        return "'" + (col.type === "DATE" ? d.date : `${d.date}T${d.time || "00:00:00"}`) + "'";
      }
      case "BIT": {
        if (raw.trim() === "") return "NULL";
        const b = BIT_VALUES[raw.trim().toLowerCase()];
        if (b === undefined) {
          onWarn(`„${raw}” nie jest wartością logiczną`);
          return sqlString(raw, false);
        }
        return b;
      }
      default: {
        const len = textLength(col);
        if (len !== null && raw.length > len) onWarn(`wartość ma ${raw.length} znaków, limit ${len}`);
        return sqlString(raw, col.type === "NVARCHAR");
      }
    }
  }

  // Unikalne, niepuste wartości kolumny jako lista do WHERE … IN (…). Puste i NULL są pomijane,
  // bo IN (NULL) niczego nie dopasuje. Dłuższe listy łamane po IN_PER_LINE wartości.
  const IN_PER_LINE = 10;

  function inList(col, index) {
    const seen = new Set();
    for (const r of rows) {
      const raw = r[index];
      if (raw === undefined || isBlank(raw)) continue;
      seen.add(sqlLiteral(raw, col, () => {}));
    }
    const values = [...seen];
    if (values.length <= IN_PER_LINE) return { text: `(${values.join(", ")})`, count: values.length };
    const lines = [];
    for (let k = 0; k < values.length; k += IN_PER_LINE) lines.push("    " + values.slice(k, k + IN_PER_LINE).join(", "));
    return { text: "(\n" + lines.join(",\n") + "\n)", count: values.length };
  }

  /* ---------- generowanie SQL ---------- */

  function quoteIdent(name) {
    return "[" + name.replace(/]/g, "]]") + "]";
  }

  function sqlString(value, unicode) {
    return (unicode ? "N'" : "'") + value.replace(/'/g, "''") + "'";
  }

  function nameParts(raw) {
    return (raw.match(/\[(?:[^\]]|\]\])*\]|[^.]+/g) || []).map(p => p.trim()).filter(Boolean);
  }

  function unbracket(part) {
    return part.startsWith("[") && part.endsWith("]") ? part.slice(1, -1).replace(/]]/g, "]") : part;
  }

  // Słowa zastrzeżone, które bywają nazwami tabel — takie nazwy zawsze dostają nawiasy.
  const RESERVED = new Set([
    "ADD", "ALL", "ALTER", "AND", "AS", "BEGIN", "BY", "CASE", "CHECK", "COLUMN", "CREATE", "CROSS",
    "CURRENT", "DATABASE", "DEFAULT", "DELETE", "DROP", "ELSE", "END", "EXEC", "EXISTS", "FILE", "FOR",
    "FROM", "FUNCTION", "GROUP", "IF", "IN", "INDEX", "INSERT", "INTO", "IS", "JOIN", "KEY", "LEFT",
    "LIKE", "MERGE", "NOT", "NULL", "OF", "ON", "OR", "ORDER", "PERCENT", "PLAN", "PRIMARY", "PROCEDURE",
    "PUBLIC", "RIGHT", "RULE", "SCHEMA", "SELECT", "SET", "TABLE", "THEN", "TO", "TOP", "TRAN",
    "TRANSACTION", "TRIGGER", "UNION", "UNIQUE", "UPDATE", "USER", "VALUES", "VIEW", "WHEN", "WHERE", "WITH"
  ]);

  // Nazwa tabeli w nawiasach tylko wtedy, gdy są potrzebne (spacje, znaki specjalne, słowo zastrzeżone).
  function tableIdent(name) {
    const plain = /^[#\p{L}_][\p{L}\p{N}_@#$]*$/u.test(name) && !RESERVED.has(name.replace(/^#+/, "").toUpperCase());
    return plain ? name : quoteIdent(name);
  }

  function tableRef() {
    const parts = nameParts(tableNameEl.value.trim());
    // Dla # i @ ze schematu „dbo.X” bierzemy tylko ostatni człon.
    const raw = unbracket(parts[parts.length - 1] || "").replace(/^[#@]+/, "") || "Import";
    if (tableKindEl.value === "var") return "@" + raw.replace(/[^\p{L}\p{N}_]/gu, "_");
    if (tableKindEl.value === "temp") return tableIdent("#" + raw);
    return qualifiedRef(tableNameEl.value.trim() || "Import");
  }

  // Nazwa tabeli stałej ze schematem; bez schematu przyjmujemy dbo.
  function qualifiedRef(value) {
    const parts = nameParts(value).map(p => tableIdent(unbracket(p)));
    if (parts.length === 1) parts.unshift("dbo");
    return parts.join(".");
  }

  // Usunięcie tabeli zgodne ze starszymi wersjami SQL Server (bez DROP TABLE IF EXISTS).
  function dropStatement(kind, ref) {
    const literal = ref.replace(/'/g, "''");
    return kind === "temp"
      ? `IF OBJECT_ID('tempdb..${literal}') IS NOT NULL DROP TABLE ${ref};`
      : `IF OBJECT_ID('${literal}', 'U') IS NOT NULL DROP TABLE ${ref};`;
  }

  function textLength(col) {
    const max = col.type === "VARCHAR" ? 8000 : 4000;
    const n = parseInt(col.length, 10);
    if (String(col.length).trim().toUpperCase() === "MAX" || !(n >= 1)) return null;
    return Math.min(n, max);
  }

  // Typy w skrypcie zapisujemy małymi literami: varchar(50), decimal(18, 2), int.
  function columnType(col) {
    const type = col.type.toLowerCase();
    if (TEXT_TYPES.includes(col.type)) {
      const len = textLength(col);
      return `${type}(${len === null ? "max" : len})`;
    }
    if (col.type === "DECIMAL") {
      const p = Math.min(38, Math.max(1, parseInt(col.precision, 10) || 18));
      const s = Math.min(p, Math.max(0, parseInt(col.scale, 10) || 0));
      return `${type}(${p}, ${s})`;
    }
    return type;
  }

  function uniqueNames(cols) {
    const seen = new Map();
    return cols.map(col => {
      const base = col.name.trim() || "Kolumna";
      const key = base.toLowerCase();
      const n = (seen.get(key) || 0) + 1;
      seen.set(key, n);
      return n === 1 ? base : `${base}_${n}`;
    });
  }

  function targetRef() {
    return qualifiedRef(mergeTargetEl.value.trim() || "dbo.Import");
  }

  function buildMerge(included, names) {
    const keys = [], others = [];
    included.forEach((col, k) => (col.key ? keys : others).push(quoteIdent(names[k])));
    if (!keys.length) return null;

    const all = included.map((_, k) => quoteIdent(names[k]));
    const lines = [
      `MERGE ${targetRef()} AS t`,
      `USING ${MERGE_SOURCE} AS s`,
      "ON " + keys.map(c => `t.${c} = s.${c}`).join("\n   AND ")
    ];

    if (mergeUpdateEl.checked && others.length) {
      const changed = mergeOnlyChangedEl.checked
        ? ` AND EXISTS (\n    SELECT ${others.map(c => "s." + c).join(", ")}\n    EXCEPT\n    SELECT ${others.map(c => "t." + c).join(", ")}\n)`
        : "";
      lines.push(`WHEN MATCHED${changed} THEN`);
      lines.push("    UPDATE SET\n" + others.map(c => `        t.${c} = s.${c}`).join(",\n"));
    }

    lines.push("WHEN NOT MATCHED BY TARGET THEN");
    lines.push(`    INSERT (${all.join(", ")})`);
    lines.push(`    VALUES (${all.map(c => "s." + c).join(", ")})`);

    // DELETE zawsze zakomentowany, tak jak DROP tabeli stałej.
    if (mergeDeleteEl.checked) {
      lines.push("-- WHEN NOT MATCHED BY SOURCE THEN");
      lines.push("--     DELETE");
    }

    if (mergeOutputEl.checked) {
      lines.push(`OUTPUT $action AS [Akcja], ${keys.map(c => "inserted." + c).join(", ")}, ${keys.map(c => "deleted." + c).join(", ")};`);
    } else {
      lines.push(";");
    }

    return lines.join("\n");
  }

  // Domyślna nazwa kolumny IDENTITY: Id, a gdy dane mają już kolumnę Id — ImportId.
  function autoIdentityName() {
    return columns.some(c => c.include && c.name.trim().toLowerCase() === "id") ? "ImportId" : "Id";
  }

  function generate() {
    const warnings = [];
    identityNameEl.placeholder = autoIdentityName();
    let warningCount = 0;
    const warn = msg => {
      warningCount++;
      if (warnings.length < MAX_WARNINGS) warnings.push(msg);
    };

    const included = columns.map((c, index) => ({ ...c, index })).filter(c => c.include);
    const isMerge = modeEl.value === "merge";
    errorEl.textContent = "";

    if (!rows.length || !included.length) {
      showOutput("");
      renderStats(0, 0, 0);
      renderWarnings([], 0);
      return;
    }

    // Kolumna IDENTITY ma sens tylko przy tworzeniu nowej tabeli; nie trafia do listy kolumn INSERT-a.
    const withIdentity = identityEl.checked && createEl.checked && !isMerge;
    const identityName = identityNameEl.value.trim() || autoIdentityName();
    let names = uniqueNames(withIdentity ? [{ name: identityName }, ...included] : included);
    if (withIdentity) {
      names = names.slice(1);
      const clash = included.find(c => c.name.trim().toLowerCase() === identityName.toLowerCase());
      if (clash) warn(`Kolumna z danych „${clash.name.trim()}” ma tę samą nazwę co kolumna IDENTITY — została przemianowana na „${names[included.indexOf(clash)]}”.`);
    }
    // W trybie MERGE dane ładujemy do #src, a tabela z pola „Nazwa” jest tabelą docelową.
    const ref = isMerge ? MERGE_SOURCE : tableRef();
    const kind = isMerge ? "temp" : tableKindEl.value;
    const nullAsNull = nullEl.checked;

    function sqlValue(raw, col, name, rowNumber) {
      if (raw === undefined) raw = "";
      if (nullAsNull && isBlank(raw)) return "NULL";

      return sqlLiteral(raw, col, msg => warn(`wiersz ${rowNumber}, kolumna „${name}”: ${msg}`));
    }

    const parts = [];

    // DROP tabeli stałej jest zawsze zakomentowany, żeby nie usunąć danych przez przypadek.
    if ((isMerge ? mergeDropEl.checked : dropEl.checked) && kind !== "var") {
      parts.push(`${kind === "dbo" ? "-- " : ""}${dropStatement(kind, ref)}`);
    }

    if (createEl.checked || isMerge) {
      const defLines = included.map((col, k) => `    ${quoteIdent(names[k])} ${columnType(col)} NULL`);
      if (withIdentity) {
        const seed = parseInt(identitySeedEl.value, 10);
        const step = parseInt(identityStepEl.value, 10);
        defLines.unshift(`    ${quoteIdent(identityName)} ${identityTypeEl.value.toLowerCase()} IDENTITY(${isNaN(seed) ? 1 : seed}, ${step ? step : 1}) NOT NULL`);
      }
      const defs = defLines.join(",\n");
      const head = kind === "var" ? `DECLARE ${ref} TABLE (` : `CREATE TABLE ${ref} (`;
      parts.push(`${head}\n${defs}\n);`);
    }

    const batch = Math.min(1000, Math.max(1, parseInt(batchEl.value, 10) || 1000));
    const colList = included.map((_, k) => quoteIdent(names[k])).join(", ");
    const raggedRows = rows.filter(r => r.length !== columns.length).length;
    let statements = 0;

    for (let start = 0; start < rows.length; start += batch) {
      const chunk = rows.slice(start, start + batch);
      const values = chunk.map((row, k) =>
        "    (" + included.map((col, c) => sqlValue(row[col.index], col, names[c], start + k + 1)).join(", ") + ")"
      ).join(",\n");
      parts.push(`INSERT INTO ${ref} (${colList})\nVALUES\n${values};`);
      statements++;
    }

    if (isMerge) {
      const merge = buildMerge(included, names);
      if (merge) parts.push(merge);
      else errorEl.textContent = "Zaznacz w tabeli kolumn co najmniej jedną kolumnę jako klucz, żeby wygenerować MERGE.";
    }

    showOutput(parts.join("\n\n") + "\n");
    copyNoteEl.textContent = "";

    if (raggedRows) {
      warningCount++;
      warnings.unshift(`${raggedRows} wierszy ma inną liczbę kolumn niż ${columns.length} — brakujące wartości są traktowane jako puste. Sprawdź separator i cudzysłowy.`);
    }

    renderStats(rows.length, included.length, statements);
    renderWarnings(warnings, warningCount);
  }

  let generateTimer = null;

  function scheduleGenerate() {
    clearTimeout(generateTimer);
    generateTimer = setTimeout(generate, rows.length > LARGE_ROW_COUNT ? 600 : 150);
  }

  function renderStats(rowCount, colCount, statements) {
    const stat = (value, label) => `<div class="stat"><div class="value">${value}</div><div class="label">${label}</div></div>`;
    statsEl.innerHTML =
      stat(rowCount, "wiersze danych") +
      stat(colCount, "kolumny w tabeli") +
      stat(statements, "instrukcje INSERT") +
      stat(fullOutput.length.toLocaleString("pl-PL"), "znaków skryptu");
  }

  function renderWarnings(list, total) {
    warningsEl.replaceChildren();
    warningsEl.hidden = !total;
    if (!total) return;

    warningsEl.appendChild(el("strong", {
      textContent: `Ostrzeżenia: ${total}` + (total > list.length ? ` (pokazano ${list.length})` : "")
    }));
    warningsEl.appendChild(el("ul", {}, list.map(msg => el("li", { textContent: msg }))));
  }

  /* ---------- pliki i schowek ---------- */

  function headLines(text, chars) {
    const cut = text.slice(0, chars);
    const lastBreak = cut.lastIndexOf("\n");
    return lastBreak > 0 ? cut.slice(0, lastBreak) : cut;
  }

  // Duże dane trzymamy poza polem tekstowym; pole pokazuje tylko początek i jest tylko do odczytu.
  // Nowe dane (plik, duże wklejenie) — ręczne zmiany nazw i typów kolumn nie przechodzą na nie.
  function setSource(text) {
    columns = [];
    text = text.replace(/^﻿/, "");
    if (text.length > INPUT_PREVIEW_LIMIT) {
      sourceText = text;
      inputEl.readOnly = true;
      inputEl.value = headLines(text, INPUT_PREVIEW_CHARS) +
        `\n\n… [Dużo danych (${formatFileSize(text.length)}) — w polu pokazano tylko początek, przetwarzane są wszystkie dane.` +
        ` Edycja jest wyłączona; użyj „Wyczyść”, żeby wkleić nowe dane.]`;
    } else {
      sourceText = null;
      inputEl.readOnly = false;
      inputEl.value = text;
    }
    parseInput();
  }

  function clearSource() {
    sourceText = null;
    loadedFile = null;
    inputEl.readOnly = false;
    inputEl.value = "";
    parseInput();
  }

  function showOutput(text) {
    fullOutput = text;
    const truncated = text.length > OUTPUT_PREVIEW_LIMIT;
    const tooBigToCopy = text.length > COPY_LIMIT;

    outputEl.value = truncated
      ? headLines(text, OUTPUT_PREVIEW_LIMIT) +
        `\n\n-- … [Podgląd skrócony: pokazano początek skryptu, pełny ma ${formatFileSize(text.length)}. Pobierz plik .txt, żeby mieć całość.]\n`
      : text;

    const note = $("csvOutputNote");
    note.hidden = !truncated;
    note.textContent = truncated
      ? `Skrypt ma ${formatFileSize(text.length)}, więc pokazano tylko jego początek. ` +
        (tooBigToCopy
          ? "Kopiowanie do schowka jest niedostępne — pobierz plik .txt. "
          : "Kopiowanie i pobieranie obejmują cały skrypt. ") +
        "Duże skrypty lepiej uruchamiać przez sqlcmd -i plik.txt niż w SSMS."
      : "";

    const copyBtn = $("csvCopyBtn");
    copyBtn.classList.toggle("is-unavailable", tooBigToCopy);
    copyBtn.title = tooBigToCopy ? "Skrypt jest za duży do schowka — pobierz plik .txt" : "";
  }

  function readFile(file) {
    if (file.size > FILE_MAX_BYTES) {
      errorEl.textContent = `Plik ma ${formatFileSize(file.size)}, a limit to ${formatFileSize(FILE_MAX_BYTES)}. ` +
        "Tak duże dane lepiej załadować przez BULK INSERT albo kreatora importu w SSMS.";
      return;
    }
    loadedFile = file;
    // Odczyt we wspólnym module (js/plik-do-pola.js): „auto” rozpoznaje kodowanie, inne wartości wymuszają je.
    readTextFile(file, encodingEl.value)
      .then(({ text, encoding }) => {
        loadedEncoding = encodingEl.value === "auto" ? `${encoding}, rozpoznane` : `${encoding === "windows-1250" ? "Windows-1250" : encoding}, wybrane`;
        setSource(text);
      })
      .catch(() => { errorEl.textContent = "Nie udało się odczytać pliku."; });
  }

  async function copyOutput() {
    if (!fullOutput) return;
    if (fullOutput.length > COPY_LIMIT) {
      copyNoteEl.textContent = `Skrypt ma ${formatFileSize(fullOutput.length)} — to za dużo do schowka. Pobierz plik .txt.`;
      return;
    }
    copyNoteEl.textContent = await copyText(fullOutput)
      ? "Skopiowano skrypt do schowka."
      : "Nie udało się skopiować — pobierz plik .txt.";
  }

  function downloadOutput() {
    if (!fullOutput) return;
    const parts = nameParts((modeEl.value === "merge" ? mergeTargetEl : tableNameEl).value.trim());
    const name = (unbracket(parts[parts.length - 1] || "").replace(/^[#@]+/, "") || "Import").replace(/[^\p{L}\p{N}_.-]/gu, "_");
    // BOM na początku: SSMS i Notatnik od razu rozpoznają UTF-8.
    saveTextFile("﻿" + fullOutput, `${name}.txt`)
      .catch(() => { copyNoteEl.textContent = "Nie udało się zapisać pliku."; });
  }

  /* ---------- zdarzenia ---------- */

  inputEl.addEventListener("input", () => {
    loadedFile = null;
    scheduleParse();
  });

  // Duży wklejony tekst nie trafia do pola — zastępuje całe dane wejściowe.
  inputEl.addEventListener("paste", e => {
    if (inputEl.readOnly) return;
    const text = e.clipboardData && e.clipboardData.getData("text");
    // Wklejenie zastępujące całą zawartość pola to nowe dane — kolumny wykrywamy od nowa.
    if (inputEl.selectionStart === 0 && inputEl.selectionEnd === inputEl.value.length) columns = [];
    if (!text || text.length <= INPUT_PREVIEW_LIMIT) return;
    e.preventDefault();
    loadedFile = null;
    setSource(text);
  });

  $("csvClearBtn").addEventListener("click", clearSource);

  // Przycisk „Wczytaj plik…” i upuszczanie pliku na pole — wspólny moduł; plik obsługuje readFile
  // (limit 100 MB, duże dane poza polem, kodowanie z listy).
  attachFileLoader(inputEl, { button: $("csvFileBtn"), fileInput: fileEl, onFile: readFile });

  encodingEl.addEventListener("change", () => {
    saveSettings();
    if (loadedFile) readFile(loadedFile);
  });

  sepEl.addEventListener("change", () => {
    sepCustomEl.hidden = sepEl.value !== "custom";
    if (!sepCustomEl.hidden) sepCustomEl.focus();
  });

  [sepEl, quoteEl, dequoteEl, headerEl, trimEl, skipEmptyEl].forEach(node => node.addEventListener("change", () => {
    saveSettings();
    parseInput();
  }));
  sepCustomEl.addEventListener("input", () => {
    saveSettings();
    scheduleParse();
  });

  [tableKindEl, createEl, dropEl, nullEl, batchEl].forEach(node => node.addEventListener("change", () => {
    saveSettings();
    generate();
  }));
  tableNameEl.addEventListener("input", () => {
    saveSettings();
    scheduleGenerate();
  });

  function refreshIdentityFields() {
    const isMerge = modeEl.value === "merge";
    identityEl.disabled = isMerge;
    identityFields.forEach(node => { node.disabled = isMerge || !identityEl.checked; });
  }

  function refreshMode() {
    const isMerge = modeEl.value === "merge";
    $("csvInsertOptions").hidden = isMerge;
    $("csvMergeOptions").hidden = !isMerge;
    refreshIdentityFields();
  }

  modeEl.addEventListener("change", () => {
    refreshMode();
    saveSettings();
    renderColumns();
    generate();
  });

  [mergeDropEl, mergeUpdateEl, mergeOnlyChangedEl, mergeDeleteEl, mergeOutputEl].forEach(node => node.addEventListener("change", () => {
    saveSettings();
    generate();
  }));
  mergeTargetEl.addEventListener("input", () => {
    saveSettings();
    scheduleGenerate();
  });

  identityEl.addEventListener("change", () => {
    refreshIdentityFields();
    saveSettings();
    generate();
  });
  identityFields.forEach(node => node.addEventListener("input", () => {
    saveSettings();
    scheduleGenerate();
  }));

  $("csvCopyBtn").addEventListener("click", copyOutput);
  $("csvDownloadBtn").addEventListener("click", downloadOutput);

  loadSettings();
  // Starsze wersje zapisywały domyślne „Id”; puste pole oznacza teraz nazwę automatyczną.
  if (identityNameEl.value.trim() === "Id") identityNameEl.value = "";
  sepCustomEl.hidden = sepEl.value !== "custom";
  refreshMode();
  parseInput();
})();

