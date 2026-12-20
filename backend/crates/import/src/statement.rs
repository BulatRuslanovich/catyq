//! Text layers of T-Bank movement certificates and monthly account statements.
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
    monthly: bool,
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
        if !(15.0..if self.monthly { 805. } else { 775. }).contains(&y) {
            return Ok(());
        }
        let edges = if self.monthly {
            [124., 205., 380., 466., 555.]
        } else {
            [124., 197., 292., 387., 498.]
        };
        let column = edges.partition_point(|left| x >= *left);
        let lines = self.pages.last_mut().unwrap();
        let mut y = y.round() as i32;
        // The bank prints the currency glyph and the digits in different fonts.
        if self.monthly
            && let Some((&near, _)) = lines.range(y - 2..=y + 2).next()
        {
            y = near;
        }
        let line = lines.entry(y).or_default();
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
const MONTHLY: &str = "Не удалось прочитать все строки выписки Т-Банка. Выберите CSV";
const MISMATCH: &str = "Итоги или баланс выписки не совпали с операциями. Импорт заблокирован";

fn short_date(value: &str) -> Result<chrono::NaiveDate> {
    if value.len() != 8 {
        return Err(MONTHLY);
    }
    chrono::NaiveDate::parse_from_str(value, "%d.%m.%y").map_err(|_| MONTHLY)
}

fn rubles(cell: &str) -> Result<i64> {
    let v = compact(cell);
    let value = v
        .strip_suffix('₽')
        .ok_or("Не подтверждена рублёвая сумма по счёту. Выберите CSV")?;
    let digits = value.strip_prefix(['+', '-', '−']).unwrap_or(value);
    if !digits.split_once(['.', ',']).is_some_and(|(a, b)| {
        !a.is_empty() && b.len() == 2 && a.bytes().chain(b.bytes()).all(|x| x.is_ascii_digit())
    }) {
        return Err(MONTHLY);
    }
    money(value)
}

fn monthly(pages: &[Lines]) -> Result<Option<Vec<Row>>> {
    let Some(page) = pages.first() else {
        return Ok(None);
    };
    let Some((&header, _)) = page.iter().find(|(_, c)| {
        compact(&c[0]) == "операции"
            && compact(&c[1]) == "обработки"
            && compact(&c[2]) == "Описание"
            && compact(&c[4]).replace('ё', "е") == "ввалютесчета"
    }) else {
        return Ok(None);
    };

    let mut balances = vec![];
    let (mut income, mut spending, mut cashback) = (None, None, None);
    for c in page.range(..header).map(|(_, c)| c) {
        let label = compact(&c[0]);
        if let Some(day) = label.strip_prefix("Балансна") {
            balances.push((short_date(day)?, rubles(&c[2])?));
            continue;
        }
        let slot = match label.trim_start_matches('•') {
            "Поступления" => &mut income,
            "Расходы" => &mut spending,
            "Кэшбэк" => &mut cashback,
            _ => continue,
        };
        if slot.replace(rubles(&c[2])?).is_some() {
            return Err(MONTHLY);
        }
    }
    let [(start, opening), (end, closing)] = balances.as_slice() else {
        return Err(MONTHLY);
    };
    // Cashback is a separate summary line but is already present in the table.
    let credits = income.ok_or(MONTHLY)? + cashback.unwrap_or_default();
    let debits = spending.ok_or(MONTHLY)?.abs();
    if start > end || opening + credits - debits != *closing {
        return Err(MISMATCH);
    }

    let mut rows: Vec<Row> = vec![];
    for (number, page) in pages.iter().enumerate() {
        let top = if number == 0 { header + 1 } else { 0 };
        for c in page.range(top..).map(|(_, c)| c) {
            if c.iter().all(|v| v.trim().is_empty()) {
                continue;
            }
            if c[0].trim().is_empty() {
                if [1usize, 3, 4, 5]
                    .into_iter()
                    .any(|i| !c[i].trim().is_empty())
                {
                    return Err(MONTHLY);
                }
                let row = rows.last_mut().ok_or(MONTHLY)?;
                row.name.push(' ');
                row.name.push_str(c[2].trim());
                continue;
            }
            let first = compact(&c[0]);
            let (day, time) = first.split_at_checked(8).ok_or(MONTHLY)?;
            let posted = short_date(&compact(&c[1]))?;
            if !(*start..=*end).contains(&posted)
                || (!time.is_empty()
                    && (time.len() != 5
                        || chrono::NaiveTime::parse_from_str(time, "%H:%M").is_err()))
                || c[2].trim().is_empty()
                || c[3].trim().is_empty()
                || !c[5].trim().is_empty()
            {
                return Err(MONTHLY);
            }

            // Only credits carry a plus. The last column is in account currency.
            let value = rubles(&c[4])?;
            let credit = c[4].trim_start().starts_with('+');
            if credit != c[3].trim_start().starts_with('+') {
                return Err(MONTHLY);
            }
            rows.push(Row {
                headers: vec![],
                date: short_date(day)?,
                posted: Some(posted),
                time: time.into(),
                name: c[2].trim().into(),
                external: String::new(),
                amount: if credit { value } else { -value.abs() },
                line: rows.len() + 1,
                page: number + 1,
            });
        }
    }
    if rows.is_empty() || totals(&rows) != (credits, debits) {
        return Err(MISMATCH);
    }
    for row in &mut rows {
        row.name = clean(&row.name);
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
    if let Some(rows) = read(&table.pages)? {
        return Ok(Some(rows));
    }
    if !table.pages.first().is_some_and(|page| {
        page.values()
            .any(|c| compact(&c[0]) == "Датаивремя" && compact(&c[1]) == "Дата")
    }) {
        return Ok(None);
    }
    drop(table);
    let mut statement = Table {
        monthly: true,
        ..Default::default()
    };
    pdf_extract::output_doc(&doc, &mut statement).map_err(|_| STRUCTURE)?;
    monthly(&statement.pages)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn line(values: [&str; 6]) -> Cells {
        values.map(String::from)
    }

    #[test]
    fn monthly_statement_requires_balances_and_both_totals() {
        let mut first = Lines::from([
            (10, line(["Баланс на 01.01.26", "", "100.00 ₽", "", "", ""])),
            (20, line(["• Поступления", "", "40.00 ₽", "", "", ""])),
            (30, line(["• Расходы", "", "- 45.63 ₽", "", "", ""])),
            (40, line(["• Кэшбэк", "", "1.00 ₽", "", "", ""])),
            (50, line(["Баланс на 31.01.26", "", "95.37 ₽", "", "", ""])),
            (
                60,
                line([
                    "операции",
                    "обработки",
                    "Описание",
                    "операции",
                    "в валюте счёта",
                    "",
                ]),
            ),
            (
                80,
                line([
                    "31.12.25 14:25",
                    "01.01.26",
                    "Магазин",
                    "0.50 $",
                    "45.63 ₽",
                    "",
                ]),
            ),
        ]);
        let mut last = Lines::from([
            (30, line(["", "", "заказ", "", "", ""])),
            (
                50,
                line([
                    "03.01.26",
                    "04.01.26",
                    "Перевод",
                    "+40.00 ₽",
                    "+40.00 ₽",
                    "",
                ]),
            ),
            (
                70,
                line(["31.01.26", "31.01.26", "Кэшбэк", "+1.00 ₽", "+1.00 ₽", ""]),
            ),
        ]);
        let rows = monthly(&[first.clone(), last.clone()]).unwrap().unwrap();
        assert_eq!(totals(&rows), (4100, 4563));
        assert_eq!(rows[0].name, "Магазин заказ");
        assert_eq!(rows[0].time, "14:25");
        assert_eq!(rows[0].date.to_string(), "2025-12-31");
        assert_eq!(rows[0].posted.unwrap().to_string(), "2026-01-01");
        assert!(rows[1].time.is_empty());
        assert_eq!(rows[1].page, 2);
        assert!(monthly(&[first.clone()]).is_err());
        first.get_mut(&50).unwrap()[2] = "95.38 ₽".into();
        assert!(monthly(&[first.clone(), last.clone()]).is_err());
        first.get_mut(&50).unwrap()[2] = "95.37 ₽".into();
        last.get_mut(&70).unwrap()[4] = "+1.01 ₽".into();
        assert!(monthly(&[first.clone(), last.clone()]).is_err());
        last.get_mut(&70).unwrap()[4] = "+1.00 $".into();
        assert!(monthly(&[first, last]).is_err());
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
