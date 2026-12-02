# make-fixtures.py – erzeugt die drei Testdateien für test/unit/pdfimport.test.mjs (Inhalt frei erfunden).
# Nur zum Erzeugen: python3 make-fixtures.py (braucht reportlab, Pillow, pikepdf und pypdf); die Tests selbst brauchen kein Python.
#   rl-zwei-seiten.pdf        reportlab: klassische Querverweis-Tabelle, Inhalte mit [/ASCII85Decode /FlateDecode], Helvetica (nicht
#                             eingebettet), eingebettete TrueType-Schrift Vera (Teilmenge, FontFile2 + ToUnicode), ein Bild, Seite 2
#                             mit /Rotate 90 und /CropBox
#   qpdf-objstm-linear.pdf    dieselbe Datei über pikepdf (qpdf): Objekt-Streams, Querverweis-Streams mit PNG-Prädiktor, linearisiert
#   pypdf-nachtrag.pdf        rl-zwei-seiten.pdf mit einem Nachtrag (pypdf, incremental; als Querverweis-Stream mit /Prev): Seite 1
#                             gedreht, neue CropBox auf Seite 2
import io
import os

import pikepdf
from PIL import Image
from pypdf import PdfWriter
from pypdf.generic import RectangleObject
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

HERE = os.path.dirname(os.path.abspath(__file__))
pdfmetrics.registerFont(TTFont("Vera", "Vera.ttf"))   # liegt reportlab bei (Bitstream Vera, frei verwendbar)


def base():
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=A4, invariant=1)   # invariant: feste Zeitstempel und ID
    c.setTitle("Testdatei Wasserkreislauf")
    c.setFont("Helvetica-Bold", 20)
    c.drawString(72, 760, "Arbeitsblatt Wasserkreislauf")
    c.setFont("Helvetica", 12)
    c.drawString(72, 730, "Verdunstung, Kondensation und Niederschlag: Größe, Übung, Straße")
    c.setFillColorRGB(0.2, 0.5, 0.9)
    c.rect(72, 600, 200, 80, fill=1, stroke=0)
    img = Image.new("RGB", (48, 32))
    px = img.load()
    for x in range(48):
        for y in range(32):
            px[x, y] = (x * 5, y * 7, 128)
    c.drawImage(ImageReader(img), 300, 600, 96, 64)
    c.setFillColorRGB(0, 0, 0)
    c.setFont("Vera", 14)
    c.drawString(72, 560, "Eingebettete Schrift Vera: Wolke Regen Fluss")
    c.showPage()
    c.setPageRotation(90)   # reportlab schreibt dann eine MediaBox im Querformat (841.89 x 595.28)
    c.setCropBox((36, 36, 800, 560))
    c.setFont("Helvetica", 16)
    c.drawString(120, 450, "Seite zwei: Meer See Grundwasser")
    c.setFont("Vera", 12)
    c.drawString(120, 430, "Vera auf Seite zwei")
    c.setStrokeColorRGB(0.8, 0.1, 0.1)
    c.setLineWidth(3)
    c.line(120, 400, 650, 400)
    c.showPage()
    c.save()
    return buf.getvalue()


def main():
    raw = base()
    p1 = os.path.join(HERE, "rl-zwei-seiten.pdf")
    with open(p1, "wb") as f:
        f.write(raw)
    with pikepdf.open(io.BytesIO(raw)) as pdf:
        pdf.save(os.path.join(HERE, "qpdf-objstm-linear.pdf"), object_stream_mode=pikepdf.ObjectStreamMode.generate,
                 compress_streams=True, linearize=True, deterministic_id=True)
    w = PdfWriter(p1, incremental=True)
    w.pages[0].rotate(90)
    w.pages[1].cropbox = RectangleObject([100, 100, 700, 500])
    with open(os.path.join(HERE, "pypdf-nachtrag.pdf"), "wb") as f:
        w.write(f)


if __name__ == "__main__":
    main()
