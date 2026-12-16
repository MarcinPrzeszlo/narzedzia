/* =====================================================================
   Wspólne: warstwa T-SQL dla formatera
   sql-formatter nie rozumie proceduralnego T-SQL (DECLARE, IF, BEGIN…END bez średników),
   więc tutaj dzielimy skrypt na instrukcje i układamy bloki, a zapytania
   (SELECT, INSERT, UPDATE, DELETE, MERGE, WITH, CREATE TABLE/VIEW) formatuje sql-formatter.
   ===================================================================== */
const formatTsql = (function () {
  /* ---------- tokeny ---------- */

  function tokenize(text) {
    const tokens = [];
    let i = 0;
    const push = (type, end) => {
      tokens.push({ type, text: text.slice(i, end) });
      i = end;
    };
    while (i < text.length) {
      const c = text[i];
      const next = text[i + 1];
      if (/\s/.test(c)) {
        let j = i + 1;
        while (j < text.length && /\s/.test(text[j])) j++;
        push("ws", j);
      } else if (c === "-" && next === "-") {
        let j = text.indexOf("\n", i);
        if (j === -1) j = text.length;
        push("line-comment", j);
      } else if (c === "/" && next === "*") {
        const end = text.indexOf("*/", i + 2);
        push("block-comment", end === -1 ? text.length : end + 2);
      } else if (c === "'" || ((c === "N" || c === "n") && next === "'")) {
        let j = c === "'" ? i + 1 : i + 2;
        while (j < text.length) {
          if (text[j] === "'" && text[j + 1] === "'") j += 2;
          else if (text[j] === "'") break;
          else j++;
        }
        push("string", Math.min(j + 1, text.length));
      } else if (c === "[") {
        let j = i + 1;
        while (j < text.length) {
          if (text[j] === "]" && text[j + 1] === "]") j += 2;
          else if (text[j] === "]") break;
          else j++;
        }
        push("ident", Math.min(j + 1, text.length));
      } else if (c === '"') {
        const end = text.indexOf('"', i + 1);
        push("ident", end === -1 ? text.length : end + 1);
      } else if (/[\p{L}\p{N}_@#$]/u.test(c)) {
        let j = i + 1;
        while (j < text.length && /[\p{L}\p{N}_@#$]/u.test(text[j])) j++;
        push("word", j);
      } else {
        push("punct", i + 1);
      }
    }
    return tokens;
  }

  const isCode = t => t.type !== "ws" && t.type !== "line-comment" && t.type !== "block-comment";
  const upper = t => t && t.type === "word" ? t.text.toUpperCase() : (t ? t.text : "");

  /* ---------- podział na instrukcje ---------- */

  // Słowa, od których w T-SQL może zaczynać się nowa instrukcja (wszystkie zastrzeżone,
  // więc bez nawiasów [] nie mogą być nazwami kolumn).
  const STARTERS = new Set([
    "SELECT", "INSERT", "UPDATE", "DELETE", "MERGE", "WITH", "DECLARE", "SET", "IF", "ELSE",
    "BEGIN", "END", "WHILE", "RETURN", "EXEC", "EXECUTE", "PRINT", "RAISERROR", "THROW", "GO",
    "BREAK", "CONTINUE", "GOTO", "USE", "CREATE", "ALTER", "DROP", "TRUNCATE", "OPEN", "FETCH",
    "CLOSE", "DEALLOCATE", "COMMIT", "ROLLBACK", "SAVE", "WAITFOR"
  ]);
  const DML = new Set(["SELECT", "INSERT", "UPDATE", "DELETE", "MERGE"]);

  function splitStatements(tokens) {
    const statements = [];
    let cur = newStatement();
    let depth = 0;
    let caseDepth = 0;

    function newStatement() {
      // code: wszystkie tokeny kodu; top: słowa poza nawiasami (do reguł typu INSERT … SELECT)
      return { tokens: [], code: [], top: new Set() };
    }

    function nextCode(i, n = 1) {
      for (let j = i + 1; j < tokens.length; j++) {
        if (isCode(tokens[j]) && --n === 0) return tokens[j];
      }
      return null;
    }

    // Czy WITH zaczyna CTE: WITH nazwa AS ( …  albo  WITH nazwa (kolumny) AS ( …
    function startsCte(i) {
      const name = nextCode(i, 1);
      if (!name || (name.type !== "word" && name.type !== "ident")) return false;
      const after = nextCode(i, 2);
      if (upper(after) === "AS") return nextCode(i, 3) && nextCode(i, 3).text === "(";
      if (after && after.text === "(") {
        let d = 0;
        for (let j = tokens.indexOf(after); j < tokens.length; j++) {
          if (tokens[j].text === "(") d++;
          else if (tokens[j].text === ")" && --d === 0) return upper(nextCode(j, 1)) === "AS";
        }
      }
      return false;
    }

    function isBoundary(word, i) {
      const code = cur.code;
      if (!code.length) return false;
      const head = upper(code[0]);
      const prev = upper(code[code.length - 1]);
      const words = cur.top;

      // INSERT (także po CTE) czeka na swoje źródło: SELECT / VALUES / EXEC / DEFAULT VALUES.
      const insertPending = words.has("INSERT") && !["SELECT", "VALUES", "EXEC", "EXECUTE", "DEFAULT"].some(w => words.has(w));

      if (prev === ".") return false;
      if ((word === "END" || word === "ELSE") && caseDepth > 0) return false;
      if (prev === ";") return true;

      switch (word) {
        case "ELSE":
        case "END":
        case "BEGIN":
          return true;
        case "IF":
          if (head === "ELSE" && code.length === 1) return false;  // ELSE IF w jednej linii
          return head !== "DROP" && head !== "ALTER" && head !== "CREATE";  // DROP TABLE IF EXISTS
        case "SELECT":
          if (["UNION", "ALL", "EXCEPT", "INTERSECT", "FOR", "AS"].includes(prev)) return false;
          if (insertPending) return false;
          if (head === "WITH" && ![...DML].some(w => words.has(w))) return false;
          return true;
        case "INSERT":
        case "UPDATE":
        case "DELETE":
        case "MERGE":
          if (["THEN", ",", "ON", "FOR", "AFTER", "OF", "INSTEAD", "OR"].includes(prev)) return false;
          if (head === "MERGE") return false;  // akcje WHEN … THEN; MERGE kończy się średnikiem
          if (head === "WITH" && ![...DML].some(w => words.has(w))) return false;
          return true;
        case "SET":
          if (head === "UPDATE" || head === "MERGE" || head === "ALTER") return false;
          if (prev === "DELETE" || prev === "UPDATE") return false;  // ON DELETE SET NULL
          return true;
        case "EXEC":
        case "EXECUTE":
          if (prev === "WITH") return false;  // WITH EXECUTE AS
          if (insertPending) return false;
          return true;
        case "WITH":
          return startsCte(i);
        case "FETCH":
          return head !== "SELECT" && head !== "WITH";  // OFFSET … FETCH NEXT
        case "DROP":
        case "CREATE":
          return head !== "ALTER";
        case "GO": {
          const before = tokens[i - 1], after = tokens[i + 1];
          return (!before || before.text.includes("\n")) && (!after || after.text.includes("\n"));
        }
        default:
          return true;
      }
    }

    // Wszystko od pierwszego entera po ostatnim kodzie (puste linie, komentarze w osobnych
    // liniach) należy do następnej instrukcji; komentarz w tej samej linii co kod zostaje.
    function moveTrailingComments(next) {
      let lastCode = -1;
      cur.tokens.forEach((t, k) => { if (isCode(t)) lastCode = k; });
      for (let k = lastCode + 1; k < cur.tokens.length; k++) {
        const t = cur.tokens[k];
        if (t.type === "ws" && t.text.includes("\n")) {
          next.tokens.push(...cur.tokens.splice(k));
          return;
        }
      }
    }

    tokens.forEach((t, i) => {
      if (t.type === "word" && depth === 0) {
        const word = t.text.toUpperCase();
        if (STARTERS.has(word) && isBoundary(word, i)) {
          const next = newStatement();
          moveTrailingComments(next);
          statements.push(cur);
          cur = next;
        }
        if (word === "CASE") caseDepth++;
        else if (word === "END" && caseDepth > 0) caseDepth--;
      } else if (t.type === "word") {
        const word = t.text.toUpperCase();
        if (word === "CASE") caseDepth++;
        else if (word === "END" && caseDepth > 0) caseDepth--;
      }
      if (t.text === "(") depth++;
      else if (t.text === ")" && depth > 0) depth--;
      cur.tokens.push(t);
      if (isCode(t)) cur.code.push(t);
      if (t.type === "word" && depth === 0) cur.top.add(t.text.toUpperCase());
    });
    statements.push(cur);
    return statements.filter(s => s.tokens.some(t => t.type !== "ws"));
  }

  /* ---------- składanie wyniku ---------- */

  // Słowa kluczowe, którym zmieniamy wielkość liter w instrukcjach składanych przez tę warstwę.
  const KEYWORDS = new Set([
    "ADD", "ALL", "ALTER", "AND", "ANY", "AS", "ASC", "BEGIN", "BETWEEN", "BREAK", "BY", "CASE",
    "CATCH", "CLOSE", "COMMIT", "CONTINUE", "CREATE", "CURSOR", "DEALLOCATE", "DECLARE", "DEFAULT",
    "DELETE", "DESC", "DISTINCT", "DROP", "ELSE", "END", "EXEC", "EXECUTE", "EXISTS", "FETCH", "FOR",
    "FROM", "FUNCTION", "GO", "GOTO", "IF", "IN", "INSERT", "INTO", "IS", "LIKE", "MERGE", "NEXT",
    "NOCOUNT", "NOT", "NULL", "OFF", "ON", "OPEN", "OR", "OUTPUT", "PRINT", "PROC", "PROCEDURE",
    "RAISERROR", "RETURN", "RETURNS", "ROLLBACK", "SAVE", "SELECT", "SET", "TABLE", "THEN", "THROW",
    "TRAN", "TRANSACTION", "TRIGGER", "TRUNCATE", "TRY", "UPDATE", "USE", "VALUES", "VIEW", "WAITFOR",
    "WHEN", "WHERE", "WHILE", "WITH", "XACT_ABORT"
  ]);

  function applyCase(word, keywordCase) {
    if (keywordCase === "preserve" || !KEYWORDS.has(word.toUpperCase())) return word;
    return keywordCase === "lower" ? word.toLowerCase() : word.toUpperCase();
  }

  // Instrukcja „prosta”: spacje zbite do jednej, układ autora zostaje; po komentarzu „--” nowa linia.
  function collapse(tokens, keywordCase, continuation) {
    const lines = [];
    let line = "";
    let space = false;
    let afterLineComment = false;
    let prev = null;
    tokens.forEach(t => {
      if (t.type === "ws") {
        space = line !== "";
        return;
      }
      if (afterLineComment) {
        lines.push(line.trimEnd());
        line = continuation;
        space = false;
        afterLineComment = false;
      }
      if (space && ![";", ",", ")"].includes(t.text)) line += " ";
      space = false;
      // Po kropce to nazwa obiektu/kolumny (dbo.Proc, t.Key), nie słowo kluczowe.
      line += t.type === "word" && !(prev && prev.text === ".") ? applyCase(t.text, keywordCase) : t.text;
      if (t.type === "line-comment") afterLineComment = true;
      prev = t;
    });
    if (line.trim()) lines.push(line.trimEnd());
    return lines;
  }

  function leadingComments(stmt) {
    const comments = [];
    let blankBefore = false;
    let k = 0;
    for (; k < stmt.tokens.length && !isCode(stmt.tokens[k]); k++) {
      const t = stmt.tokens[k];
      if (t.type === "ws") {
        if ((t.text.match(/\n/g) || []).length >= 2) {
          if (comments.length) comments[comments.length - 1].blankAfter = true;
          else blankBefore = true;
        }
      } else {
        comments.push({ text: t.text.trimEnd(), blankAfter: false });
      }
    }
    return { comments, blankBefore, body: stmt.tokens.slice(k) };
  }

  function statementKind(code) {
    const head = upper(code[0]);
    const second = upper(code[1]);
    if (head === "BEGIN" && !["TRAN", "TRANSACTION", "DISTRIBUTED", "DIALOG", "CONVERSATION"].includes(second)) {
      return { kind: "block-open", tryCatch: second === "TRY" || second === "CATCH" };
    }
    if (head === "END" && second !== "CONVERSATION") return { kind: "block-close" };
    if (head === "IF" || head === "WHILE") return { kind: "control" };
    if (head === "ELSE") return { kind: "else" };
    if (head === "GO") return { kind: "go" };
    if (DML.has(head) || head === "WITH") return { kind: "query" };
    if ((head === "CREATE" || head === "ALTER") && ["TABLE", "VIEW", "INDEX", "UNIQUE", "CLUSTERED", "NONCLUSTERED"].includes(second)) {
      return { kind: "query" };
    }
    return { kind: "simple" };
  }

  return function formatTsql(text, options) {
    const unit = options.indent;
    const keywordCase = options.keywordCase;
    const statements = splitStatements(tokenize(text));
    const out = [];
    // Stos wcięć: "block" = BEGIN…END, "single" = IF/ELSE/WHILE czekające na jedną instrukcję.
    const stack = [];

    const pad = () => unit.repeat(stack.length);
    const closeSingles = () => { while (stack.length && stack[stack.length - 1] === "single") stack.pop(); };

    statements.forEach((stmt, index) => {
      const { comments, blankBefore, body } = leadingComments(stmt);
      const code = body.filter(isCode);
      if (!code.length) {
        comments.forEach(c => out.push(pad() + c.text));
        return;
      }
      const { kind } = statementKind(code);

      // Ustalenie poziomu przed wypisaniem.
      if (kind === "block-close") {
        while (stack.length && stack[stack.length - 1] !== "block") stack.pop();
        stack.pop();
      } else if (kind === "block-open" && stack[stack.length - 1] === "single") {
        stack.pop();  // BEGIN po IF/ELSE/WHILE stoi na poziomie IF
      } else if (kind === "go") {
        stack.length = 0;
      }

      if (index > 0 && (blankBefore || kind === "go") && out[out.length - 1] !== "") out.push("");
      comments.forEach(c => {
        out.push(pad() + c.text);
        if (c.blankAfter) out.push("");
      });

      let lines;
      if (kind === "query") {
        const source = body.map(t => t.text).join("").trim();
        try {
          lines = options.formatQuery(source).split("\n");
        } catch (e) {
          lines = collapse(body, keywordCase, unit);
        }
      } else {
        lines = collapse(body, keywordCase, unit);
      }
      lines.forEach(l => out.push(l ? pad() + l : ""));

      // Poziom po wypisaniu.
      if (kind === "block-open") stack.push("block");
      else if (kind === "control" || kind === "else") stack.push("single");
      else if (kind === "block-close") closeSingles();
      else if (kind === "go") out.push("");
      else closeSingles();
    });

    while (out.length && out[out.length - 1] === "") out.pop();
    return out.join("\n");
  };
})();
