"""Generate a synthetic document, independent of the bank's actual layout."""

from sys import argv

from reportlab.pdfgen.canvas import Canvas

doc = Canvas(argv[1])
for page in range(25):
    for line in range(40):
        doc.drawString(
            30, 790 - line * 18, f"19.12.2026 10:45 20.12.2026 -1.01 -1.01 Shop {40 * page + line}"
        )
    doc.showPage()
doc.save()
