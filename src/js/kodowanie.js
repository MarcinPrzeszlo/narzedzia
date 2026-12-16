/* =====================================================================
   Kodowanie i hash: ASCII, Base64, Base64URL, encje HTML, MD5, SHA-1/256/512
   ===================================================================== */
(function () {
  const STORAGE_KEY = "kodowanie:settings";
  const $ = id => document.getElementById(id);
  const inputEl = $("encInput");
  const outputEl = $("encOutput");
  const formatEl = $("encFormat");
  const modeSwitchEl = $("encModeSwitch");
  const opHintEl = $("encOpHint");
  const nonAsciiEl = $("encNonAscii");
  const nonAsciiWrap = $("encNonAsciiWrap");
  const errorEl = $("encError");
  const metaEl = $("encMeta");
  const outMetaEl = $("encOutMeta");
  const upperEl = $("hashUpper");

  const utf8 = new TextEncoder();
  let mode = "enc"; // "enc" = koduj, "dec" = dekoduj

  // Krótki przykład obok listy, żeby było widać, w którą stronę idzie konwersja.
  const HINTS = {
    "ascii-enc": "Ala → 65 108 97", "ascii-dec": "65 108 97 → Ala",
    "b64-enc": "Ala → QWxh", "b64-dec": "QWxh → Ala",
    "b64url-enc": "a?~ → YT9-", "b64url-dec": "YT9- → a?~",
    "html-enc": "< → &lt;", "html-dec": "&lt; → <"
  };

  function setMode(m) {
    mode = m === "dec" ? "dec" : "enc";
    modeSwitchEl.querySelectorAll("button[data-mode]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.mode === mode)));
  }

  function saveSettings() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ format: formatEl.value, mode, nonAscii: nonAsciiEl.checked, upper: upperEl.checked }));
    } catch (e) {}
  }

  function loadSettings() {
    try {
      const s = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
      if (!s) return;
      // Starszy zapis trzymał jedną wartość, np. "b64-dec".
      const [format, oldMode] = s.op ? s.op.split("-") : [s.format, s.mode];
      if (format && formatEl.querySelector(`option[value="${format}"]`)) formatEl.value = format;
      setMode(s.op ? oldMode : s.mode);
      if (typeof s.nonAscii === "boolean") nonAsciiEl.checked = s.nonAscii;
      if (typeof s.upper === "boolean") upperEl.checked = s.upper;
    } catch (e) {}
  }

  /* ---------- Base64 ---------- */

  function bytesToBase64(bytes) {
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    return btoa(binary);
  }

  function base64ToBytes(s, url) {
    s = s.replace(/\s+/g, "");
    if (url) s = s.replace(/-/g, "+").replace(/_/g, "/");
    if (!/^[A-Za-z0-9+/]*={0,2}$/.test(s) || s.replace(/=+$/, "").length % 4 === 1) {
      throw new Error(url
        ? "To nie jest poprawny Base64URL — dozwolone są litery, cyfry, „-” i „_”."
        : "To nie jest poprawny Base64 — dozwolone są litery, cyfry, „+”, „/” i „=” na końcu.");
    }
    s = s.replace(/=+$/, "");
    s += "=".repeat((4 - s.length % 4) % 4);
    const binary = atob(s);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }

  function bytesToText(bytes) {
    try {
      return { text: new TextDecoder("utf-8", { fatal: true }).decode(bytes), warning: "" };
    } catch (e) {
      return {
        text: new TextDecoder("utf-8").decode(bytes),
        warning: "Zdekodowane bajty nie są poprawnym tekstem UTF-8 (np. plik binarny) — błędne bajty pokazano jako „�”."
      };
    }
  }

  /* ---------- ASCII (kody znaków) ---------- */

  const NON_ASCII_WARNING = "Tekst zawiera znaki spoza ASCII (kod powyżej 127) — dla nich użyto kodów Unicode.";

  function asciiEncode(s) {
    const codes = Array.from(s, c => c.codePointAt(0));
    return { text: codes.join(" "), warning: codes.some(c => c > 127) ? NON_ASCII_WARNING : "" };
  }

  function asciiDecode(s) {
    const tokens = s.split(/[\s,;]+/).filter(Boolean);
    let chars = "";
    for (const t of tokens) {
      if (!/^\d+$/.test(t)) throw new Error(`„${t}” nie jest kodem znaku — podaj liczby dziesiętne oddzielone spacją, przecinkiem albo średnikiem (np. 65 108 97).`);
      const code = Number(t);
      if (code > 0x10FFFF) throw new Error(`Kod ${t} jest za duży — największy kod znaku to 1114111.`);
      chars += String.fromCodePoint(code);
    }
    return { text: chars, warning: Array.from(chars).some(c => c.codePointAt(0) > 127) ? NON_ASCII_WARNING : "" };
  }

  /* ---------- encje HTML ---------- */

  function htmlEncode(s, nonAscii) {
    s = s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
    return nonAscii ? s.replace(/[^\x00-\x7F]/gu, c => `&#${c.codePointAt(0)};`) : s;
  }

  // innerHTML pola <textarea> jest parsowane jako zwykły tekst z encjami — nic się nie wykonuje.
  const decoder = document.createElement("textarea");

  function htmlDecode(s) {
    decoder.innerHTML = s;
    const text = decoder.value;
    decoder.replaceChildren();
    return text;
  }

  /* ---------- konwersja ---------- */

  function convert() {
    errorEl.textContent = "";
    const op = `${formatEl.value}-${mode}`;
    const text = inputEl.value;
    opHintEl.textContent = HINTS[op] || "";
    nonAsciiWrap.hidden = op !== "html-enc";

    let result = "";
    try {
      if (op === "ascii-enc" || op === "ascii-dec") {
        const r = op === "ascii-enc" ? asciiEncode(text) : asciiDecode(text);
        result = r.text;
        errorEl.textContent = r.warning;
      }
      else if (op === "b64-enc") result = bytesToBase64(utf8.encode(text));
      else if (op === "b64url-enc") result = bytesToBase64(utf8.encode(text)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
      else if (op === "b64-dec" || op === "b64url-dec") {
        const decoded = bytesToText(base64ToBytes(text, op === "b64url-dec"));
        result = decoded.text;
        errorEl.textContent = decoded.warning;
      }
      else if (op === "html-enc") result = htmlEncode(text, nonAsciiEl.checked);
      else if (op === "html-dec") result = htmlDecode(text);
    } catch (err) {
      errorEl.textContent = err.message;
      result = "";
    }

    outputEl.value = result;
    metaEl.textContent = text ? `${text.length} znaków, ${utf8.encode(text).length} bajtów UTF-8` : "";
    outMetaEl.textContent = result ? `${result.length} znaków` : "";
  }

  /* ---------- skróty ---------- */

  // MD5 nie ma w Web Crypto, więc liczymy je sami (RFC 1321).
  const MD5_K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) >>> 0);
  const MD5_S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];

  function md5(bytes) {
    const total = (((bytes.length + 8) >>> 6) + 1) << 6;
    const buf = new Uint8Array(total);
    buf.set(bytes);
    buf[bytes.length] = 0x80;
    const view = new DataView(buf.buffer);
    view.setUint32(total - 8, (bytes.length * 8) >>> 0, true);
    view.setUint32(total - 4, Math.floor(bytes.length / 0x20000000), true);

    let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
    const M = new Uint32Array(16);
    for (let off = 0; off < total; off += 64) {
      for (let i = 0; i < 16; i++) M[i] = view.getUint32(off + i * 4, true);
      let A = a0, B = b0, C = c0, D = d0;
      for (let i = 0; i < 64; i++) {
        let F, g;
        if (i < 16) { F = (B & C) | (~B & D); g = i; }
        else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
        else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; }
        else { F = C ^ (B | ~D); g = (7 * i) % 16; }
        F = (F + A + MD5_K[i] + M[g]) >>> 0;
        const s = MD5_S[(i >> 4) * 4 + (i % 4)];
        A = D; D = C; C = B;
        B = (B + ((F << s) | (F >>> (32 - s)))) >>> 0;
      }
      a0 = (a0 + A) >>> 0; b0 = (b0 + B) >>> 0; c0 = (c0 + C) >>> 0; d0 = (d0 + D) >>> 0;
    }

    const out = new DataView(new ArrayBuffer(16));
    [a0, b0, c0, d0].forEach((v, i) => out.setUint32(i * 4, v, true));
    return toHex(new Uint8Array(out.buffer));
  }

  function toHex(bytes) {
    return Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
  }

  const HASH_FIELDS = { hashSha1: "SHA-1", hashSha256: "SHA-256", hashSha512: "SHA-512" };
  let hashRun = 0;
  let hashTimer = null;

  async function updateHashes() {
    const run = ++hashRun;
    const bytes = utf8.encode(inputEl.value);
    const upper = s => upperEl.checked ? s.toUpperCase() : s;
    $("hashMd5").value = upper(md5(bytes));

    for (const [id, algo] of Object.entries(HASH_FIELDS)) {
      let value;
      if (!crypto.subtle) value = "niedostępne — przeglądarka udostępnia SHA tylko przez https lub z pliku lokalnego";
      else value = upper(toHex(new Uint8Array(await crypto.subtle.digest(algo, bytes))));
      if (run !== hashRun) return; // w międzyczasie zmienił się tekst
      $(id).value = value;
    }
  }

  function scheduleHashes() {
    clearTimeout(hashTimer);
    hashTimer = setTimeout(updateHashes, 150);
  }

  /* ---------- zdarzenia ---------- */

  inputEl.addEventListener("input", () => {
    convert();
    scheduleHashes();
  });

  modeSwitchEl.addEventListener("click", e => {
    const b = e.target.closest("button[data-mode]");
    if (!b || b.dataset.mode === mode) return;
    setMode(b.dataset.mode);
    convert();
    saveSettings();
  });

  formatEl.addEventListener("change", () => {
    convert();
    saveSettings();
  });

  nonAsciiEl.addEventListener("change", () => {
    convert();
    saveSettings();
  });

  upperEl.addEventListener("change", () => {
    updateHashes();
    saveSettings();
  });

  async function copyFrom(button, text) {
    if (text) flashButton(button, await copyText(text) ? "Skopiowano" : "Błąd kopiowania");
  }

  $("encCopyBtn").addEventListener("click", e => copyFrom(e.currentTarget, outputEl.value));
  document.querySelectorAll(".hash-list [data-copy]").forEach(button => {
    button.addEventListener("click", () => copyFrom(button, $(button.dataset.copy).value));
  });

  $("encSwapBtn").addEventListener("click", () => {
    if (!outputEl.value) return;
    inputEl.value = outputEl.value;
    convert();
    updateHashes();
    inputEl.focus();
  });

  $("encClearBtn").addEventListener("click", () => {
    inputEl.value = "";
    convert();
    updateHashes();
    inputEl.focus();
  });

  loadSettings();
  convert();
  updateHashes();
})();
