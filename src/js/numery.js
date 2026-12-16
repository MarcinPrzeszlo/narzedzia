/* =====================================================================
   Generator numerów testowych
   ===================================================================== */
(function () {
  /* ---------- losowość ---------- */

  function randInt(max) {
    const array = new Uint32Array(1);
    crypto.getRandomValues(array);
    return array[0] % max;
  }

  function randDigits(count) {
    let out = "";
    for (let i = 0; i < count; i++) out += randInt(10);
    return out;
  }

  function pick(list) {
    return list[randInt(list.length)];
  }

  const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

  function randLetters(count) {
    let out = "";
    for (let i = 0; i < count; i++) out += LETTERS[randInt(26)];
    return out;
  }

  function charValue(ch) {
    return /[0-9]/.test(ch) ? Number(ch) : ch.charCodeAt(0) - 55;
  }

  function weightedSum(chars, weights) {
    let sum = 0;
    for (let i = 0; i < chars.length; i++) sum += charValue(chars[i]) * weights[i];
    return sum;
  }

  function groupBy4(text) {
    return text.replace(/(.{4})/g, "$1 ").trim();
  }

  /* ---------- generatory ---------- */

  function modString(digits, divisor) {
    let remainder = 0;
    for (const ch of digits) remainder = (remainder * 10 + Number(ch)) % divisor;
    return remainder;
  }

  function polishNip() {
    const weights = [6, 5, 7, 2, 3, 4, 5, 6, 7];
    while (true) {
      const base = String(1 + randInt(9)) + randDigits(8);
      const check = weightedSum(base, weights) % 11;
      if (check !== 10) return base + check;
    }
  }

  const VAT_GENERATORS = {
    PL: () => polishNip(),

    AT: () => {
      const base = String(1 + randInt(9)) + randDigits(6);
      let sum = 0;
      for (let i = 0; i < 7; i++) {
        const value = Number(base[i]);
        sum += i % 2 === 0 ? value : Math.floor(value * 2 / 10) + (value * 2) % 10;
      }
      return "U" + base + ((96 - sum) % 10);
    },

    BE: () => {
      const base = String(randInt(2)) + randDigits(7);
      const remainder = modString(base, 97);
      return base + String(97 - remainder).padStart(2, "0");
    },

    CZ: () => {
      const base = String(1 + randInt(8)) + randDigits(6);   // 8-cyfrowe DIČ firmy nie zaczyna się od 9
      const weights = [8, 7, 6, 5, 4, 3, 2];
      return base + (11 - (weightedSum(base, weights) % 11)) % 10;
    },

    DE: () => {
      const base = String(1 + randInt(9)) + randDigits(7);
      let product = 10;
      for (const ch of base) {
        let sum = (Number(ch) + product) % 10;
        if (sum === 0) sum = 10;
        product = (2 * sum) % 11;
      }
      return base + (11 - product) % 10;
    },

    DK: () => {
      const weights = [2, 7, 6, 5, 4, 3, 2];
      while (true) {
        const base = String(1 + randInt(9)) + randDigits(6);
        const check = (11 - (weightedSum(base, weights) % 11)) % 11;
        if (check !== 10) return base + check;
      }
    },

    FI: () => {
      const weights = [7, 9, 10, 5, 8, 4, 2];
      while (true) {
        const base = randDigits(7);
        const remainder = weightedSum(base, weights) % 11;
        if (remainder === 1) continue;
        return base + (remainder === 0 ? 0 : 11 - remainder);
      }
    },

    FR: () => {
      const sirenBase = String(1 + randInt(9)) + randDigits(7);
      const siren = sirenBase + luhnCheckDigit(sirenBase);
      const key = (12 + 3 * modString(siren, 97)) % 97;
      return String(key).padStart(2, "0") + siren;
    },

    IT: () => {
      const base = randDigits(7) + pick(["001", "002", "015", "058", "100"]);
      return base + luhnCheckDigit(base);
    },

    LU: () => {
      const base = randDigits(6);
      return base + String(modString(base, 89)).padStart(2, "0");
    },

    NL: () => {
      const weights = [9, 8, 7, 6, 5, 4, 3, 2];
      while (true) {
        const base = randDigits(8);
        const check = weightedSum(base, weights) % 11;
        if (check > 9) continue;
        return base + check + "B" + String(1 + randInt(99)).padStart(2, "0");
      }
    },

    PT: () => {
      const weights = [9, 8, 7, 6, 5, 4, 3, 2];
      const base = String(1 + randInt(9)) + randDigits(7);
      const remainder = weightedSum(base, weights) % 11;
      return base + (remainder < 2 ? 0 : 11 - remainder);
    },

    SE: () => {
      const base = randDigits(9);
      return base + luhnCheckDigit(base) + "01";
    },

    SK: () => {
      while (true) {
        // Trzecia cyfra słowackiego IČ DPH musi być jedną z 2, 3, 4, 7, 8, 9.
        const base = "2" + randDigits(1) + pick("234789") + randDigits(6);
        const check = (11 - modString(base + "0", 11)) % 11;
        if (check !== 10) return base + check;
      }
    }
  };

  const VAT_COUNTRIES = [
    { code: "PL", name: "Polska" },
    { code: "AT", name: "Austria" },
    { code: "BE", name: "Belgia" },
    { code: "CZ", name: "Czechy" },
    { code: "DK", name: "Dania" },
    { code: "FI", name: "Finlandia" },
    { code: "FR", name: "Francja" },
    { code: "NL", name: "Holandia" },
    { code: "LU", name: "Luksemburg" },
    { code: "DE", name: "Niemcy" },
    { code: "PT", name: "Portugalia" },
    { code: "SK", name: "Słowacja" },
    { code: "SE", name: "Szwecja" },
    { code: "IT", name: "Włochy" }
  ];

  function generateVat(code) {
    const country = VAT_GENERATORS[code] ? code : "PL";
    const national = VAT_GENERATORS[country]();

    if (country === "PL") {
      return { value: national, note: "z prefiksem VAT UE: PL" + national };
    }

    return { value: country + national, note: "numer krajowy: " + national };
  }

  function generateREGON() {
    const weights = [8, 9, 2, 3, 4, 5, 6, 7];
    const base = String(1 + randInt(9)) + randDigits(7);
    let check = weightedSum(base, weights) % 11;
    if (check === 10) check = 0;
    return { value: base + check };
  }

  function generatePESEL() {
    const year = 1940 + randInt(71);
    const month = 1 + randInt(12);
    const daysInMonth = new Date(year, month, 0).getDate();
    const day = 1 + randInt(daysInMonth);

    const encodedMonth = month + (year >= 2000 ? 20 : 0);
    const yy = String(year % 100).padStart(2, "0");
    const mm = String(encodedMonth).padStart(2, "0");
    const dd = String(day).padStart(2, "0");

    const serial = randDigits(4);
    const base = yy + mm + dd + serial;

    const weights = [1, 3, 7, 9, 1, 3, 7, 9, 1, 3];
    const check = (10 - (weightedSum(base, weights) % 10)) % 10;

    const sex = Number(serial[3]) % 2 === 0 ? "kobieta" : "mężczyzna";
    const date = `${dd}.${String(month).padStart(2, "0")}.${year}`;

    return { value: base + check, note: `data urodzenia ${date}, płeć: ${sex}` };
  }

  const BANK_CODES = [
    "10201026", "10501012", "11402004", "12402294", "16001462",
    "18801095", "19101048", "21301247", "24900005", "10901014"
  ];

  function mod97(digits) {
    let remainder = 0;
    for (const ch of digits) remainder = (remainder * 10 + Number(ch)) % 97;
    return remainder;
  }

  const IBAN_COUNTRIES = [
    { code: "PL", name: "Polska", parts: [["bank", 8], ["n", 16]] },
    { code: "AT", name: "Austria", parts: [["n", 16]] },
    { code: "BE", name: "Belgia", parts: [["be", 12]] },
    { code: "BG", name: "Bułgaria", parts: [["a", 4], ["n", 6], ["c", 8]] },
    { code: "HR", name: "Chorwacja", parts: [["n", 17]] },
    { code: "CY", name: "Cypr", parts: [["n", 8], ["c", 16]] },
    { code: "CZ", name: "Czechy", parts: [["n", 20]] },
    { code: "DK", name: "Dania", parts: [["n", 14]] },
    { code: "EE", name: "Estonia", parts: [["n", 16]] },
    { code: "FI", name: "Finlandia", parts: [["n", 14]] },
    { code: "FR", name: "Francja", parts: [["fr", 23]] },
    { code: "GR", name: "Grecja", parts: [["n", 7], ["c", 16]] },
    { code: "ES", name: "Hiszpania", parts: [["es", 20]] },
    { code: "NL", name: "Holandia", parts: [["a", 4], ["n", 10]] },
    { code: "IE", name: "Irlandia", parts: [["a", 4], ["n", 14]] },
    { code: "LT", name: "Litwa", parts: [["n", 16]] },
    { code: "LU", name: "Luksemburg", parts: [["n", 3], ["c", 13]] },
    { code: "LV", name: "Łotwa", parts: [["a", 4], ["c", 13]] },
    { code: "DE", name: "Niemcy", parts: [["n", 18]] },
    { code: "NO", name: "Norwegia", parts: [["no", 11]] },
    { code: "PT", name: "Portugalia", parts: [["n", 21]] },
    { code: "RO", name: "Rumunia", parts: [["a", 4], ["c", 16]] },
    { code: "SK", name: "Słowacja", parts: [["n", 20]] },
    { code: "SI", name: "Słowenia", parts: [["n", 15]] },
    { code: "CH", name: "Szwajcaria", parts: [["n", 5], ["c", 12]] },
    { code: "SE", name: "Szwecja", parts: [["n", 20]] },
    { code: "HU", name: "Węgry", parts: [["n", 24]] },
    { code: "GB", name: "Wielka Brytania", parts: [["a", 4], ["n", 14]] },
    { code: "IT", name: "Włochy", parts: [["it", 23]] }
  ];

  function randAlnum(count) {
    const alphabet = LETTERS + "0123456789";
    let out = "";
    for (let i = 0; i < count; i++) out += alphabet[randInt(alphabet.length)];
    return out;
  }

  function buildBban(parts) {
    let out = "";

    parts.forEach(([type, length]) => {
      if (type === "n") {
        out += randDigits(length);
      } else if (type === "a") {
        out += randLetters(length);
      } else if (type === "c") {
        out += randAlnum(length);
      } else if (type === "bank") {
        out += pick(BANK_CODES);
      } else if (type === "be") {
        // Pierwsze 3 cyfry to kod banku — tylko istniejące: 0xx BNP Paribas Fortis / Belfius, 3xx ING, 4xx KBC.
        const base = pick("034") + randDigits(9);
        const remainder = modString(base, 97);
        out += base + String(remainder === 0 ? 97 : remainder).padStart(2, "0");
      } else if (type === "es") {
        // bank + oddział, 2 cyfry kontrolne (dla „00” + bank + oddział i dla konta), konto
        const ccc = d => { const r = weightedSum(d, [1, 2, 4, 8, 5, 10, 9, 7, 3, 6]) % 11; return r < 2 ? r : 11 - r; };
        const bank = randDigits(8), account = randDigits(10);
        out += bank + ccc("00" + bank) + ccc(account) + account;
      } else if (type === "fr") {
        // bank, oddział, konto (same cyfry) i klucz RIB: całość podzielna przez 97
        const base = randDigits(21);
        out += base + String(97 - modString(base + "00", 97)).padStart(2, "0");
      } else if (type === "it") {
        // litera CIN liczona z ABI + CAB + konta (same cyfry)
        const odd = [1, 0, 5, 7, 9, 13, 15, 17, 19, 21];
        const base = randDigits(22);
        let sum = 0;
        for (let i = 0; i < base.length; i++) sum += i % 2 === 0 ? odd[base[i]] : Number(base[i]);
        out += LETTERS[sum % 26] + base;
      } else if (type === "no") {
        const weights = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
        while (true) {
          const base = randDigits(10);
          const check = (11 - (weightedSum(base, weights) % 11)) % 11;
          if (check !== 10) {
            out += base + check;
            break;
          }
        }
      }
    });

    return out;
  }

  function ibanCheckDigits(code, bban) {
    let numeric = "";
    for (const ch of bban + code + "00") {
      numeric += /[0-9]/.test(ch) ? ch : String(charValue(ch));
    }
    return String(98 - modString(numeric, 97)).padStart(2, "0");
  }

  function generateIBAN(code) {
    const spec = IBAN_COUNTRIES.find(c => c.code === code) || IBAN_COUNTRIES[0];
    const bban = buildBban(spec.parts);
    const cc = ibanCheckDigits(spec.code, bban);
    const iban = spec.code + cc + bban;

    const note = spec.code === "PL"
      ? "NRB: " + groupBy4(cc + bban)
      : "zapis z odstępami: " + groupBy4(iban);

    return { value: iban, note: note };
  }

  function generateNRB() {
    const bban = pick(BANK_CODES) + randDigits(16);
    const cc = String(98 - mod97(bban + "252100")).padStart(2, "0");
    const nrb = cc + bban;
    return { value: nrb, note: groupBy4(nrb) };
  }

  const VIN_CHARS = "ABCDEFGHJKLMNPRSTUVWXYZ0123456789";
  const VIN_VALUES = {
    A: 1, B: 2, C: 3, D: 4, E: 5, F: 6, G: 7, H: 8,
    J: 1, K: 2, L: 3, M: 4, N: 5, P: 7, R: 9,
    S: 2, T: 3, U: 4, V: 5, W: 6, X: 7, Y: 8, Z: 9
  };

  function generateVIN() {
    const chars = [];
    for (let i = 0; i < 17; i++) chars.push(VIN_CHARS[randInt(VIN_CHARS.length)]);
    chars[8] = "0";

    const weights = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2];
    let sum = 0;
    for (let i = 0; i < 17; i++) {
      const ch = chars[i];
      const value = /[0-9]/.test(ch) ? Number(ch) : VIN_VALUES[ch];
      sum += value * weights[i];
    }

    const remainder = sum % 11;
    chars[8] = remainder === 10 ? "X" : String(remainder);

    return { value: chars.join(""), note: "cyfra kontrolna na pozycji 9: " + chars[8] };
  }

  function generateIdCard() {
    const letters = randLetters(3);
    const digits = randDigits(5);
    const weights = [7, 3, 1, 7, 3, 1, 7, 3];
    const check = weightedSum(letters + digits, weights) % 10;
    return { value: letters + check + digits };
  }

  function generatePassport() {
    const letters = randLetters(2);
    const digits = randDigits(6);
    const weights = [7, 3, 1, 7, 3, 1, 7, 3];
    const check = weightedSum(letters + digits, weights) % 10;
    return { value: letters + check + digits, note: "zapis urzędowy: " + letters + " " + check + digits };
  }

  const CARD_TYPES = [
    { name: "Visa", prefixes: ["4"], length: 16 },
    { name: "Mastercard", prefixes: ["51", "52", "53", "54", "55", "2221", "2720"], length: 16 },
    { name: "American Express", prefixes: ["34", "37"], length: 15 }
  ];

  function luhnCheckDigit(partial) {
    let sum = 0;
    let double = true;
    for (let i = partial.length - 1; i >= 0; i--) {
      let n = Number(partial[i]);
      if (double) {
        n *= 2;
        if (n > 9) n -= 9;
      }
      double = !double;
      sum += n;
    }
    return (10 - (sum % 10)) % 10;
  }

  function generateCard() {
    const type = pick(CARD_TYPES);
    const prefix = pick(type.prefixes);
    const partial = prefix + randDigits(type.length - prefix.length - 1);
    const number = partial + luhnCheckDigit(partial);

    const now = new Date();
    const month = String(1 + randInt(12)).padStart(2, "0");
    const year = String((now.getFullYear() + 1 + randInt(4)) % 100).padStart(2, "0");

    return { value: number, note: `${type.name}, ważna do ${month}/${year}` };
  }

  function generateKRS() {
    return { value: randDigits(10) };
  }

  function generatePhone() {
    const mobilePrefixes = ["45", "50", "51", "53", "57", "60", "66", "69", "72", "73", "78", "79", "88"];
    const number = pick(mobilePrefixes) + randDigits(7);
    return {
      value: number,
      note: "z prefiksem: +48 " + number.slice(0, 3) + " " + number.slice(3, 6) + " " + number.slice(6)
    };
  }

  /* ---------- pola ---------- */

  const FIELDS = [
    {
      id: "nip",
      label: "NIP / numer VAT UE",
      generate: generateVat,
      options: VAT_COUNTRIES.map(c => ({ value: c.code, label: `${c.name} (${c.code})` }))
    },
    { id: "regon", label: "REGON (9 cyfr)", generate: generateREGON },
    { id: "pesel", label: "PESEL", generate: generatePESEL },
    {
      id: "iban",
      label: "IBAN",
      generate: generateIBAN,
      options: IBAN_COUNTRIES.map(c => ({ value: c.code, label: `${c.name} (${c.code})` }))
    },
    { id: "nrb", label: "NRB (26 cyfr, bez PL)", generate: generateNRB },
    { id: "vin", label: "VIN", generate: generateVIN },
    { id: "idcard", label: "Numer dowodu osobistego", generate: generateIdCard },
    { id: "passport", label: "Numer paszportu", generate: generatePassport },
    { id: "card", label: "Numer karty płatniczej", generate: generateCard },
    { id: "krs", label: "Numer KRS", generate: generateKRS },
    { id: "phone", label: "Numer telefonu (mobilny)", generate: generatePhone }
  ];

  const errorBox = document.getElementById("tnError");

  function showError(message) {
    errorBox.textContent = message;
  }

  function clearError() {
    errorBox.textContent = "";
  }

  async function copyWithFeedback(text, button) {
    if (await copyText(text)) {
      flashButton(button, "Skopiowano");
      clearError();
    } else {
      showError("Nie udało się skopiować do schowka. Zaznacz tekst i użyj Ctrl+C.");
    }
  }

  function renderFields() {
    const container = document.getElementById("fields");
    container.replaceChildren();

    FIELDS.forEach(field => {
      const row = document.createElement("div");
      row.className = "gen-field";

      const label = document.createElement("label");
      label.textContent = field.label;
      label.setAttribute("for", "input-" + field.id);

      const wrapper = document.createElement("div");
      wrapper.className = "gen-value";

      const input = document.createElement("input");
      input.id = "input-" + field.id;
      input.type = "text";
      input.className = "mono";
      input.readOnly = true;

      const copyButton = document.createElement("button");
      copyButton.type = "button";
      copyButton.className = "btn-mini";
      copyButton.textContent = "Kopiuj";
      copyButton.onclick = () => copyWithFeedback(input.value, copyButton);

      const regenButton = document.createElement("button");
      regenButton.type = "button";
      regenButton.className = "btn-mini";
      regenButton.textContent = "Losuj";
      regenButton.onclick = () => regenerateField(field.id);

      const note = document.createElement("div");
      note.className = "note";
      note.id = "note-" + field.id;

      if (field.options) {
        const select = document.createElement("select");
        select.id = "select-" + field.id;
        select.setAttribute("aria-label", field.label + " — kraj");

        field.options.forEach(option => {
          const element = document.createElement("option");
          element.value = option.value;
          element.textContent = option.label;
          select.appendChild(element);
        });

        select.onchange = () => regenerateField(field.id);
        wrapper.appendChild(select);
      }

      wrapper.appendChild(input);
      wrapper.appendChild(copyButton);
      wrapper.appendChild(regenButton);

      row.appendChild(label);
      row.appendChild(wrapper);
      row.appendChild(note);
      container.appendChild(row);
    });
  }

  function regenerateField(id) {
    const field = FIELDS.find(f => f.id === id);
    const select = document.getElementById("select-" + id);
    const result = field.generate(select ? select.value : undefined);
    document.getElementById("input-" + id).value = result.value;
    document.getElementById("note-" + id).textContent = result.note || "";
    clearError();
  }

  function regenerateAll() {
    FIELDS.forEach(field => regenerateField(field.id));
  }

  function currentSet() {
    return FIELDS.map(field => {
      const select = document.getElementById("select-" + field.id);
      return {
        label: field.label,
        value: document.getElementById("input-" + field.id).value,
        note: document.getElementById("note-" + field.id).textContent,
        option: select ? select.value : null
      };
    });
  }

  function setAsText(items) {
    return items.map(item => `${item.label}: ${item.value}`).join("\n");
  }

  function copyAll(button) {
    copyWithFeedback(setAsText(currentSet()), button);
  }

  /* ---------- historia ---------- */

  const STORAGE_KEY = "generator-numerow-historia-v1";

  function storageAvailable() {
    try {
      localStorage.setItem("__test__", "1");
      localStorage.removeItem("__test__");
      return true;
    } catch (err) {
      return false;
    }
  }

  const canStore = storageAvailable();

  if (!canStore) {
    document.getElementById("storageWarning").hidden = false;
  }

  let history = [];

  // Wpis z pliku lub pamięci przeglądarki — bez listy pozycji wywróciłby renderHistory przy każdym otwarciu.
  const validEntry = e => e && typeof e === "object" && Array.isArray(e.items);

  function loadHistory() {
    if (!canStore) return;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      history = raw ? JSON.parse(raw) : [];
      history = Array.isArray(history) ? history.filter(validEntry) : [];
    } catch (err) {
      history = [];
      showError("Historia w pamięci przeglądarki jest uszkodzona i została pominięta.");
    }
  }

  function persistHistory() {
    if (!canStore) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(history));
    } catch (err) {
      showError("Nie udało się zapisać historii. Pamięć przeglądarki jest pełna albo zablokowana.");
    }
  }

  function formatDate(iso) {
    const d = new Date(iso);
    const pad = n => String(n).padStart(2, "0");
    return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function saveCurrentSet() {
    const titleInput = document.getElementById("entryTitle");
    const title = titleInput.value.trim();

    if (!title) {
      showError("Podaj tytuł zestawu przed zapisem.");
      titleInput.focus();
      return;
    }

    history.unshift({
      id: Date.now() + "-" + randInt(100000),
      title: title,
      savedAt: new Date().toISOString(),
      items: currentSet()
    });

    persistHistory();
    renderHistory();
    titleInput.value = "";
    clearError();
  }

  function deleteEntry(id) {
    history = history.filter(entry => entry.id !== id);
    persistHistory();
    renderHistory();
  }

  function clearHistory() {
    if (!history.length) {
      showError("Historia jest już pusta.");
      return;
    }

    if (!confirm("Usunąć całą historię? Tej operacji nie można cofnąć.")) return;

    history = [];
    persistHistory();
    renderHistory();
    clearError();
  }

  function exportHistory() {
    if (!history.length) {
      showError("Nie ma czego eksportować.");
      return;
    }

    const stamp = new Date().toISOString().slice(0, 10);
    saveTextFile(JSON.stringify(history, null, 2), `historia-numerow-${stamp}.json`)
      .then(clearError, () => showError("Nie udało się zapisać pliku."));
  }

  function importHistory(fileInput) {
    const file = fileInput.files[0];
    if (!file) return;

    const reader = new FileReader();

    reader.onload = () => {
      try {
        const imported = JSON.parse(reader.result);
        if (!Array.isArray(imported)) throw new Error("zły format");

        const existingIds = new Set(history.map(e => e.id));
        const added = imported.filter(e => validEntry(e) && !existingIds.has(e.id));

        history = [...added, ...history].sort((a, b) => (b.savedAt || "").localeCompare(a.savedAt || ""));
        persistHistory();
        renderHistory();
        clearError();
      } catch (err) {
        showError("Plik nie zawiera poprawnej historii w formacie JSON.");
      }

      fileInput.value = "";
    };

    reader.readAsText(file);
  }

  function renderHistory() {
    const container = document.getElementById("history");
    container.replaceChildren();

    if (!history.length) {
      const empty = document.createElement("p");
      empty.className = "hint";
      empty.textContent = "Nic tu jeszcze nie ma. Nadaj tytuł i zapisz aktualny zestaw, żeby wrócić do niego później.";
      container.appendChild(empty);
      return;
    }

    history.forEach(entry => {
      const box = document.createElement("div");
      box.className = "entry card";

      const head = document.createElement("div");
      head.className = "entry-head";

      const title = document.createElement("span");
      title.className = "entry-title";
      title.textContent = entry.title;

      const date = document.createElement("span");
      date.className = "entry-date";
      date.textContent = formatDate(entry.savedAt);

      head.appendChild(title);
      head.appendChild(date);

      const table = document.createElement("table");
      entry.items.forEach(item => {
        const tr = document.createElement("tr");
        const tdLabel = document.createElement("td");
        const tdValue = document.createElement("td");
        tdLabel.textContent = item.label;
        tdValue.textContent = item.value;
        tr.appendChild(tdLabel);
        tr.appendChild(tdValue);
        table.appendChild(tr);
      });

      const buttons = document.createElement("div");
      buttons.className = "entry-buttons";

      const copyButton = document.createElement("button");
      copyButton.type = "button";
      copyButton.className = "btn-mini";
      copyButton.textContent = "Kopiuj zestaw";
      copyButton.onclick = () => copyWithFeedback(setAsText(entry.items), copyButton);

      const restoreButton = document.createElement("button");
      restoreButton.type = "button";
      restoreButton.className = "btn-mini";
      restoreButton.textContent = "Wstaw do pól";
      restoreButton.onclick = () => {
        entry.items.forEach((item, index) => {
          const field = FIELDS.find(f => f.label === item.label) || FIELDS[index];
          if (!field) return;
          document.getElementById("input-" + field.id).value = item.value;
          document.getElementById("note-" + field.id).textContent = item.note || "";
          const select = document.getElementById("select-" + field.id);
          if (select && item.option) select.value = item.option;
        });
        clearError();
      };

      const deleteButton = document.createElement("button");
      deleteButton.type = "button";
      deleteButton.className = "btn-mini danger-link";
      deleteButton.textContent = "Usuń";
      deleteButton.onclick = () => deleteEntry(entry.id);

      buttons.appendChild(copyButton);
      buttons.appendChild(restoreButton);
      buttons.appendChild(deleteButton);

      box.appendChild(head);
      box.appendChild(table);
      box.appendChild(buttons);
      container.appendChild(box);
    });
  }

  /* ---------- start ---------- */

  const importFile = document.getElementById("importFile");

  document.getElementById("tnRegenAllBtn").addEventListener("click", regenerateAll);
  document.getElementById("tnCopyAllBtn").addEventListener("click", e => copyAll(e.currentTarget));
  document.getElementById("tnSaveBtn").addEventListener("click", saveCurrentSet);
  document.getElementById("tnExportBtn").addEventListener("click", exportHistory);
  document.getElementById("tnImportBtn").addEventListener("click", () => importFile.click());
  document.getElementById("tnClearHistoryBtn").addEventListener("click", clearHistory);
  importFile.addEventListener("change", () => importHistory(importFile));

  renderFields();
  regenerateAll();
  loadHistory();
  renderHistory();
})();

