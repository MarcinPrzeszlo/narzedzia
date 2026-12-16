/* =====================================================================
   Wspólne: wczytywanie pliku tekstowego do pola — przycisk „Wczytaj plik…” i upuszczanie pliku na pole.
   Użycie w HTML: <textarea data-file-drop data-file-accept=".json,.xml" data-file-error="idPolaBłędu">
     — przycisk pojawia się w nagłówku pola (.field-head), za etykietą.
   Użycie w kodzie: attachFileLoader(pole, { button, fileInput, onFile, onError, … }) — np. CSV → SQL,
     które samo decyduje, co zrobić z plikiem (duże dane poza polem, własna lista kodowań).
   Po wczytaniu pole dostaje zwykłe zdarzenie „input” (numery linii, liczniki, podgląd reagują jak
   przy wklejeniu) oraz „fileloaded” z { file, encoding } — np. podgląd przełącza typ po rozszerzeniu.
   ===================================================================== */
const FILE_LOAD_MAX_BYTES = 20 * 1024 * 1024;   // większe pliki mocno spowolniłyby zwykłe pole tekstowe
// Do tej długości wstawienie da się cofnąć Ctrl+Z (execCommand). Chrome wstawia tak dłuższy tekst
// bardzo wolno (44 KB ≈ 1,7 s, 390 KB — zawieszenie karty), więc większe pliki idą przez value.
const FILE_UNDO_MAX_CHARS = 10_000;

// Okna wyboru pliku (Chrome, Edge): wspólny identyfikator, więc wczytywanie i zapis pamiętają ten sam
// ostatnio użyty folder; za pierwszym razem startują w „Pobranych”. W innych przeglądarkach — zwykły
// wybór pliku i pobieranie (folder ustala przeglądarka).
const FILE_PICKER_ID = "bsl-tools-pliki";
const hasFilePickers = () => typeof window.showOpenFilePicker === "function" && typeof window.showSaveFilePicker === "function";

function pickerTypes(extensions, description) {
  const exts = extensions.filter(e => /^\.[\w-]+$/.test(e));
  return exts.length ? [{ description, accept: { "text/plain": exts } }] : undefined;
}

// Zapis tekstu do pliku (UTF-8). Zwraca nazwę zapisanego pliku albo null, gdy użytkownik anulował.
async function saveTextFile(text, suggestedName) {
  if (hasFilePickers()) {
    try {
      const ext = (/\.[^.]+$/.exec(suggestedName) || [""])[0];
      const handle = await window.showSaveFilePicker({
        id: FILE_PICKER_ID, startIn: "downloads", suggestedName, types: pickerTypes([ext], "Plik")
      });
      const writable = await handle.createWritable();
      await writable.write(text);
      await writable.close();
      return handle.name;
    } catch (e) {
      if (e.name === "AbortError") return null;   // anulowane okno zapisu
      if (e.name !== "SecurityError" && e.name !== "NotAllowedError") throw e;
      // okno niedostępne (np. zasady przeglądarki) — zwykłe pobieranie poniżej
    }
  }
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = suggestedName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return suggestedName;
}

// Przycisk „Zapisz…”: getText() — co zapisać (pusty tekst = komunikat), getName() — proponowana nazwa.
function attachFileSave(button, { getText, getName, emptyMessage = "Nie ma czego zapisać.", onError = () => {} }) {
  button.addEventListener("click", async () => {
    const text = getText();
    if (!text) { onError(emptyMessage); return; }
    try {
      const saved = await saveTextFile(text, getName());
      if (saved) flashButton(button, "Zapisano ✓", 1500);
    } catch (e) {
      onError("Nie udało się zapisać pliku.");
    }
  });
}

// Nazwa pliku z nową końcówką: „dane.json” + „.xml” → „dane.xml”.
function fileNameWithExt(name, ext) {
  return name.replace(/\.[^.\/]*$/, "") + ext;
}

function formatFileSize(bytes) {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

// Odczyt pliku jako tekstu. encoding "auto": UTF-16 (po znaczniku BOM), UTF-8, a gdy plik nie jest poprawnym UTF-8 — Windows-1250
// (polskie pliki z Excela / Notatnika). Znacznik BOM na początku jest usuwany.
async function readTextFile(file, encoding = "auto") {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let used = encoding, text;
  if (encoding === "auto" && bytes[0] === 0xFF && bytes[1] === 0xFE) {
    // UTF-16 ze znacznikiem BOM — np. „Tekst Unicode” z Excela.
    text = new TextDecoder("utf-16le").decode(bytes);
    used = "UTF-16";
  } else if (encoding === "auto" && bytes[0] === 0xFE && bytes[1] === 0xFF) {
    text = new TextDecoder("utf-16be").decode(bytes);
    used = "UTF-16";
  } else if (encoding === "auto") {
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      used = "UTF-8";
    } catch (e) {
      text = new TextDecoder("windows-1250").decode(bytes);
      used = "Windows-1250";
    }
  } else {
    text = new TextDecoder(encoding).decode(bytes);
  }
  return { text: text.replace(/^﻿/, ""), encoding: used };
}

// Wstawia tekst do pola tak jak wklejenie: krótszy tekst przez execCommand (Ctrl+Z cofa),
// dłuższy przez value + zdarzenie „input”.
function putTextIntoField(field, text) {
  field.focus({ preventScroll: true });
  let done = false;
  if (text && text.length <= FILE_UNDO_MAX_CHARS) {
    field.select();
    done = document.execCommand("insertText", false, text);
  }
  if (!done) {
    field.value = text;
    field.dispatchEvent(new Event("input", { bubbles: true }));
  }
  field.setSelectionRange(0, 0);
  field.scrollTop = 0;
  field.scrollLeft = 0;
}

function attachFileLoader(field, options = {}) {
  const {
    button = null,          // istniejący przycisk; bez niego — tworzony w .field-head
    fileInput = null,       // istniejący <input type="file">; bez niego — tworzony ukryty
    accept = "",
    maxBytes = FILE_LOAD_MAX_BYTES,
    onFile = null,          // własna obsługa pliku (wtedy moduł tylko go dostarcza)
    onError = msg => { field.title = msg; }
  } = options;

  let btn = button;
  if (!btn) {
    btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn-mini";
    btn.textContent = "Wczytaj plik…";
    btn.title = "Wczytaj plik tekstowy do pola (można go też przeciągnąć na pole). Kodowanie UTF-8 albo Windows-1250 jest rozpoznawane samo.";
    const head = field.closest(".field")?.querySelector(".field-head");
    const label = head?.querySelector("label");
    if (label) label.after(btn);
    else if (head) head.prepend(btn);
  }

  let input = fileInput;
  if (!input) {
    input = document.createElement("input");
    input.type = "file";
    input.hidden = true;
    if (accept) input.accept = accept;
    btn.after(input);
  }

  async function load(file) {
    if (onFile) { onFile(file); return; }
    if (file.size > maxBytes) {
      onError(`Plik ma ${formatFileSize(file.size)}, a limit dla tego pola to ${formatFileSize(maxBytes)}.`);
      return;
    }
    try {
      const { text, encoding } = await readTextFile(file);
      putTextIntoField(field, text);
      field.dispatchEvent(new CustomEvent("fileloaded", { detail: { file, encoding } }));
      flashButton(btn, "Wczytano ✓", 1500);
    } catch (e) {
      onError("Nie udało się odczytać pliku.");
    }
  }

  // Chrome / Edge: okno wyboru z pamięcią folderu (wspólną z zapisem); inaczej zwykły <input type="file">.
  btn.addEventListener("click", async () => {
    if (!hasFilePickers()) { input.click(); return; }
    try {
      const [handle] = await window.showOpenFilePicker({
        id: FILE_PICKER_ID, startIn: "downloads",
        types: pickerTypes((accept || "").split(",").map(e => e.trim()), "Pliki tekstowe")
      });
      load(await handle.getFile());
    } catch (e) {
      if (e.name !== "AbortError") input.click();
    }
  });
  input.addEventListener("change", () => {
    if (input.files[0]) load(input.files[0]);
    input.value = "";   // ten sam plik można wczytać ponownie
  });

  // Upuszczanie: tylko pliki (przeciągnięty zaznaczony tekst działa jak zwykle). Pole podświetla się ramką.
  const hasFiles = e => e.dataTransfer && Array.from(e.dataTransfer.types || []).includes("Files");
  const frame = field.closest(".ln-wrap") || field;
  // Pole tylko do odczytu przyjmuje plik, jeśli ma własną obsługę (CSV → SQL: duże dane pokazane we fragmencie).
  const accepts = () => !field.readOnly || !!onFile;
  field.addEventListener("dragover", e => {
    if (!hasFiles(e) || !accepts()) return;
    e.preventDefault();
    frame.classList.add("file-over");
  });
  field.addEventListener("dragleave", () => frame.classList.remove("file-over"));
  field.addEventListener("drop", e => {
    frame.classList.remove("file-over");
    const file = e.dataTransfer && e.dataTransfer.files[0];
    if (!file || !accepts()) return;
    e.preventDefault();
    load(file);
  });

  return { open: () => input.click(), load };
}

// Pola oznaczone w HTML atrybutem data-file-drop.
document.querySelectorAll("textarea[data-file-drop]").forEach(field => {
  const errorEl = field.dataset.fileError ? document.getElementById(field.dataset.fileError) : null;
  attachFileLoader(field, {
    accept: field.dataset.fileAccept || "",
    onError: msg => {
      if (!errorEl) return;
      errorEl.textContent = msg;
      errorEl.hidden = false;   // np. w porównywarce pole błędu jest domyślnie ukryte
    }
  });
});
