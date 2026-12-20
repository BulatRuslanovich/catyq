"""Run with the path to the native reader. Requires reportlab."""

import json
import subprocess
import sys
import zipfile
from io import BytesIO

from reportlab.pdfgen.canvas import Canvas


def parse(data, profile=None):
    raw = json.dumps(profile or {}).encode() + b"\n" + data
    return json.loads(
        subprocess.run(
            [sys.argv[1], "parse"], input=raw, stdout=subprocess.PIPE, check=True, timeout=30
        ).stdout
    )


def document(n):
    buf = BytesIO()
    doc = Canvas(buf)
    for i in range(n):
        doc.drawString(30, 720, "19.12.2026 10:45 20.12.2026 -1.01 -1.01 Shop")
        doc.showPage()
    doc.save()
    return buf.getvalue()


assert len(parse(document(200), {"total_in": 0, "total_out": 20200})["Ok"]) == 200
assert "200" in parse(document(201))["Err"]
assert "20 МБ" in parse(b" " * (20 * 1024 * 1024 + 1))["Err"]
assert "20 МБ" not in parse(b"PK" + b" " * (20 * 1024 * 1024 - 2))["Err"]
for name, size in [("xl/vbaProject.bin", 1), ("xl/worksheets/sheet1.xml", 80_000_001)]:
    buf = BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr(name, b" " * size)
    assert "макрос" in parse(buf.getvalue())["Err"]
print("PASS PDF 200/201 pages, file size, XLSX expanded size and macro rejection")
