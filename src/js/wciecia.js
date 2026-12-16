/* =====================================================================
   Wspólne: wcięcia Tab / Shift+Tab w polach z kodem (podgląd HTML, formater)
   enableTabIndent(pole, () => wartość listy „Wcięcie”: "2" | "4" | "tab").
   Tab wstawia wcięcie (przy zaznaczeniu kilku linii — wcina wszystkie),
   Shift+Tab je zmniejsza. Esc, a potem Tab — wyjście z pola klawiaturą.
   Enter przenosi wcięcie bieżącej linii do nowej (kursor nie wraca na początek).
   Home / End skaczą najpierw do tekstu (z pominięciem wcięcia / końcowych odstępów),
   drugie naciśnięcie — na sam początek / koniec linii.
   ===================================================================== */
function enableTabIndent(field, getSetting) {
  function unit() {
    const setting = getSetting();
    return setting === "tab" ? "\t" : " ".repeat(Number(setting));
  }

  // Wstawienie przez execCommand zachowuje historię Ctrl+Z; setRangeText jako zapas.
  function replaceRange(start, end, text) {
    field.setSelectionRange(start, end);
    if (!document.execCommand("insertText", false, text)) {
      field.setRangeText(text, start, end, "end");
      field.dispatchEvent(new Event("input", { bubbles: true }));
    }
  }

  function outdentLine(line) {
    if (line.startsWith("\t")) return line.slice(1);
    const setting = getSetting();
    const width = setting === "tab" ? 4 : Number(setting);
    const spaces = line.match(/^ */)[0].length;
    return line.slice(Math.min(spaces, width));
  }

  function handleTab(outdent) {
    const value = field.value;
    const start = field.selectionStart;
    const end = field.selectionEnd;
    const multiline = value.slice(start, end).includes("\n");

    if (!outdent && !multiline) {
      replaceRange(start, end, unit());
      return;
    }

    // Zakres pełnych linii objętych zaznaczeniem (linia, na której zaznaczenie tylko się kończy, nie wchodzi).
    const blockStart = value.lastIndexOf("\n", start - 1) + 1;
    let blockEnd = end > start && value[end - 1] === "\n" ? end - 1 : end;
    blockEnd = value.indexOf("\n", blockEnd);
    if (blockEnd === -1) blockEnd = value.length;

    const lines = value.slice(blockStart, blockEnd).split("\n");
    const changed = lines.map(line => outdent ? outdentLine(line) : (line ? unit() + line : line));
    const block = changed.join("\n");
    if (block === lines.join("\n")) return;

    replaceRange(blockStart, blockEnd, block);
    if (multiline) {
      field.setSelectionRange(blockStart, blockStart + block.length);
    } else {
      const pos = Math.max(blockStart, start - (lines[0].length - changed[0].length));
      field.setSelectionRange(pos, pos);
    }
  }

  // Enter: nowa linia z tym samym wcięciem (spacje/tabulatory z początku bieżącej linii,
  // ale nie więcej niż do kursora — Enter w środku wcięcia go nie powiela).
  function handleEnter() {
    const value = field.value;
    const start = field.selectionStart;
    const lineStart = value.lastIndexOf("\n", start - 1) + 1;
    const indent = value.slice(lineStart, start).match(/^[ \t]*/)[0];
    replaceRange(start, field.selectionEnd, "\n" + indent);
  }

  // Home / End: najpierw do tekstu (za wcięciem / przed końcowymi spacjami i tabulatorami),
  // kolejne naciśnięcie — na sam początek / koniec linii. Shift rozciąga zaznaczenie.
  function handleHomeEnd(toEnd, extend) {
    const value = field.value;
    const backward = field.selectionDirection === "backward";
    const anchor = backward ? field.selectionEnd : field.selectionStart;
    const focus = backward ? field.selectionStart : field.selectionEnd;

    const lineStart = value.lastIndexOf("\n", focus - 1) + 1;
    let lineEnd = value.indexOf("\n", focus);
    if (lineEnd === -1) lineEnd = value.length;
    const line = value.slice(lineStart, lineEnd);

    let target;
    if (toEnd) {
      const textEnd = lineStart + line.replace(/[ \t]+$/, "").length;
      target = focus === textEnd ? lineEnd : textEnd;
    } else {
      const textStart = lineStart + line.match(/^[ \t]*/)[0].length;
      target = focus === textStart ? lineStart : textStart;
    }

    if (!extend) {
      field.setSelectionRange(target, target);
    } else if (target < anchor) {
      field.setSelectionRange(target, anchor, "backward");
    } else {
      field.setSelectionRange(anchor, target, "forward");
    }
  }

  let tabLeavesField = false;

  field.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      tabLeavesField = true;
      return;
    }
    if (e.key === "Tab" && !e.ctrlKey && !e.altKey && !e.metaKey && !tabLeavesField) {
      e.preventDefault();
      handleTab(e.shiftKey);
    }
    if (e.key === "Enter" && !e.defaultPrevented && !e.isComposing &&
        !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey) {
      e.preventDefault();
      handleEnter();
    }
    if ((e.key === "Home" || e.key === "End") && !e.ctrlKey && !e.altKey && !e.metaKey) {
      e.preventDefault();
      handleHomeEnd(e.key === "End", e.shiftKey);
    }
    tabLeavesField = false;
  });

  field.addEventListener("blur", () => { tabLeavesField = false; });
}
