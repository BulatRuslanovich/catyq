mod statement;
use calamine::{Reader, Xlsx};
use chrono::NaiveDate;
use regex::Regex;
use serde::{Deserialize, Serialize};
use std::{io::Cursor, sync::LazyLock};

type Result<T> = std::result::Result<T, &'static str>;
#[derive(Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Profile {
    pub sheet: usize,
    pub header: usize,
    pub separator: String,
    pub encoding: String,
    pub date: String,
    pub amount: String,
    pub description: String,
    pub credit: String,
    pub debit: String,
    pub currency: String,
    pub external: String,
    pub posted: String,
    pub time: String,
    pub invert: bool,
    pub total_in: Option<i64>,
    pub total_out: Option<i64>,
}

#[derive(Serialize, Deserialize)]
pub struct Row {
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub headers: Vec<String>,
    #[serde(default)]
    pub page: usize,
    pub date: NaiveDate,
    pub posted: Option<NaiveDate>,
    pub amount: i64,
    pub name: String,
    pub external: String,
    pub time: String,
    pub line: usize,
}

pub fn clean(s: &str) -> String {
    static RE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?:\+?\d[\s()\d.-]*){7,}").unwrap());
    RE.replace_all(s, "•••• ")
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

pub fn category(s: &str) -> &'static str {
    let s = s.to_lowercase().replace('ё', "е");
    for (name, patterns) in [
        (
            "Продукты",
            &["pyaterochka", "пятерочка", "magnit", "lenta", "магнит"][..],
        ),
        (
            "Топливо",
            &["taif-nk azs", "tatneft azs", "yandex.zapravki"],
        ),
        ("Парковки", &["parkingkzn"]),
        ("Табак", &["tb discont"]),
        ("Фастфуд и доставка", &["tatmak", "yandex*5814*eda"]),
    ] {
        if patterns.iter().any(|v| s.contains(v)) {
            return name;
        }
    }
    "Без категории"
}

fn money(s: &str) -> Result<i64> {
    let s = s
        .replace([' ', '\u{a0}', '₽', '\u{202f}'], "")
        .replace(',', ".")
        .replace('−', "-");
    let err = "Неверная сумма в рублях";
    let (a, b) = s
        .trim_start_matches(['-', '+'])
        .split_once('.')
        .unwrap_or((s.trim_start_matches(['-', '+']), ""));
    if b.len() > 2 || a.is_empty() || !a.bytes().chain(b.bytes()).all(|v| v.is_ascii_digit()) {
        return Err(err);
    }
    let n = a
        .parse::<i64>()
        .ok()
        .filter(|n| *n <= 100000000)
        .ok_or(err)?
        * 100
        + format!("{b:0<2}").parse::<i64>().map_err(|_| err)?;
    Ok(if s.starts_with('-') { -n } else { n })
}

fn date(s: &str) -> Result<NaiveDate> {
    let d = s.split_whitespace().next().unwrap_or("");
    NaiveDate::parse_from_str(d, "%Y-%m-%d")
        .or_else(|_| NaiveDate::parse_from_str(d, "%d.%m.%Y"))
        .map_err(|_| "Неверная дата, используйте ДД.ММ.ГГГГ")
}

fn table(mut data: Vec<Vec<String>>, p: &Profile) -> Result<Vec<Row>> {
    if data.len() > 50001 {
        return Err("Превышено 50 000 строк");
    }
    let head = data.get(p.header).ok_or("Нет строки заголовков")?;
    let mut headers = head
        .iter()
        .map(|n| n.trim().to_lowercase())
        .collect::<Vec<_>>();
    let col = |key: &str, defaults: &[&str]| {
        if !key.is_empty() {
            head.iter().position(|v| v.trim() == key)
        } else {
            defaults
                .iter()
                .find_map(|k| head.iter().position(|v| v.trim().to_lowercase() == *k))
        }
    };
    let d = col(&p.date, &["дата операции", "дата", "date"]);
    let n = col(&p.description, &["описание", "назначение", "description"]);
    let a = col(
        &p.amount,
        &["сумма по счёту", "сумма платежа", "сумма", "amount"],
    );
    let c = col(&p.credit, &["приход"]);
    let b = col(&p.debit, &["расход"]);
    let curr = col(&p.currency, &["валюта платежа", "валюта", "currency"]);
    let id = col(&p.external, &["id"]);
    let posted = col(&p.posted, &["дата проводки", "дата платежа"]);
    let time = col(&p.time, &["время"]);
    if d.is_none() || n.is_none() || (a.is_none() && (c.is_none() || b.is_none())) {
        return Err("Проверьте заголовки даты, описания и суммы");
    }
    let mut rows = vec![];
    for (i, r) in data.drain(..).enumerate().skip(p.header + 1) {
        if r.iter().all(|v| v.trim().is_empty()) {
            continue;
        }
        let get = |idx: Option<usize>| idx.and_then(|k| r.get(k)).map(|v| v.trim()).unwrap_or("");
        if !matches!(get(curr), "" | "RUB" | "RUR" | "₽" | "руб.") {
            return Err("Поддерживаются только рубли");
        }
        let amount = if a.is_some() {
            money(get(a))? * if p.invert { -1 } else { 1 }
        } else if get(b).is_empty() {
            money(get(c))?
        } else if get(c).is_empty() {
            -money(get(b))?.abs()
        } else {
            return Err("Одновременно указан приход и расход");
        };
        let name = clean(get(n));
        if amount == 0 || name.is_empty() {
            return Err("Пустое описание или нулевая сумма");
        }
        rows.push(Row {
            headers: std::mem::take(&mut headers),
            page: 0,
            date: date(get(d))?,
            posted: if get(posted).is_empty() {
                None
            } else {
                Some(date(get(posted))?)
            },
            time: if time.is_some() {
                get(time)
            } else {
                get(d).split_whitespace().nth(1).unwrap_or("")
            }
            .into(),
            name,
            amount,
            external: get(id).into(),
            line: i + 1,
        })
    }
    Ok(rows)
}

fn pdf(data: &[u8]) -> Result<Vec<Row>> {
    let pages = pdf_extract::extract_text_from_mem_by_pages(data)
        .map_err(|_| "PDF повреждён или защищён паролем. Выберите таблицу")?;
    if pages.len() > 200 {
        return Err("В PDF более 200 страниц");
    }
    let pattern=Regex::new(r"(?m)^\s*(\d{2}\.\d{2}\.\d{4})\s+(\d{2}:\d{2}(?::\d{2})?)\s+(\d{2}\.\d{2}\.\d{4})\s+(?:\d{2}:\d{2}(?::\d{2})?\s+)?[+−-]?\s*[\d \x{a0}]+[.,]\d{2}\s*₽?\s+([+−-]?\s*[\d \x{a0}]+[.,]\d{2})\s*₽?\s*").unwrap();
    let s = pages.join("\n");
    let matches: Vec<_> = pattern.captures_iter(&s).collect();
    let mut rows = vec![];
    for (i, v) in matches.iter().enumerate() {
        let text = &s[v.get(0).unwrap().end()
            ..matches
                .get(i + 1)
                .map(|m| m.get(0).unwrap().start())
                .unwrap_or(s.len())];
        rows.push(Row {
            headers: vec![],
            page: 0,
            date: date(&v[1])?,
            time: v[2].into(),
            posted: Some(date(&v[3])?),
            amount: money(&v[4])?,
            name: clean(text),
            line: i + 1,
            external: String::new(),
        });
    }
    Ok(rows)
}

pub fn parse(data: &[u8], p: &Profile) -> Result<Vec<Row>> {
    if data.len() > 20 * 1024 * 1024 {
        return Err("Файл больше 20 МБ");
    }
    let rows = if data.starts_with(b"%PDF-") {
        if let Some(rows) = statement::statement(data)? {
            rows
        } else if p.total_in.is_some() && p.total_out.is_some() {
            pdf(data)?
        } else {
            return Err(
                "Неизвестный формат PDF. Для текстовой таблицы введите оба итога или выберите CSV",
            );
        }
    } else if data.starts_with(b"PK") {
        let mut z = zip::ZipArchive::new(Cursor::new(data)).map_err(|_| "Повреждён XLSX")?;
        let mut total = 0u64;
        for i in 0..z.len() {
            let f = z.by_index(i).map_err(|_| "Неверный архив")?;
            total = total.saturating_add(f.size());
            if total > 80000000 || f.name().ends_with(".bin") {
                return Err("Слишком большой XLSX или макросы");
            }
        }
        let mut x: Xlsx<_> = Xlsx::new(Cursor::new(data)).map_err(|_| "Неверный XLSX")?;
        let sheet = x.sheet_names().get(p.sheet).cloned().ok_or("Нет листа")?;
        if x.worksheet_formula(&sheet)
            .map_err(|_| "Ошибка листа")?
            .used_cells()
            .next()
            .is_some()
        {
            return Err("Сохраните таблицу без формул");
        }
        let r = x.worksheet_range(&sheet).map_err(|_| "Ошибка листа")?;
        table(
            r.rows()
                .map(|r| {
                    r.iter()
                        .map(|d| match d {
                            calamine::Data::DateTime(v) => {
                                let (y, m, d, h, n, s, _) = v.to_ymd_hms_milli();
                                format!("{y:04}-{m:02}-{d:02} {h:02}:{n:02}:{s:02}")
                            }
                            _ => d.to_string(),
                        })
                        .collect()
                })
                .collect(),
            p,
        )?
    } else {
        let s = if p.encoding == "1251" {
            encoding_rs::WINDOWS_1251.decode(data).0.into_owned()
        } else {
            std::str::from_utf8(data)
                .map_err(|_| "Проверьте кодировку CSV")?
                .to_owned()
        };
        let sep =
            p.separator
                .bytes()
                .next()
                .unwrap_or(if s.lines().next().unwrap_or("").contains(';') {
                    b';'
                } else {
                    b','
                });
        let r = csv::ReaderBuilder::new()
            .delimiter(sep)
            .has_headers(false)
            .from_reader(s.as_bytes())
            .records()
            .take(50002)
            .map(|r| {
                r.map(|r| r.iter().map(String::from).collect())
                    .map_err(|_| "Повреждённая строка CSV")
            })
            .collect::<Result<Vec<_>>>()?;
        table(r, p)?
    };
    if rows.is_empty() {
        return Err("Строки не найдены. Проверьте формат или выберите CSV");
    }
    let (inc, out) = totals(&rows);
    if p.total_in.is_some_and(|v| v != inc) || p.total_out.is_some_and(|v| v != out) {
        return Err("Контрольные суммы расходятся. Импорт заблокирован");
    }
    Ok(rows)
}

pub fn totals(rows: &[Row]) -> (i64, i64) {
    rows.iter().fold((0, 0), |(a, b), r| {
        (a + r.amount.max(0), b - r.amount.min(0))
    })
}

#[test]
fn controls() {
    let bytes = include_bytes!("../../../../fixtures/example.csv");
    let mut p = Profile::default();
    let rows = parse(bytes, &p).unwrap();
    assert_eq!(totals(&rows), (8300000, 61978));
    p.total_out = Some(61979);
    assert!(parse(bytes, &p).is_err());
    assert_eq!(clean("Shop +7 999 123 45 67"), "Shop ••••")
}

#[test]
fn import_limits() {
    let p = Profile::default();
    let data = vec![0; 20 * 1024 * 1024 + 1];
    assert!(matches!(parse(&data, &p), Err("Файл больше 20 МБ")));
    let mut csv = "Дата;Сумма;Описание\n".to_string();
    csv.push_str(&"2026-01-01;-1;Shop\n".repeat(50000));
    assert_eq!(parse(csv.as_bytes(), &p).unwrap().len(), 50000);
    csv.push_str("2026-01-01;-1;Shop\n");
    assert!(parse(csv.as_bytes(), &p).is_err());
}
