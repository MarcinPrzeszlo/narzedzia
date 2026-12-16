# Narzędzia

`narzedzia.html` to gotowy plik do używania i rozsyłania. Wszystko jest w nim wbudowane (także biblioteki Prettier, sql-formatter i marked), więc działa po prostu otwarty z dysku, bez internetu. Z sieci pobierane są tylko czcionki — bez internetu strona używa czcionek systemowych. **Nie edytuj go ręcznie**: jest generowany z katalogu `src/`.

## Praca nad kodem

1. Zmiany wprowadzaj w `src/`.
2. Podgląd zmian: otwórz `src/index.html` w przeglądarce. Działa bez budowania, bo CSS i JS ładują się jako osobne pliki.
3. Gotowy plik: uruchom `build.bat` (dwuklik) albo `python build.py`. Skrypt nadpisze `narzedzia.html`.

## Struktura `src/`

| Plik | Zawartość |
| --- | --- |
| `index.html` | szkielet strony: nagłówek, zakładki, znaczniki wszystkich paneli |
| `favicon.svg` | ikona karty (niebieski młotek i klucz z czarnym obrysem); w `index.html` wklejona jako `data:` w `<link rel="icon">` — po zmianie wklej ją tam ponownie |
| `css/wspolne.css` | kolory i motyw, nagłówek, zakładki, pola, przyciski, numery linii |
| `css/prosty.css` | styl „tryb prosty jak dupcenie” — nakładka na resztę, działa przy `<html data-style="prosty">` |
| `css/zeszyt.css` | styl „Zeszyt z donosami na współpracowników” (jasny: zeszyt, ciemny: tablica) — nakładka, działa przy `<html data-style="zeszyt">` |
| `css/<narzędzie>.css` | style konkretnego narzędzia (`generatory.css` = hasła i numery testowe) |
| `js/wspolne.js` | drobne funkcje dla wszystkich narzędzi: kopiowanie do schowka (`copyText()`), potwierdzenie na przycisku (`flashButton()`), odmiana liczebników (`plural()`), `escapeHtml()`; musi być dołączony jako pierwszy skrypt |
| `js/numery-linii.js` | numery linii dla każdego `<textarea data-line-numbers>` |
| `js/plik-do-pola.js` | wczytywanie pliku tekstowego do pola: przycisk „Wczytaj plik…” i upuszczanie pliku (`attachFileLoader()`, `readTextFile()`); w HTML wystarczy `<textarea data-file-drop data-file-accept="…" data-file-error="idBłędu">`. Kodowanie UTF-8 / UTF-16 / Windows-1250 rozpoznawane samo. Zapis do pliku: `attachFileSave()`, `saveTextFile()` — w Chrome / Edge okna wczytywania i zapisu startują w „Pobranych” i pamiętają wspólnie ostatni folder. Używany w porównywarce, podglądzie, formaterze i CSV → SQL |
| `js/prettier.*.js` | biblioteka [Prettier](https://prettier.io) 3.3.3 (MIT): rdzeń (`standalone`) i wtyczki `html`, `postcss`, `babel`, `estree`, `markdown` — formatowanie HTML, JavaScript i Markdown w podglądzie i formaterze. Nie edytuj — przy aktualizacji podmień wszystkie pliki z `cdn.jsdelivr.net/npm/prettier@<wersja>/` (`standalone.js`, `plugins/<nazwa>.js`) |
| `js/sql-formatter.min.js` | biblioteka [sql-formatter](https://github.com/sql-formatter-org/sql-formatter) 15.4.0 (MIT) — formatowanie zapytań SQL w formaterze. Nie edytuj — przy aktualizacji podmień cały plik |
| `js/marked.min.js` | biblioteka [marked](https://github.com/markedjs/marked) 12.0.2 (MIT) — zamiana Markdown na HTML w podglądzie; wbudowana w plik, więc działa bez internetu. Nie edytuj — przy aktualizacji podmień cały plik |
| `js/jquery.js` | biblioteka [jQuery](https://jquery.com) 3.7.1 (MIT), ta sama co w Baseline, opakowana w funkcję `jqueryForPreview()` — na stronie się nie uruchamia, podgląd HTML wstawia jej tekst do ramki dla pola „JS”. Przy aktualizacji podmień tylko środek funkcji |
| `js/xml.js` | wspólny kod XML formatera i porównywarki: parsowanie z czytelnym błędem (`xmlParse()`), formatowanie (`xmlFormat()`) i normalizacja jednego lub kilku dokumentów naraz (`xmlNormalize()`) |
| `js/drzewo-kodu.js` | podgląd kodu jako drzewo (`createCodeTree()`): numery linii, zwijanie według wcięć, kolorowanie XML/HTML/JSON, ścieżka klikniętej linii i grupy po 100 elementów (domyślnie zwinięte); na stronie są tylko wiersze widoczne w oknie, więc drzewo działa do 500 tys. linii; używany w formaterze |
| `js/wciecia.js` | Tab / Shift+Tab jako wcięcia, Enter z zachowaniem wcięcia i „inteligentne” Home / End w polach z kodem (`enableTabIndent()`), używane w podglądzie HTML i formaterze |
| `js/tsql.js` | warstwa T-SQL dla formatera (`formatTsql()`): dzieli skrypt na instrukcje i wcina bloki IF / BEGIN…END, zapytania przekazuje do sql-formattera |
| `js/zakladki.js` | przełącznik motywu, zakładki, `#adres` i ustawianie kursora |
| `js/aktualizacja.js` | raz dziennie sprawdza najnowszy release na GitHubie i pokazuje baner „Dostępna nowa wersja” (pobranie pliku, lista zmian, „Pomiń tę wersję”); bieżąca wersja i repozytorium w stałych `VERSION` i `REPO` na górze pliku |
| `js/<narzędzie>.js` | logika narzędzia; każde jest zamknięte we własnej funkcji `(function () { … })()` |

Pliki stylów (`prosty.css`, `zeszyt.css`) muszą być dołączone po wszystkich pozostałych CSS. Kolejność przełączania stylów ustala lista `STYLES` w `js/zakladki.js`.

Kolejność plików w `index.html` ma znaczenie. `numery-linii.js` musi być przed `zakladki.js`, bo zakładki ustawiają kursor w polu, które numery linii wcześniej opakowują.

## Nowe narzędzie

1. W `src/index.html` dodaj przycisk zakładki (`data-tool="nazwa"`, `aria-controls="panel-nazwa"`) i sekcję `<section role="tabpanel" id="panel-nazwa" hidden>`.
2. W `js/zakladki.js` dopisz nazwę do `TOOLS`. Jeśli kursor ma od razu trafiać do jakiegoś pola, dopisz je też do `FOCUS_FIELDS`.
3. Utwórz `css/nazwa.css` i `js/nazwa.js`, a następnie dołącz je w `index.html` razem z pozostałymi plikami: linie `<link …>` i `<script src=…>` muszą stać jedna pod drugą, bo `build.py` skleja tylko takie ciągłe bloki.
4. Uruchom `build.bat`. Skrypt ostrzega, jeśli w `css/` albo `js/` leży plik, którego `index.html` nie dołącza.

## Wydanie nowej wersji

1. W `src/js/aktualizacja.js` podnieś `VERSION` (np. `1.2`) i uruchom `build.bat`.
2. Na GitHubie utwórz release z tagiem `v1.2`, w opisie wklej listę zmian i załącz `narzedzia.html`.
3. U użytkowników baner pojawi się najpóźniej po dobie: tyle trwa zapamiętany wynik sprawdzenia.
