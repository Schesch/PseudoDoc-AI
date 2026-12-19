"""Ergänzt die gemeinsamen Layoutprüfungen um die übrigen sechs Windows-Ausgaben."""
from pathlib import Path
import subprocess
import sys
import xml.etree.ElementTree as et
from zipfile import ZipFile

output = Path(sys.argv[1])
fixtures = Path(__file__).resolve().parents[2] / "fixtures" / "business"
for name, control in [("invoice", "Materialprobe"), ("rotated", "Lieferung"), ("brief", "Lieferung")]:
    path = output / (name + ".pdf")
    text = subprocess.check_output(["pdftotext", path, "-"]).decode("utf-8")
    assert control in text and "Testini" not in text, name
    print(name, "PDF geprüft")


def word(path):
    with ZipFile(path) as archive:
        assert archive.testzip() is None
        parts = [archive.read(f) for f in archive.namelist() if f.endswith((".xml", ".rels"))]
        paragraphs = et.fromstring(archive.read("word/document.xml")).findall(".//{*}p")
        return b"".join(parts), ["".join(p.itertext()) for p in paragraphs]


for name in ["Strict", "Paket"]:
    data, lines = word(output / (name + ".docx"))
    assert b"Waldhain" not in data and "Waldhain" not in "".join(lines)
    assert "Lieferung" in lines and "consegna" in "".join(lines)
    print(name, "DOCX geprüft")

_, original = word(fixtures / "synthetic-roster.docx")
data, result = word(output / "roster.docx")
assert len(result) == len(original) and original[0] == result[0]
assert b"thaler-pichler@mail.example" not in data and b"Stefan Mair" not in data
assert "Beschaffungsrisiko" in "".join(result)
remaining = [name for name in original[1:49] if name in "".join(result)]
print("Teilnahmeliste, noch lesbare vollständige Namen", len(remaining), "von 48")
assert not remaining and all(line == "████" for line in result[1:49])
assert not any(name.encode() in data for name in original[1:49])
