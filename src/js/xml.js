/* =====================================================================
   Wspólne: XML — parsowanie, formatowanie i normalizacja
   (formater i porównywarka). Wszystko działa bez internetu (DOMParser).
   ===================================================================== */
const XML_NS = "http://www.w3.org/XML/1998/namespace";
const XMLNS_NS = "http://www.w3.org/2000/xmlns/";
const XSI_NS = "http://www.w3.org/2001/XMLSchema-instance";

function xmlEscapeText(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\r/g, "&#13;");
}

// Tab / enter / CR w wartości atrybutu mogły przyjść tylko jako &#9; &#10; &#13; (parser zamienia
// dosłowne na spacje), więc zapisujemy je z powrotem jako odwołania — inaczej zmieniłaby się wartość.
function xmlEscapeAttr(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;")
    .replace(/\t/g, "&#9;").replace(/\n/g, "&#10;").replace(/\r/g, "&#13;");
}

function xmlParse(text) {
  const doc = new DOMParser().parseFromString(text.replace(/^﻿/, ""), "application/xml");
  const err = doc.querySelector("parsererror");
  if (err) {
    const msg = err.textContent;
    const m = /line (\d+) at column (\d+):\s*([^\n]*)/.exec(msg);
    throw new Error(m
      ? `Niepoprawny XML (linia ${m[1]}, kolumna ${m[2]}): ${m[3].trim()}`
      : "Niepoprawny XML: " + (msg.split("\n").find(l => l.trim()) || msg).trim());
  }
  return doc;
}

function xmlDeclaration(text) {
  const m = /^\s*(<\?xml[\s\S]*?\?>)/.exec(text.replace(/^﻿/, ""));
  return m ? m[1] : null;
}

/* Wypisuje dokument z wcięciami. Opcje:
     unit, nl          — jednostka wcięcia i znak nowej linii ("" przy minifikacji)
     name(el)          — nazwa elementu w wyniku
     attrs(el)         — lista [nazwa, wartość] atrybutów elementu
     comments, pis     — czy zostawić komentarze / instrukcje przetwarzania
     cdata             — "keep" zostawia <![CDATA[…]]>, "text" zapisuje je jako zwykły tekst
     decl              — deklaracja <?xml …?> do wstawienia na początku (albo null)
   Tekst elementu jest przepisywany bez zmian (łącznie ze spacjami). Treść mieszana
   (tekst przeplatany elementami) i elementy z xml:space="preserve" zostają w jednej linii,
   bez dodawania wcięć — wcięcia byłyby tam nowymi danymi. */
function xmlRender(doc, o) {
  const T = Node.TEXT_NODE, C = Node.CDATA_SECTION_NODE;
  const isText = n => n.nodeType === T || n.nodeType === C;
  const visible = n => n.nodeType === Node.COMMENT_NODE ? o.comments
    : n.nodeType === Node.PROCESSING_INSTRUCTION_NODE ? o.pis : true;
  const textOf = n => n.nodeType === C && o.cdata === "keep" ? `<![CDATA[${n.nodeValue}]]>` : xmlEscapeText(n.nodeValue);

  function render(node, depth, flat) {
    const pad = flat ? "" : o.unit.repeat(depth);
    switch (node.nodeType) {
      case Node.ELEMENT_NODE: {
        const name = o.name(node);
        const open = `<${name}${o.attrs(node).map(([n, v]) => ` ${n}="${xmlEscapeAttr(v)}"`).join("")}`;
        const all = [...node.childNodes].filter(visible);
        const inline = () => `${pad}${open}>${all.map(k => render(k, 0, true)).join("")}</${name}>`;
        if (flat || node.getAttributeNS(XML_NS, "space") === "preserve") return all.length ? inline() : `${pad}${open}/>`;

        const kids = all.filter(k => !(k.nodeType === T && !k.nodeValue.trim()));
        if (!kids.length) return `${pad}${open}/>`;
        if (kids.every(isText)) return `${pad}${open}>${all.filter(isText).map(textOf).join("")}</${name}>`;
        if (kids.some(isText)) return inline();
        return `${pad}${open}>${o.nl}${kids.map(k => render(k, depth + 1, false)).join(o.nl)}${o.nl}${pad}</${name}>`;
      }
      case T: return pad + xmlEscapeText(flat ? node.nodeValue : node.nodeValue.trim());
      case C: return pad + textOf(node);
      case Node.COMMENT_NODE: return `${pad}<!--${node.nodeValue}-->`;
      case Node.PROCESSING_INSTRUCTION_NODE: return `${pad}<?${node.target}${node.data ? " " + node.data : ""}?>`;
      case Node.DOCUMENT_TYPE_NODE: {
        const ext = node.publicId ? ` PUBLIC "${node.publicId}" "${node.systemId}"` : node.systemId ? ` SYSTEM "${node.systemId}"` : "";
        return `<!DOCTYPE ${node.name}${ext}>`;
      }
      default: return "";
    }
  }

  const parts = [...doc.childNodes].filter(visible).map(n => render(n, 0, false)).filter(Boolean);
  if (o.decl) parts.unshift(o.decl);
  return parts.join(o.nl);
}

/* Formatowanie: tylko wcięcia, nic poza tym się nie zmienia (prefiksy, kolejność atrybutów, CDATA). */
function xmlFormat(text, { indent = "\t", minify = false } = {}) {
  const doc = xmlParse(text);
  return xmlRender(doc, {
    unit: minify ? "" : indent,
    nl: minify ? "" : "\n",
    name: el => el.nodeName,
    attrs: el => [...el.attributes].map(a => [a.name, a.value]),
    comments: true, pis: true, cdata: "keep",
    decl: xmlDeclaration(text)
  });
}

/* Normalizacja: zmienia tylko zapis, nie znaczenie dokumentu.
   - formatuje z wcięciami,
   - prefiksy przydziela według adresu namespace — ten sam adres dostaje ten sam prefiks we
     wszystkich dokumentach (pierwszeństwo ma prefiks z pierwszego dokumentu); dotyczy to też
     prefiksów w wartości xsi:type,
   - deklaracje namespace przenosi do elementu głównego (posortowane), nieużywane usuwa,
   - sortuje atrybuty (po adresie namespace i nazwie),
   - CDATA zapisuje jako zwykły tekst, encje i odwołania do znaków jako znaki,
   - usuwa deklarację <?xml …?>, opcjonalnie komentarze i instrukcje przetwarzania.
   Wartości (tekst elementów i atrybutów) zostają bez zmian.
   texts — tablica tekstów (pusty tekst daje pusty wynik). Błąd parsowania ma pole .index.
   Zwraca { results: [tekst…], summary: "…" }. */
function xmlNormalize(texts, { indent = "\t", dropComments = false, dropPIs = false } = {}) {
  const docs = texts.map((t, i) => {
    if (!t.trim()) return null;
    try { return xmlParse(t); } catch (e) { e.index = i; throw e; }
  });

  const stats = { prefixes: new Set(), cdata: 0, comments: 0, pis: 0, decl: 0, unusedNs: 0 };
  const preferred = new Map();   // adres → pierwszy prefiks, pod którym wystąpił (null = bez prefiksu)
  const order = [];              // adresy w kolejności wystąpienia
  const attrUris = new Set();    // adresy używane przez atrybuty (atrybut zawsze potrzebuje prefiksu)
  const docUris = docs.map(() => new Set());
  let unqualified = false;       // czy są elementy / xsi:type bez namespace

  function qname(el, value) {
    const m = /^\s*(?:([^:\s]+):)?([^:\s]+)\s*$/.exec(value);
    return m ? { prefix: m[1] || null, local: m[2], uri: el.lookupNamespaceURI(m[1] || null) } : null;
  }

  function see(uri, prefix, i) {
    if (!uri || uri === XML_NS) return;
    docUris[i].add(uri);
    if (!preferred.has(uri)) { preferred.set(uri, null); order.push(uri); }
    if (prefix && preferred.get(uri) === null) preferred.set(uri, prefix);
  }

  const isXsiType = a => a.namespaceURI === XSI_NS && a.localName === "type";

  docs.forEach((doc, i) => {
    if (!doc) return;
    const walk = node => {
      for (const k of node.childNodes) {
        if (k.nodeType === Node.CDATA_SECTION_NODE) stats.cdata++;
        else if (k.nodeType === Node.COMMENT_NODE && dropComments) stats.comments++;
        else if (k.nodeType === Node.PROCESSING_INSTRUCTION_NODE && dropPIs) stats.pis++;
        if (k.nodeType !== Node.ELEMENT_NODE) continue;
        if (!k.namespaceURI) unqualified = true;
        see(k.namespaceURI, k.prefix, i);
        for (const a of k.attributes) {
          if (a.namespaceURI === XMLNS_NS) continue;
          if (a.namespaceURI) { see(a.namespaceURI, a.prefix, i); attrUris.add(a.namespaceURI); }
          if (isXsiType(a)) {
            const q = qname(k, a.value);
            if (q && q.uri) see(q.uri, q.prefix, i);
            else if (q) unqualified = true;
          }
        }
        walk(k);
      }
    };
    walk(doc);
    if (xmlDeclaration(texts[i])) stats.decl++;
  });

  // Przydział prefiksów. Bez prefiksu (namespace domyślny) zostaje tylko adres elementu głównego
  // pierwszego dokumentu i tylko wtedy, gdy tam był bez prefiksu, a nigdzie nie ma elementów bez
  // namespace — inaczej trzeba by dopisywać xmlns="" i wynik zależałby od dokumentu.
  const map = new Map();
  const used = new Set(["xml", "xmlns"]);
  const firstRoot = (docs.find(Boolean) || {}).documentElement;
  if (firstRoot && firstRoot.namespaceURI && !firstRoot.prefix && !unqualified) map.set(firstRoot.namespaceURI, "");
  for (const uri of order) {
    const p = preferred.get(uri);
    if (!map.has(uri) && p && !used.has(p)) { map.set(uri, p); used.add(p); }
  }
  const generate = () => { let n = 1; while (used.has("ns" + n)) n++; used.add("ns" + n); return "ns" + n; };
  for (const uri of order) if (!map.has(uri)) map.set(uri, generate());

  // Atrybut w namespace domyślnym też potrzebuje prefiksu — dostaje osobny.
  const attrMap = new Map();
  for (const uri of attrUris) {
    if (map.get(uri) !== "") continue;
    const p = preferred.get(uri);
    attrMap.set(uri, p && !used.has(p) ? (used.add(p), p) : generate());
  }

  const note = (oldP, newP) => { if ((oldP || "") !== newP) stats.prefixes.add(`${oldP || "(bez prefiksu)"} → ${newP || "(bez prefiksu)"}`); };
  const elName = el => {
    if (!el.namespaceURI) return el.localName;
    const p = map.get(el.namespaceURI);
    note(el.prefix, p);
    return p ? `${p}:${el.localName}` : el.localName;
  };
  const attrPrefix = uri => uri === XML_NS ? "xml" : attrMap.get(uri) || map.get(uri);

  const results = docs.map((doc, i) => {
    if (!doc) return "";
    const root = doc.documentElement;
    const declared = new Set();
    for (const el of [root, ...root.querySelectorAll("*")]) {
      for (const a of el.attributes) if (a.namespaceURI === XMLNS_NS && a.value) declared.add(a.value);
    }
    for (const uri of declared) if (!docUris[i].has(uri) && uri !== XML_NS) stats.unusedNs++;

    const nsDecls = [];
    for (const uri of docUris[i]) {
      const p = map.get(uri);
      nsDecls.push([p ? `xmlns:${p}` : "xmlns", uri]);
      if (attrMap.has(uri)) nsDecls.push([`xmlns:${attrMap.get(uri)}`, uri]);
    }
    nsDecls.sort((a, b) => a[0] === "xmlns" ? -1 : b[0] === "xmlns" ? 1 : a[0].localeCompare(b[0]));

    return xmlRender(doc, {
      unit: indent, nl: "\n",
      name: elName,
      attrs: el => {
        const list = [...el.attributes]
          .filter(a => a.namespaceURI !== XMLNS_NS)
          .sort((a, b) => (a.namespaceURI || "").localeCompare(b.namespaceURI || "") || a.localName.localeCompare(b.localName))
          .map(a => {
            const p = a.namespaceURI ? attrPrefix(a.namespaceURI) : null;
            if (a.namespaceURI) note(a.prefix, p);
            let value = a.value;
            if (isXsiType(a)) {
              const q = qname(el, value);
              if (q && q.uri) {
                const qp = map.get(q.uri);
                note(q.prefix, qp);
                value = qp ? `${qp}:${q.local}` : q.local;
              }
            }
            return [p ? `${p}:${a.localName}` : a.localName, value];
          });
        return el === root ? [...nsDecls, ...list] : list;
      },
      comments: !dropComments, pis: !dropPIs, cdata: "text", decl: null
    });
  });

  return { results, summary: xmlNormalizeSummary(stats) };
}

function xmlNormalizeSummary(s) {
  const parts = [];
  if (s.prefixes.size) parts.push("prefiksy " + [...s.prefixes].join(", "));
  if (s.cdata) parts.push(`zamieniono ${s.cdata} ${plural(s.cdata, "sekcję", "sekcje", "sekcji")} CDATA na tekst`);
  if (s.decl) parts.push(`usunięto deklarację <?xml?> (${s.decl})`);
  if (s.unusedNs) parts.push(`usunięto ${s.unusedNs} ${plural(s.unusedNs, "nieużywaną deklarację", "nieużywane deklaracje", "nieużywanych deklaracji")} namespace`);
  if (s.comments) parts.push(`usunięto ${s.comments} ${plural(s.comments, "komentarz", "komentarze", "komentarzy")}`);
  if (s.pis) parts.push(`usunięto ${s.pis} ${plural(s.pis, "instrukcję", "instrukcje", "instrukcji")} przetwarzania`);
  return "Znormalizowano: wcięcia, kolejność atrybutów, deklaracje namespace w elemencie głównym" +
    (parts.length ? "; " + parts.join("; ") : "") + ".";
}
