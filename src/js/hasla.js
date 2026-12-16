/* =====================================================================
   Generator haseł
   ===================================================================== */
(function () {
  const SPECIAL_SETS = {
    "Baseline podstawowy": "!@#$%?^",
    "Bezpieczny podstawowy": "!@#$%*?-_",
    "Rozszerzony": "!@#$%^&*()_+-=[]{};:,.<>?",
    "Tylko lekkie znaki": "!#$%+-_",
    "Bez znaków problematycznych": "!#$%+-_?."
  };

  const AMBIGUOUS_CHARS = "0OoIl1";

  const LOWER = "abcdefghijklmnopqrstuvwxyz";
  const UPPER = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const DIGITS = "0123456789";

  const $ = id => document.getElementById(id);
  const specialSetSelect = $("pwSpecialSet");
  const errorBox = $("pwError");
  const results = $("pwResults");

  Object.keys(SPECIAL_SETS).forEach(name => {
    const option = document.createElement("option");
    option.value = name;
    option.textContent = `${name}  ${SPECIAL_SETS[name]}`;
    specialSetSelect.appendChild(option);
  });

  // Błąd ustawień wskazujący pola, które go powodują (dostają czerwoną obwódkę).
  function settingsError(message, ...fieldIds) {
    const err = new Error(message);
    err.fields = fieldIds;
    return err;
  }

  function cryptoRandomInt(max) {
    const array = new Uint32Array(1);
    crypto.getRandomValues(array);
    return array[0] % max;
  }

  function randomFrom(chars) {
    return chars[cryptoRandomInt(chars.length)];
  }

  function randomBetween(min, max) {
    return min + cryptoRandomInt(max - min + 1);
  }

  function removeChars(source, charsToRemove) {
    return [...source].filter(ch => !charsToRemove.includes(ch)).join("");
  }

  async function copyAllPasswords() {
    const passwords = [...results.querySelectorAll("input")]
      .map(input => input.value)
      .join("\n");

    if (!passwords) {
      errorBox.textContent = "Najpierw wygeneruj hasła.";
      return;
    }

    if (await copyText(passwords)) flashButton($("pwCopyAllBtn"), "Skopiowano");
    else errorBox.textContent = "Nie udało się skopiować do schowka.";
  }

  function shuffleAvoidingSameNeighbours(chars) {
    for (let attempt = 0; attempt < 300; attempt++) {
      const arr = [...chars];

      for (let i = arr.length - 1; i > 0; i--) {
        const j = cryptoRandomInt(i + 1);
        [arr[i], arr[j]] = [arr[j], arr[i]];
      }

      let ok = true;

      for (let i = 1; i < arr.length; i++) {
        if (arr[i] === arr[i - 1]) {
          ok = false;
          break;
        }
      }

      if (ok) {
        return arr.join("");
      }
    }

    return chars.join("");
  }

  function buildPool() {
    const caseMode = $("pwCaseMode").value;
    const skipAmbiguous = $("pwSkipAmbiguous").checked;
    const excludedChars = $("pwExcludedChars").value;

    let letters = "";

    if (caseMode === "lower") letters = LOWER;
    if (caseMode === "upper") letters = UPPER;
    if (caseMode === "mix") letters = LOWER + UPPER;

    let digits = DIGITS;
    let specials = SPECIAL_SETS[specialSetSelect.value];

    let charsToRemove = excludedChars;

    if (skipAmbiguous) {
      charsToRemove += AMBIGUOUS_CHARS;
    }

    letters = removeChars(letters, charsToRemove);
    digits = removeChars(digits, charsToRemove);
    specials = removeChars(specials, charsToRemove);

    return { letters, digits, specials };
  }

  function generateOnePassword() {
    const baseLength = Number($("pwLength").value);
    const variation = Number($("pwLengthVariation").value);

    const useSpecials = $("pwUseSpecials").checked;
    const specialMin = useSpecials ? Number($("pwSpecialMin").value) : 0;
    const specialMax = useSpecials ? Number($("pwSpecialMax").value) : 0;

    const useDigits = $("pwUseDigits").checked;
    const digitMin = useDigits ? Number($("pwDigitMin").value) : 0;
    const digitMax = useDigits ? Number($("pwDigitMax").value) : 0;

    const minLength = Math.max(4, baseLength - variation);
    const maxLength = baseLength + variation;
    const length = randomBetween(minLength, maxLength);

    const { letters, digits, specials } = buildPool();

    if (!letters.length) {
      throw settingsError("Brak dostępnych liter po zastosowaniu wykluczeń.", "pwExcludedChars", "pwCaseMode");
    }

    if (useDigits && !digits.length) {
      throw settingsError("Brak dostępnych cyfr po zastosowaniu wykluczeń.", "pwExcludedChars");
    }

    if (useSpecials && !specials.length) {
      throw settingsError("Brak dostępnych znaków specjalnych po zastosowaniu wykluczeń.", "pwExcludedChars", "pwSpecialSet");
    }

    if (specialMin > specialMax) {
      throw settingsError("Minimalna liczba znaków specjalnych nie może być większa niż maksymalna.", "pwSpecialMin", "pwSpecialMax");
    }

    if (digitMin > digitMax) {
      throw settingsError("Minimalna liczba cyfr nie może być większa niż maksymalna.", "pwDigitMin", "pwDigitMax");
    }

    // Sprawdzamy najgorszy przypadek, żeby błąd nie zależał od losowania.
    if (specialMax + digitMax > minLength) {
      throw settingsError(
        `Do ${specialMax + digitMax} znaków specjalnych i cyfr nie zmieści się w haśle o długości ${minLength}. Zmniejsz maksima albo wydłuż hasło.`,
        "pwLength", "pwLengthVariation", ...(useSpecials ? ["pwSpecialMax"] : []), ...(useDigits ? ["pwDigitMax"] : []));
    }

    const specialCount = randomBetween(specialMin, specialMax);
    const digitCount = randomBetween(digitMin, digitMax);

    const chars = [];

    for (let i = 0; i < specialCount; i++) {
      chars.push(randomFrom(specials));
    }

    for (let i = 0; i < digitCount; i++) {
      chars.push(randomFrom(digits));
    }

    while (chars.length < length) {
      chars.push(randomFrom(letters));
    }

    return shuffleAvoidingSameNeighbours(chars);
  }

  function generatePasswords() {
    errorBox.textContent = "";
    results.replaceChildren();
    document.querySelectorAll("#panel-hasla .is-invalid").forEach(el => el.classList.remove("is-invalid"));

    try {
      const count = Math.min(100, Math.max(1, Number($("pwCount").value) || 1));

      // Dwie kolumny złożone z dziesiątek. Pierwsza dostaje pierwszą połowę dziesiątek
      // (zaokrągloną w górę), druga resztę — numeracja idzie po kolei z góry na dół:
      // 31 haseł → 1–20 | 21–31, 20 haseł → 1–10 | 11–20.
      const blockCount = Math.ceil(count / 10);
      const leftBlocks = Math.ceil(blockCount / 2);
      const columns = [document.createElement("div"), document.createElement("div")];
      columns.forEach(col => { col.className = "pw-col"; results.appendChild(col); });
      let block = null;

      for (let i = 0; i < count; i++) {
        const password = generateOnePassword();

        if (i % 10 === 0) {
          block = document.createElement("div");
          block.className = "pw-block";
          columns[Math.floor(i / 10) < leftBlocks ? 0 : 1].appendChild(block);
        }

        const wrapper = document.createElement("div");
        wrapper.className = "pw-item";

        const idx = document.createElement("span");
        idx.className = "idx";
        idx.textContent = i + 1;

        const input = document.createElement("input");
        input.type = "text";
        input.className = "mono";
        input.value = password;
        input.readOnly = true;

        const button = document.createElement("button");
        button.type = "button";
        button.className = "btn-mini";
        button.textContent = "Kopiuj";
        button.onclick = async () => flashButton(button, await copyText(password) ? "Skopiowano" : "Błąd kopiowania");

        wrapper.appendChild(idx);
        wrapper.appendChild(input);
        wrapper.appendChild(button);
        block.appendChild(wrapper);
      }
    } catch (err) {
      results.replaceChildren();
      errorBox.textContent = err.message;
      (err.fields || []).forEach(id => $(id).classList.add("is-invalid"));
    }

    results.hidden = !results.children.length;
  }

  // Odznaczenie „Specjalne” / „Cyfry” wygasza i blokuje resztę wiersza.
  function refreshGroups() {
    [["pwUseSpecials", "pwSpecialFields"], ["pwUseDigits", "pwDigitFields"]].forEach(([checkId, fieldsId]) => {
      const on = $(checkId).checked;
      const fields = $(fieldsId);
      fields.classList.toggle("is-off", !on);
      fields.querySelectorAll("input, select").forEach(el => { el.disabled = !on; });
    });
  }

  // Po zmianie ustawień hasła losują się same (z krótką zwłoką, żeby nie losować przy każdej cyfrze).
  // Puste pole liczbowe w trakcie pisania wstrzymuje losowanie zamiast pokazywać błąd.
  let autoTimer = null;
  // Ustawienia: kontenery i rząd przycisków z liczbą haseł nad nimi.
  const settings = document.querySelectorAll("#panel-hasla .pw-run, #panel-hasla .pw-form");

  function scheduleGenerate() {
    clearTimeout(autoTimer);
    autoTimer = setTimeout(() => {
      const emptyNumber = [...document.querySelectorAll("#panel-hasla .pw-run input.num, #panel-hasla .pw-form input.num")].some(el => !el.disabled && el.value.trim() === "");
      if (!emptyNumber) generatePasswords();
    }, 250);
  }

  settings.forEach(el => {
    el.addEventListener("input", scheduleGenerate);
    el.addEventListener("change", (e) => {
      if (e.target.type === "checkbox") refreshGroups();
      scheduleGenerate();
    });
  });

  $("pwGenerateBtn").addEventListener("click", generatePasswords);
  $("pwCopyAllBtn").addEventListener("click", copyAllPasswords);

  refreshGroups();
  generatePasswords();
})();

