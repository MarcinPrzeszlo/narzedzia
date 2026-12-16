/* =====================================================================
   Wspólne: kopiowanie do schowka, potwierdzenie na przycisku, odmiana liczebników, escapowanie HTML
   ===================================================================== */

// Kopiuje tekst do schowka. Zwraca true / false. Gdy Clipboard API nie działa — zapas przez execCommand.
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (e) {
    // readonly: bez klawiatury na telefonie; u góry okna: strona nie przeskakuje przy select().
    const helper = Object.assign(document.createElement("textarea"), { value: text, readOnly: true });
    helper.style.cssText = "position:fixed;inset-block-start:0;opacity:0";
    document.body.append(helper);
    helper.select();
    try { return document.execCommand("copy"); } finally { helper.remove(); }
  }
}

// Jeden wspólny, niewidoczny obszar role="status": czytnik ekranu odczytuje wpisany tu tekst
// (sama zmiana napisu na przycisku nie zawsze jest odczytywana).
let announcer = null, lastAnnounced = "";

function announce(text) {
  if (!announcer) {
    announcer = document.createElement("div");
    announcer.setAttribute("role", "status");
    announcer.style.cssText = "position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap";
    document.body.append(announcer);
  }
  // Ten sam komunikat drugi raz z rzędu VoiceOver by pominął — twarda spacja go odróżnia (nie jest czytana).
  const message = text === lastAnnounced ? text + " " : text;
  lastAnnounced = message;
  announcer.textContent = "";
  requestAnimationFrame(() => { announcer.textContent = message; });
  clearTimeout(announcer._clear);
  announcer._clear = setTimeout(() => { announcer.textContent = ""; }, 3000);   // bez starego „Skopiowano” przy przeglądaniu strony
}

// Krótki napis na przycisku (np. „Skopiowano”), potem powrót do jego zwykłej etykiety.
function flashButton(button, text, ms = 1200) {
  const label = button.dataset.label || button.textContent;
  button.dataset.label = label;
  button.textContent = text;
  announce(text);
  clearTimeout(button._flash);
  button._flash = setTimeout(() => { button.textContent = label; }, ms);
}

// Odmiana: plural(n, "linia", "linie", "linii").
function plural(n, one, few, many) {
  if (n === 1) return one;
  const d = n % 10, dd = n % 100;
  return d >= 2 && d <= 4 && (dd < 12 || dd > 14) ? few : many;
}

function escapeHtml(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
