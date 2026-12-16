# Lista zmian

## v1.2

- Aktualizacje: lista zmian w banerze nowej wersji wyświetla się bez znaczników Markdown (gwiazdek, apostrofów wstecznych, znaków #).

## v1.1

**Nowe**
- **Podgląd** (wcześniej „Podgląd HTML”):
  - typ Markdown w stylu GitHuba, z synchronicznym przewijaniem tekstu i podglądu oraz listą „Kopiuj znacznik” z wzorami składni;
  - otoczka „Baseline (wydruk PDF)”, która odwzorowuje wydruki generowane przez Baseline;
  - pole „JS (z jQuery)” i konsola pod podglądem, jak w jsfiddle (jQuery 3.7.1, takie jak w Baseline);
  - tryb „Pełny widok”, przydatny np. przy szerokich tabelach.
- **Kodowanie:** kodowanie i dekodowanie ASCII.
- **CSV → SQL:** przycisk „IN (…)” w kroku 2, który kopiuje unikalne wartości kolumny jako listę do `WHERE … IN (…)`.
- **Pliki:** w Porównywarce, Formaterze i Podglądzie można wczytać plik albo upuścić go na pole, a wynik zapisać do pliku. Kodowanie (UTF-8, UTF-16, Windows-1250) rozpoznawane jest automatycznie, także w CSV → SQL.
- **Aktualizacje:** gdy pojawi się nowa wersja, nad nagłówkiem wyświetla się baner z linkiem do pobrania i listą zmian.

**Ulepszone**
- **Duże pliki:** Porównywarka obsługuje teksty liczące tysiące linii, a drzewo w Formaterze do 500 tys. linii. Duże tablice i powtarzające się elementy są grupowane po 100.
- **Nawigacja i wyszukiwanie:** w Formaterze i Porównywarce są przyciski „na początek / na koniec” i „poprzednie / następne”. Wyszukiwarka podświetla wszystkie trafienia i pokazuje licznik.
- **Praca offline:** formatowanie HTML, JavaScript, Markdown i SQL działa bez internetu, bo biblioteki są wbudowane w plik.

## v1.0

Siedem narzędzi w jednym pliku HTML. Wszystko działa lokalnie w przeglądarce, więc dane nie opuszczają komputera.

- **Porównywarka:** różnice w liniach (także obok siebie), słowach lub znakach, z nawigacją między nimi. Tryb XML ujednolica zapis, żeby widać było tylko różnice w danych.
- **Formater:** JSON, XML, SQL, JavaScript i HTML. Wynik można przeglądać jako zwijane drzewo z wyszukiwaniem i kopiowaniem ścieżki.
- **CSV → SQL:** skrypt dla SQL Server (CREATE TABLE + INSERT albo MERGE) z wyborem nazw, typów i rodzaju tabeli (`dbo`, `#`, `@`).
- **Podgląd:** HTML, szablony e-mail i wydruki Baseline renderowane na żywo, a także edycja Markdown z podglądem.
- **Numery testowe:** PESEL, NIP / VAT UE, REGON, IBAN, KRS, dowód osobisty i paszport, z poprawnymi sumami kontrolnymi.
- **Generator haseł:** długość, liczba haseł, rodzaje znaków i znaki wykluczone.
- **Kodowanie i hash:** Base64, Base64URL, encje HTML, MD5 i SHA-1/256/512.

Ustawienia są zapamiętywane. Do wyboru jasny i ciemny motyw oraz alternatywne style.
