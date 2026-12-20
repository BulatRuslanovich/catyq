"""Make a small XLSX fixture without an Office installation."""

from sys import argv
from zipfile import ZIP_DEFLATED, ZipFile

ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
pkg = "http://schemas.openxmlformats.org/package/2006/relationships"


def link(kind, target):
    return f'<Relationships xmlns="{pkg}"><Relationship Id="rId1" Type="{rel}/{kind}" Target="{target}"/></Relationships>'


def row(n, cells):
    columns = "".join(
        f'<c r="{chr(65 + i)}{n}" t="inlineStr"><is><t>{v}</t></is></c>'
        for i, v in enumerate(cells)
    )
    return f'<row r="{n}">{columns}</row>'


with ZipFile(argv[1], "w", ZIP_DEFLATED) as out:
    out.writestr(
        "[Content_Types].xml",
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
    )
    out.writestr("_rels/.rels", link("officeDocument", "xl/workbook.xml"))
    out.writestr("xl/_rels/workbook.xml.rels", link("worksheet", "worksheets/sheet1.xml"))
    out.writestr(
        "xl/workbook.xml",
        f'<workbook xmlns="{ns}" xmlns:r="{rel}"><sheets><sheet name="Пример" sheetId="1" r:id="rId1"/></sheets></workbook>',
    )
    rows = row(1, ["Дата", "Сумма", "Описание"]) + row(2, ["02.12.2026", "-309,89", "MAGNIT"])
    out.writestr(
        "xl/worksheets/sheet1.xml",
        f'<worksheet xmlns="{ns}"><sheetData>{rows}</sheetData></worksheet>',
    )
