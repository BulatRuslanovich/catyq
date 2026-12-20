"""Generate a fictitious movement certificate for end-to-end import checks.
Requires reportlab and a Cyrillic font with the rouble sign.
"""

import sys
from pathlib import Path

from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen.canvas import Canvas


def generate(target, font, discrepancy=False):
    pdfmetrics.registerFont(TTFont("Bank", font))
    p = Canvas(str(target), pagesize=(595, 842))
    for i in range(2):
        p.setFont("Bank", 9)

        def row(y, *fields):
            for x, text in zip([56, 126, 199, 294, 389, 499], fields):
                if text:
                    p.drawString(x, 842 - y, text)

        row(30, "Дата и время", "Дата", "Сумма в валюте", "Сумма операции", "Описание", "Номер")
        row(41, "операции", "списания", "операции", "в валюте счета", "операции", "карты")
        if i == 0:
            row(55, "02.12.2026", "03.12.2026", "-2.00", "-412.35 ₽", "Супермаркет", "0000")
            row(66, "13:20", "04:00", "", "", "Тест")
        else:
            row(55, "04.12.2026", "04.12.2026", "+123.00", "+123.00 ₽", "Пополнение", "0000")
            row(66, "08:30", "08:30")
            row(91, "Пополнения:", "123,00 ₽")
            row(108, "Расходы:", "412,36 ₽" if discrepancy else "412,35 ₽")
        row(799, "Банк", "Страница " + str(i + 1))
        p.showPage()
    p.save()


def monthly(target, font, discrepancy=False):
    """Same two transactions as the certificate plus cashback and a second purchase."""
    pdfmetrics.registerFont(TTFont("Bank", font))
    p = Canvas(str(target), pagesize=(595, 842))

    def row(y, *fields):
        for x, text in zip([55, 135, 215, 400, 480], fields):
            if text:
                p.drawString(x, 842 - y, text)

    # Keep balance dates inside the first column with both DejaVu Sans and Arial.
    p.setFont("Bank", 6)
    row(40, "Баланс на 01.12.26", "", "1 000.00 ₽")
    row(60, "• Поступления", "", "123.00 ₽")
    row(80, "• Расходы", "", "- 824.70 ₽")
    row(100, "• Кэшбэк", "", "10.00 ₽")
    row(120, "Баланс на 31.12.26", "", "308.30 ₽")
    row(160, "Дата и время", "Дата", "", "Сумма", "Сумма")
    row(171, "операции", "обработки", "Описание", "операции", "в валюте счёта")
    row(200, "02.12.26", "03.12.26", "Супермаркет", "412.35 ₽", "412.35 ₽")
    row(211, "", "", "Тест")
    p.showPage()
    p.setFont("Bank", 6)
    row(42, "02.12.26", "03.12.26", "Супермаркет Тест", "412.35 ₽", "412.35 ₽")
    row(62, "04.12.26 08:30", "04.12.26", "Пополнение", "+123.00 ₽", "+123.00 ₽")
    row(82, "31.12.26", "31.12.26", "Кэшбэк", "+10.00 ₽", "+10.01 ₽" if discrepancy else "+10.00 ₽")
    p.showPage()
    p.save()


if __name__ == "__main__":
    make = monthly if "--monthly" in sys.argv else generate
    make(Path(sys.argv[1]), sys.argv[2], "--mismatch" in sys.argv)
