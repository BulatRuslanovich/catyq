"""Generate a fictitious movement certificate for end-to-end import checks.
Requires reportlab and a Cyrillic font with the rouble sign.
"""
from pathlib import Path
import sys
from reportlab.pdfgen.canvas import Canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont

def generate(target, font, discrepancy=False):
    pdfmetrics.registerFont(TTFont("Bank", font))
    p=Canvas(str(target),pagesize=(595,842))
    for i in range(2):
        p.setFont("Bank",9)
        def row(y, *fields):
            for x,text in zip([56,126,199,294,389,499],fields):
                if text:
                    p.drawString(x,842-y,text)
        row(30,"Дата и время","Дата","Сумма в валюте","Сумма операции","Описание","Номер")
        row(41,"операции","списания","операции","в валюте счета","операции","карты")
        if i==0:
            row(55,"02.12.2026","03.12.2026","-2.00","-412.35 ₽","Супермаркет","0000")
            row(66,"13:20","04:00","","","Тест")
        else:
            row(55,"04.12.2026","04.12.2026","+123.00","+123.00 ₽","Пополнение","0000")
            row(66,"08:30","08:30")
            row(91,"Пополнения:","123,00 ₽")
            row(108,"Расходы:","412,36 ₽" if discrepancy else "412,35 ₽")
        row(799,"Банк","Страница "+str(i+1))
        p.showPage()
    p.save()

if __name__=="__main__":
    generate(Path(sys.argv[1]),sys.argv[2],"--mismatch" in sys.argv)
