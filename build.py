"""Skleja src/ w jeden plik narzedzia.html.

Użycie:  python build.py

W src/index.html kolejne linie
    <link rel="stylesheet" href="css/....css">
stają się jednym blokiem <style>, a kolejne linie
    <script src="js/....js"></script>
jednym blokiem <script>. Pozostałe linie (np. czcionki z Google Fonts) zostają bez zmian.
"""
import io
import os
import re
import sys

ROOT = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(ROOT, "src")
OUTPUT = os.path.join(ROOT, "narzedzia.html")

CSS_LINE = re.compile(r'^<link rel="stylesheet" href="(css/[^"]+)">$')
JS_LINE = re.compile(r'^<script src="(js/[^"]+)"></script>$')
GENERATED_NOTE = "<!-- Plik wygenerowany z katalogu src/ przez build.py — nie edytuj go ręcznie, zmiany wprowadzaj w src/. -->"


def read(path):
    with io.open(path, encoding="utf-8") as f:
        return f.read()


def include(rel_path, used):
    path = os.path.join(SRC, rel_path)
    if not os.path.isfile(path):
        sys.exit(f"Błąd: src/index.html odwołuje się do brakującego pliku src/{rel_path}")
    used.add(os.path.normpath(path))
    text = read(path)
    if "</script" in text.lower() and rel_path.startswith("js/"):
        sys.exit(f"Błąd: src/{rel_path} zawiera „</script” — po wklejeniu zamknęłoby blok skryptu. Zapisz to jako \"<\\/script\".")
    # Plik bez końcowej nowej linii (np. „//# sourceMappingURL=…” w bibliotekach) zakomentowałby początek następnego.
    return text if text.endswith("\n") else text + "\n"


def indent(text):
    return "".join("  " + line if line.strip() else line for line in text.splitlines(keepends=True))


def build():
    lines = read(os.path.join(SRC, "index.html")).split("\n")
    used = set()
    out = []
    i = 0
    while i < len(lines):
        for pattern, open_tag, close_tag, transform in (
            (CSS_LINE, "<style>", "</style>", indent),
            (JS_LINE, "<script>", "</script>", lambda t: t),
        ):
            if pattern.match(lines[i]):
                parts = []
                while i < len(lines) and pattern.match(lines[i]):
                    parts.append(transform(include(pattern.match(lines[i]).group(1), used)))
                    i += 1
                out.append(open_tag + "\n" + "".join(parts) + close_tag)
                break
        else:
            out.append(lines[i])
            i += 1

    if out and out[0].lower().startswith("<!doctype"):
        out.insert(1, GENERATED_NOTE)

    with io.open(OUTPUT, "w", encoding="utf-8", newline="") as f:
        f.write("\n".join(out))

    # Pliki w src/css i src/js, których index.html nie używa — pewnie zapomniany wpis.
    for folder in ("css", "js"):
        for name in sorted(os.listdir(os.path.join(SRC, folder))):
            path = os.path.normpath(os.path.join(SRC, folder, name))
            if path not in used:
                print(f"Uwaga: src/{folder}/{name} nie jest dołączony w src/index.html")

    size = os.path.getsize(OUTPUT)
    print(f"Zapisano {os.path.relpath(OUTPUT, ROOT)} ({size / 1024:.0f} KB, {len(used)} plików z src/)")


if __name__ == "__main__":
    build()
