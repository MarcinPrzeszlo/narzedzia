/* =====================================================================
   Wspólne: numery linii dla pól z atrybutem data-line-numbers
   ===================================================================== */
(function () {
  const valueProp = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value");
  const LN_MIN_DIGITS = 2;

  function attach(textarea) {
    const wrap = document.createElement("div");
    wrap.className = "ln-wrap";
    const gutter = document.createElement("div");
    gutter.className = "ln-gutter";
    gutter.setAttribute("aria-hidden", "true");
    const numbers = document.createElement("div");
    numbers.className = "ln-numbers";
    gutter.appendChild(numbers);

    textarea.parentNode.insertBefore(wrap, textarea);
    wrap.append(gutter, textarea);

    // Lustro do mierzenia wysokości zawiniętych linii (tylko gdy pole zawija tekst).
    let mirror = null;
    let lastText = null, lastWidth = -1;
    let frame = 0;

    function render() {
      frame = 0;
      const text = valueProp.get.call(textarea);
      const style = getComputedStyle(textarea);
      const wraps = style.whiteSpace !== "pre";
      const width = textarea.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      if (text === lastText && (!wraps || width === lastWidth)) return;
      if (wraps && width <= 0) return; // pole ukryte — przeliczymy po pokazaniu

      lastText = text;
      lastWidth = width;
      const lines = text.split("\n");
      let out;

      if (!wraps) {
        out = lines.map((_, i) => i + 1).join("\n");
      } else {
        if (!mirror) {
          mirror = document.createElement("div");
          mirror.className = "ln-mirror";
          wrap.appendChild(mirror);
        }
        mirror.style.font = style.font;
        mirror.style.lineHeight = style.lineHeight;
        mirror.style.tabSize = style.tabSize;
        mirror.style.width = width + "px";
        mirror.replaceChildren(...lines.map(line => {
          const div = document.createElement("div");
          div.textContent = line || " ";
          return div;
        }));
        const lineHeight = parseFloat(style.lineHeight);
        const parts = [];
        [...mirror.children].forEach((div, i) => {
          parts.push(String(i + 1));
          const rows = Math.max(1, Math.round(div.offsetHeight / lineHeight));
          for (let r = 1; r < rows; r++) parts.push("");
        });
        mirror.replaceChildren();
        out = parts.join("\n");
      }

      numbers.textContent = out;
      // Szerokość jak dla co najmniej 2 cyfr — puste pole i krótki tekst mają tę samą kolumnę,
      // a pisanie do 99 linii jej nie zmienia (tak samo liczy drzewo w js/drzewo-kodu.js).
      gutter.style.minWidth = `calc(${Math.max(LN_MIN_DIGITS, String(lines.length).length) + 1}ch + 18px)`;
      syncScroll();
    }

    function schedule() {
      if (!frame) frame = requestAnimationFrame(render);
    }

    function syncScroll() {
      numbers.style.transform = `translateY(${-textarea.scrollTop}px)`;
    }

    // Wartość ustawiana z kodu (wczytanie pliku, formatowanie, zamiana) też odświeża numery.
    Object.defineProperty(textarea, "value", {
      configurable: true,
      get() { return valueProp.get.call(this); },
      set(v) { valueProp.set.call(this, v); schedule(); }
    });

    textarea.addEventListener("input", schedule);
    textarea.addEventListener("scroll", syncScroll);
    new ResizeObserver(schedule).observe(textarea);
    schedule();
  }

  document.querySelectorAll("textarea[data-line-numbers]").forEach(attach);
})();

