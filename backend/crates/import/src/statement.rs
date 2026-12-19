//! Text layer of the six-column T-Bank movement certificate.
//! Keep glyphs in their visual columns, ignoring PDF object order.
use super::{Result, Row, clean, date, money, totals};
use pdf_extract::{Document, MediaBox, OutputDev, OutputError, Transform};
use std::collections::BTreeMap;
type Cells = [String; 6];
type Lines = BTreeMap<i32, Cells>;
#[derive(Default)]
struct Table {
    pages: Vec<Lines>,
    height: f64,
    width: f64,
    count: usize,
}
type Written = std::result::Result<(), OutputError>;
impl OutputDev for Table {
    fn begin_page(&mut self, _: u32, b: &MediaBox, _: Option<(f64, f64, f64, f64)>) -> Written {
        self.height = b.ury - b.lly;
        self.width = b.urx - b.llx;
        self.pages.push(Lines::new());
        Ok(())
    }
    fn end_page(&mut self) -> Written {
        Ok(())
    }
    fn begin_word(&mut self) -> Written {
        Ok(())
    }
    fn end_word(&mut self) -> Written {
        Ok(())
    }
    fn end_line(&mut self) -> Written {
        Ok(())
    }
    fn output_character(&mut self, t: &Transform, _: f64, _: f64, _: f64, ch: &str) -> Written {
        self.count += ch.len();
        if self.count > 16_000_000 {
            return Err(OutputError::FormatError(std::fmt::Error));
        }
        let x = t.m31 * 595. / self.width;
        let y = (self.height - t.m32) * 842. / self.height;
        if !(15.0..775.).contains(&y) {
            return Ok(());
        }
        let column = [124., 197., 292., 387., 498.].partition_point(|left| x >= *left);
        let line = self
            .pages
            .last_mut()
            .unwrap()
            .entry(y.round() as i32)
            .or_default();
        line[column].push_str(ch);
        Ok(())
    }
}
const STRUCTURE: &str = "Не удалось прочитать все колонки справки Т-Банка. Выберите CSV";
fn compact(s: &str) -> String {
    s.chars().filter(|x| !x.is_whitespace()).collect()
}
fn read(pages: &[Lines]) -> Result<Option<Vec<Row>>> {
    let mut rows: Vec<Row> = vec![];
    let mut income = None;
    let mut expense = None;
    let mut in_table = false;
    let mut finished = false;
    for (number, lines) in pages.iter().enumerate() {
        let header = lines.iter().find(|(_, cells)| {
            compact(&cells[0]) == "Датаивремя" && compact(&cells[4]) == "Описание"
        });
        let top = match header {
            Some((&y, _)) => y,
            None if number == 0 => return Ok(None),
            None if !finished && lines.values().any(|c| c[0].contains("Пополнения")) => 0,
            None if finished => continue,
            None => return Err(STRUCTURE),
        };
        if finished {
            return Err(STRUCTURE);
        }
        let mut latest = None;
        for (&y, c) in lines.range(top + 15..) {
            let first = compact(&c[0]);
            if first == "Пополнения:" || first == "Расходы:" {
                let value = money(&c[1])?;
                let slot = if first == "Пополнения:" {
                    &mut income
                } else {
                    &mut expense
                };
                if slot.replace(value).is_some() {
                    return Err(STRUCTURE);
                }
                finished = true;
                continue;
            }
            if finished {
                continue;
            }
            if first.len() == 10 && first.as_bytes().get(2) == Some(&b'.') {
                let amount = money(&c[3])?;
                if !c[3].contains('₽')
                    && !lines.range(y - 2..=y + 2).any(|(_, v)| v[3].contains('₽'))
                {
                    return Err("Не подтверждена рублёвая сумма по счёту. Выберите CSV");
                }
                rows.push(Row {
                    headers: vec![],
                    date: date(&first)?,
                    posted: Some(date(&compact(&c[1]))?),
                    time: String::new(),
                    name: String::new(),
                    external: String::new(),
                    amount,
                    line: rows.len() + 1,
                    page: number + 1,
                });
                latest = Some(y);
                in_table = true;
            } else if !first.is_empty() {
                if first.len() != 5
                    || chrono::NaiveTime::parse_from_str(&first, "%H:%M").is_err()
                    || latest.is_none()
                {
                    return Err(STRUCTURE);
                }
                rows.last_mut().ok_or(STRUCTURE)?.time = first;
            }
            if !c[4].trim().is_empty() {
                let row = rows.last_mut().ok_or(STRUCTURE)?;
                if !row.name.is_empty() {
                    row.name.push(' ')
                }
                row.name.push_str(c[4].trim())
            }
        }
    }
    if !in_table {
        return Err("В справке не найдены операции");
    }
    for r in &mut rows {
        if r.time.is_empty() || r.name.is_empty() {
            return Err(STRUCTURE);
        }
        r.name = clean(&r.name)
    }
    let control = income
        .zip(expense)
        .ok_or("Нет итогов справки. Загрузите все страницы документа")?;
    if control != totals(&rows) {
        return Err("Итоги справки не совпали с операциями. Импорт заблокирован");
    }
    Ok(Some(rows))
}
pub(super) fn statement(data: &[u8]) -> Result<Option<Vec<Row>>> {
    let doc = Document::load_mem(data)
        .map_err(|_| "PDF повреждён или защищён паролем. Выберите таблицу")?;
    if doc.is_encrypted() {
        return Err("Снимите пароль с PDF либо выберите CSV");
    }
    if doc.get_pages().len() > 200 {
        return Err("В PDF более 200 страниц");
    }
    let mut table = Table::default();
    pdf_extract::output_doc(&doc, &mut table).map_err(|_| STRUCTURE)?;
    if table.count == 0 {
        return Err("В PDF нет текстового слоя. Скан не поддерживается, выберите CSV");
    }
    read(&table.pages)
}
#[cfg(test)]
mod tests {
    use super::*;
    fn line(values: [&str; 6]) -> Cells {
        values.map(String::from)
    }
    #[test]
    fn six_columns_and_totals() {
        let header = line(["Дата и время", "Дата", "", "", "Описание", ""]);
        let mut first = Lines::from([
            (30, header.clone()),
            (
                60,
                line([
                    "01.02.2026",
                    "02.02.2026",
                    "-3.00",
                    "-120.05 ₽",
                    "Тест",
                    "1234",
                ]),
            ),
            (71, line(["09:32", "10:10", "", "", "продолжение", ""])),
        ]);
        let mut last = Lines::from([
            (30, header),
            (58, line(["", "", "", "", "ещё", ""])),
            (
                80,
                line([
                    "02.02.2026",
                    "03.02.2026",
                    "+100.00",
                    "+100.00 ₽",
                    "Тест",
                    "",
                ]),
            ),
            (91, line(["12:20", "", "", "", "", ""])),
            (120, line(["Пополнения:", "100,00 ₽", "", "", "", ""])),
            (140, line(["Расходы:", "120,05 ₽", "", "", "", ""])),
        ]);
        let rows = read(&[first.clone(), last.clone()]).unwrap().unwrap();
        assert_eq!(rows.len(), 2);
        assert_eq!(rows[0].name, "Тест продолжение ещё");
        assert_eq!(rows[1].page, 2);
        assert_eq!(rows[0].amount, -12005);
        last.get_mut(&140).unwrap()[1] = "120,06".into();
        assert!(read(&[first.clone(), last.clone()]).is_err());
        first.get_mut(&60).unwrap()[3] = "-120.06 $".into();
        assert!(read(&[first, last]).is_err());
    }
}
