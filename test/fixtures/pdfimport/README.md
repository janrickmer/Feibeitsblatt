# Testdateien für den PDF-Import (test/unit/pdfimport.test.mjs)

Inhalt frei erfunden. Erzeugt mit `python3 make-fixtures.py` (reportlab 5.0.1, Pillow 12.3.0, pikepdf 10.18.3/qpdf, pypdf 6.17.0) – nur zum Erzeugen; die Tests brauchen kein Python.

- `rl-zwei-seiten.pdf` – reportlab: klassische Querverweis-Tabelle, Inhalte mit `[/ASCII85Decode /FlateDecode]`, Helvetica, eingebettete TrueType-Schrift (Bitstream Vera, Teilmenge mit ToUnicode), ein Bild; Seite 2 mit `/Rotate 90` und `/CropBox`.
- `qpdf-objstm-linear.pdf` – dieselbe Datei über pikepdf/qpdf: Objekt-Streams, Querverweis-Streams mit PNG-Prädiktor, linearisiert.
- `pypdf-nachtrag.pdf` – `rl-zwei-seiten.pdf` mit einem Nachtrag von pypdf (incremental, als Querverweis-Stream mit `/Prev` auf die klassische Tabelle): Seite 1 gedreht, neue CropBox auf Seite 2.
