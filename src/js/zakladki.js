/* =====================================================================
   Wspólne: motyw i przełączanie narzędzi
   ===================================================================== */
(function () {
  const THEME_KEY = "narzedzia:theme";
  const STYLE_KEY = "narzedzia:style";
  const TOOL_KEY = "narzedzia:tool";
  const TOOLS = ["porownywacz", "hasla", "numery", "html", "csv", "formater", "kodowanie"];

  const themeToggleBtn = document.getElementById("themeToggle");

  // Logo w nagłówku bierze ikonę z <link rel="icon">, żeby była zapisana w pliku tylko raz.
  document.getElementById("logo").src = document.querySelector('link[rel="icon"]').href;
  const tabButtons = document.querySelectorAll('[role="tab"]');

  // Przycisk pokazuje bieżący motyw; podpowiedź mówi, na co przełączy kliknięcie.
  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    const dark = theme === "dark";
    themeToggleBtn.textContent = dark ? "🌙 ciemny" : "☀️ jasny";
    themeToggleBtn.title = `Przełącz na motyw ${dark ? "jasny" : "ciemny"}`;
  }

  themeToggleBtn.addEventListener("click", () => {
    const current = document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
    const next = current === "dark" ? "light" : "dark";
    applyTheme(next);
    // Motyw taki jak w systemie = powrót do „jak system” (wpis usunięty), żeby strona dalej podążała
    // za zmianami systemu, np. automatycznym ciemnym wieczorem. Zapisujemy tylko odstępstwo od systemu.
    try {
      localStorage.removeItem("porownywacz-tekstow:theme");   // dawny klucz — inaczej znów przypiąłby motyw
      if (next === systemTheme()) localStorage.removeItem(THEME_KEY);
      else localStorage.setItem(THEME_KEY, next);
    } catch (e) {}
  });

  const darkQuery = window.matchMedia("(prefers-color-scheme: dark)");
  const systemTheme = () => darkQuery.matches ? "dark" : "light";
  // Bez zapisanego wyboru motyw zmienia się razem z systemem, także przy otwartej stronie.
  darkQuery.addEventListener("change", () => {
    let stored = null;
    try { stored = localStorage.getItem(THEME_KEY) || localStorage.getItem("porownywacz-tekstow:theme"); } catch (e) {}
    if (stored !== "light" && stored !== "dark") applyTheme(systemTheme());
  });

  // Style po kolei: „ai slop” (domyślny, bez atrybutu) → prosty → zeszyt → …
  // css/prosty.css i css/zeszyt.css działają przy data-style="prosty" / "zeszyt".
  // Jak przy motywie, przycisk pokazuje bieżący styl, a podpowiedź — następny.
  const STYLES = [
    { id: "slop", label: "✨ slop", name: "ai slop" },
    { id: "prosty", label: "🔨 prosty", name: "tryb prosty jak dupcenie" },
    { id: "zeszyt", label: "📓 zeszyt", name: "Zeszyt z donosami na współpracowników" }
  ];
  const styleToggleBtn = document.getElementById("styleToggle");

  function currentStyle() {
    const attr = document.documentElement.getAttribute("data-style");
    return STYLES.some(s => s.id === attr) ? attr : "slop";
  }

  function applyStyle(style) {
    if (style === "slop") document.documentElement.removeAttribute("data-style");
    else document.documentElement.setAttribute("data-style", style);
    // Na przycisku krótka nazwa bieżącego stylu; w podpowiedzi pełna nazwa następnego.
    const index = STYLES.findIndex(s => s.id === style);
    const next = STYLES[(index + 1) % STYLES.length];
    styleToggleBtn.textContent = STYLES[index].label;
    styleToggleBtn.title = `Przełącz na styl: ${next.name}`;
  }

  styleToggleBtn.addEventListener("click", () => {
    const index = STYLES.findIndex(s => s.id === currentStyle());
    const next = STYLES[(index + 1) % STYLES.length].id;
    applyStyle(next);
    try { localStorage.setItem(STYLE_KEY, next); } catch (e) {}
  });

  applyStyle(currentStyle());

  // Pole, w którym ustawia się kursor po wejściu na zakładkę.
  const FOCUS_FIELDS = { porownywacz: "text1", html: "htmlInput", csv: "csvInput", formater: "fmtInput", kodowanie: "encInput" };

  function showTool(tool, focus) {
    if (!TOOLS.includes(tool)) tool = TOOLS[0];

    tabButtons.forEach(btn => {
      const active = btn.dataset.tool === tool;
      btn.setAttribute("aria-selected", active ? "true" : "false");
      btn.tabIndex = active ? 0 : -1;
      document.getElementById(btn.getAttribute("aria-controls")).hidden = !active;
      if (active && focus) btn.focus();
      // Tytuł karty zaczyna się od nazwy narzędzia — tylko ten początek widać na pasku zadań.
      if (active) document.title = `${btn.textContent.trim()} – BSL Tools`;
    });

    // Przy nawigacji strzałkami po zakładkach fokus zostaje na zakładce.
    const field = !focus && document.getElementById(FOCUS_FIELDS[tool]);
    if (field) field.focus();

    if (location.hash !== "#" + tool) history.replaceState(null, "", "#" + tool);
    try { localStorage.setItem(TOOL_KEY, tool); } catch (e) {}
  }

  tabButtons.forEach((btn, index) => {
    btn.addEventListener("click", () => showTool(btn.dataset.tool));
    btn.addEventListener("keydown", (e) => {
      let target = null;
      if (e.key === "ArrowRight") target = (index + 1) % tabButtons.length;
      if (e.key === "ArrowLeft") target = (index - 1 + tabButtons.length) % tabButtons.length;
      if (e.key === "Home") target = 0;
      if (e.key === "End") target = tabButtons.length - 1;
      if (target === null) return;
      e.preventDefault();
      showTool(tabButtons[target].dataset.tool, true);
    });
  });

  window.addEventListener("hashchange", () => showTool(location.hash.slice(1)));

  let initial = location.hash.slice(1);
  if (!TOOLS.includes(initial)) {
    try { initial = localStorage.getItem(TOOL_KEY); } catch (e) { initial = null; }
  }

  applyTheme(document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light");
  showTool(initial);
})();

