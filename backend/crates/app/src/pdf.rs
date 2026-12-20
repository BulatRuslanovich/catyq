// One A4 page. Use the same embedded Cyrillic Onest face as the Android client.
use lopdf::{Document, Object, Stream, dictionary};
use serde_json::Value;
use std::{collections::BTreeMap, fmt::Write};
use ttf_parser::Face;

const FONT: &[u8] = include_bytes!("../fonts/onest.ttf");
const INK: &str = "0.07 0.13 0.25";
const MUTED: &str = "0.29 0.37 0.50";
const BLUE: &str = "0.18 0.34 0.90";
const TEAL: &str = "0.02 0.49 0.46";
const PALE: &str = "0.93 0.95 1";
const WHITE: &str = "1 1 1";
const MONTHS: [&str; 12] = [
    "Январь",
    "Февраль",
    "Март",
    "Апрель",
    "Май",
    "Июнь",
    "Июль",
    "Август",
    "Сентябрь",
    "Октябрь",
    "Ноябрь",
    "Декабрь",
];

struct Page {
    face: Face<'static>,
    used: BTreeMap<u16, (char, i64)>,
    ops: String,
}

impl Page {
    fn rect(&mut self, x: f64, y: f64, w: f64, h: f64, color: &str) {
        writeln!(
            self.ops,
            "{color} rg {x:.2} {:.2} {w:.2} {h:.2} re f",
            842. - y - h
        )
        .unwrap()
    }

    fn glyph(&self, c: char) -> (u16, i64) {
        let g = self
            .face
            .glyph_index(c)
            .or_else(|| self.face.glyph_index('?'))
            .unwrap();
        (
            g.0,
            i64::from(self.face.glyph_hor_advance(g).unwrap_or(0)) * 1000
                / i64::from(self.face.units_per_em()),
        )
    }

    // A negative width right-aligns the label. Only encoded glyph IDs enter the PDF stream.
    fn label(&mut self, x: f64, y: f64, width: f64, size: f64, color: &str, text: &str) {
        let mut chars: Vec<_> = text.chars().take(180).collect();
        let limit = width.abs() * 1000. / size;
        let mut len = chars.iter().map(|&c| self.glyph(c).1).sum::<i64>();
        if len as f64 > limit {
            len += self.glyph('…').1;
            while len as f64 > limit && !chars.is_empty() {
                len -= self.glyph(chars.pop().unwrap()).1;
            }
            chars.push('…');
        }
        let x = if width < 0. {
            x - len as f64 * size / 1000.
        } else {
            x
        };
        write!(
            self.ops,
            "BT /F {size} Tf {color} rg {x:.2} {} Td <",
            842. - y
        )
        .unwrap();
        for c in chars {
            let (gid, w) = self.glyph(c);
            self.used.entry(gid).or_insert((c, w));
            write!(self.ops, "{gid:04X}").unwrap();
        }
        self.ops.push_str("> Tj ET\n");
    }

    fn finish(self) -> std::io::Result<Vec<u8>> {
        let mut doc = Document::with_version("1.7");
        let mut cmap = String::from(
            "/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def /CMapName /Onest-UCS def /CMapType 2 def 1 begincodespacerange <0000> <FFFF> endcodespacerange\n",
        );
        let mut widths = Vec::<Object>::new();
        for chunk in self.used.into_iter().collect::<Vec<_>>().chunks(100) {
            writeln!(cmap, "{} beginbfchar", chunk.len()).unwrap();
            for &(id, (c, w)) in chunk {
                widths.extend([Object::Integer(id.into()), Object::Array(vec![w.into()])]);
                write!(cmap, "<{id:04X}> <").unwrap();
                for n in c.encode_utf16(&mut [0; 2]) {
                    write!(cmap, "{n:04X}").unwrap();
                }
                cmap.push_str(">\n");
            }
            cmap.push_str("endbfchar\n");
        }
        cmap.push_str("endcmap CMapName currentdict /CMap defineresource pop end end");
        let unicode = doc.add_object(Stream::new(dictionary! {}, cmap.into_bytes()));
        let file = doc.add_object(Stream::new(
            dictionary! {"Length1"=>FONT.len() as i64},
            FONT.to_vec(),
        ));
        let descriptor=doc.add_object(dictionary!{
            "Type"=>"FontDescriptor","FontName"=>"Onest-Regular","Flags"=>32,
            "FontBBox"=>vec![(-500).into(),(-400).into(),1500.into(),1150.into()],
            "ItalicAngle"=>0,"Ascent"=>1000,"Descent"=>-300,"CapHeight"=>700,"StemV"=>90,"FontFile2"=>file
        });
        let descendant=doc.add_object(dictionary!{
            "Type"=>"Font","Subtype"=>"CIDFontType2","BaseFont"=>"Onest-Regular","CIDToGIDMap"=>"Identity",
            "FontDescriptor"=>descriptor,"W"=>widths,
            "CIDSystemInfo"=>dictionary!{"Registry"=>Object::string_literal("Adobe"),"Ordering"=>Object::string_literal("Identity"),"Supplement"=>0}
        });
        let font = doc.add_object(dictionary! {
            "Type"=>"Font","Subtype"=>"Type0","BaseFont"=>"Onest-Regular","Encoding"=>"Identity-H",
            "DescendantFonts"=>vec![descendant.into()],"ToUnicode"=>unicode
        });
        let pages = doc.new_object_id();
        let content = doc.add_object(Stream::new(dictionary! {}, self.ops.into_bytes()));
        let page = doc.add_object(dictionary! {
            "Type"=>"Page","Parent"=>pages,"Contents"=>content,
            "MediaBox"=>vec![0.into(),0.into(),595.into(),842.into()],
            "Resources"=>dictionary!{"Font"=>dictionary!{"F"=>font}}
        });
        doc.objects.insert(
            pages,
            dictionary! {"Type"=>"Pages","Kids"=>vec![page.into()],"Count"=>1}.into(),
        );
        let root = doc.add_object(dictionary! {"Type"=>"Catalog","Pages"=>pages});
        doc.trailer.set("Root", root);
        doc.compress();
        let mut out = vec![];
        doc.save_to(&mut out)?;
        Ok(out)
    }
}

fn money(v: i64) -> String {
    let n = v.unsigned_abs();
    let mut s = (n / 100).to_string();
    for i in (1..=s.len()).rev().step_by(3).skip(1) {
        s.insert(i, ' ');
    }
    if v < 0 {
        s.insert(0, '−');
    }
    if !n.is_multiple_of(100) {
        write!(s, ",{:02}", n % 100).unwrap();
    }
    s + " ₽"
}

fn amount(v: &Value) -> i64 {
    v.as_i64().unwrap_or_default()
}

fn list(v: &Value) -> &[Value] {
    v.as_array().map_or(&[], Vec::as_slice)
}

pub fn render(report: &Value) -> std::io::Result<Vec<u8>> {
    let a = &report["selected"];
    let month = a["month"].as_str().unwrap();
    let month_name = MONTHS[month[5..].parse::<usize>().unwrap() - 1];
    let days = list(&a["daily"]);
    let mut p = Page {
        face: Face::parse(FONT, 0).unwrap(),
        used: BTreeMap::new(),
        ops: String::new(),
    };
    p.rect(0., 0., 595., 151., INK);
    p.rect(36., 31., 6., 21., "0.35 0.88 0.82");
    p.label(
        51.,
        49.,
        320.,
        24.,
        WHITE,
        &format!("{month_name} {}", &month[..4]),
    );
    p.label(559., 47., -135., 16., WHITE, "Catyq");
    p.label(
        36.,
        73.,
        520.,
        10.,
        PALE,
        &format!(
            "ОТЧЁТ ЗА МЕСЯЦ    /    1–{} число{}",
            days.len(),
            if a["partial"] == true {
                "    /    Неполная история"
            } else {
                ""
            }
        ),
    );
    for (i, (key, label)) in [
        ("gross", "Расходы"),
        ("received", "Поступления"),
        ("result", "Итог"),
    ]
    .iter()
    .enumerate()
    {
        let x = 36. + 180. * i as f64;
        let s = money(amount(&a[*key]));
        p.label(x, 103., 160., 10., PALE, label);
        p.label(
            x,
            130.,
            163.,
            (265. / s.chars().count() as f64).min(20.),
            WHITE,
            &s,
        );
    }
    p.label(36., 187., 250., 16., INK, "Расходы по дням");
    p.label(
        559.,
        187.,
        -260.,
        10.,
        MUTED,
        &format!(
            "В среднем {} в день",
            money(amount(&a["gross"]) / days.len() as i64)
        ),
    );
    let daily: Vec<_> = days.iter().map(amount).collect();
    let high = daily.iter().max().copied().unwrap_or(0).max(0);
    let low = daily.iter().min().copied().unwrap_or(0).min(0);
    let scale = 86. / (high - low).max(1) as f64;
    let zero = 212. + high as f64 * scale;
    let step = 523. / days.len() as f64;
    p.rect(36., zero, 523., 1., PALE);
    for (i, &v) in daily.iter().enumerate() {
        let x = 36. + (i as f64 + 0.5) * step;
        let h = v as f64 * scale;
        let w = (step * 0.68).min(32.);
        if v != 0 {
            p.rect(
                x - w / 2.,
                zero - h.max(0.),
                w,
                h.abs().max(0.7),
                if v < 0 { TEAL } else { BLUE },
            );
        }
        if i == 0 || (i + 1).is_multiple_of(5) || (i + 1 == days.len() && days.len() % 5 != 1) {
            p.label(x - 4., 316., 18., 9., MUTED, &(i + 1).to_string());
        }
    }
    p.rect(36., 336., 523., 33., PALE);
    p.label(
        47.,
        357.,
        240.,
        10.,
        INK,
        &format!("Средний чек   {}", money(amount(&a["average"]))),
    );
    p.label(
        548.,
        357.,
        -240.,
        10.,
        INK,
        &format!("Максимум за день   {}", money(high)),
    );
    let mut cats: Vec<_> = a["spent"]
        .as_object()
        .into_iter()
        .flatten()
        .filter(|(_, v)| amount(v) > 0)
        .map(|(k, v)| (k.as_str(), amount(v)))
        .collect();
    cats.sort_by_key(|(_, v)| std::cmp::Reverse(*v));
    let shops = list(&a["merchants"])
        .iter()
        .map(|m| (m["name"].as_str().unwrap_or(""), amount(&m["amount"])))
        .collect();
    for (x, title, rows, color) in [
        (36., "Категории", cats, BLUE),
        (311., "Места покупок", shops, TEAL),
    ] {
        p.label(x, 405., 245., 16., INK, title);
        if rows.is_empty() {
            p.label(x, 434., 240., 11., MUTED, "Нет расходов за период");
        }
        for (i, (name, n)) in rows.iter().take(5).enumerate() {
            let y = 434. + i as f64 * 32.;
            let s = money(*n);
            let size = (171. / s.chars().count() as f64).min(10.);
            p.label(x, y, 142., 10., INK, name);
            p.label(x + 248., y, -101., size, INK, &s);
            p.rect(x, y + 7., 248., 4., PALE);
            p.rect(x, y + 7., 248. * (*n as f64 / rows[0].1 as f64), 4., color);
        }
    }
    p.rect(36., 599., 523., 1., PALE);
    p.label(36., 632., 255., 16., INK, "Динамика капитала");
    let history = list(&report["history"]);
    if let Some(last) = history.last() {
        p.label(
            559.,
            631.,
            -260.,
            11.,
            BLUE,
            &format!("На счетах   {}", money(amount(&last["total"]))),
        );
        let max = history
            .iter()
            .map(|v| amount(&v["total"]))
            .max()
            .unwrap()
            .max(0);
        let min = history
            .iter()
            .map(|v| amount(&v["total"]))
            .min()
            .unwrap()
            .min(0);
        let unit = 68. / (max - min).max(1) as f64;
        let base = 657. + max as f64 * unit;
        p.rect(36., base, 523., 1., PALE);
        let width = (523. / history.len() as f64).min(100.);
        for (i, row) in history.iter().enumerate() {
            let x = 36. + (i as f64 + 0.5) * width;
            let h = amount(&row["total"]) as f64 * unit;
            p.rect(
                x - 13.,
                base - h.max(0.),
                26.,
                h.abs().max(1.),
                if i + 1 == history.len() {
                    BLUE
                } else {
                    "0.58 0.70 1"
                },
            );
            let date = row["month"].as_str().unwrap();
            p.label(
                x - 13.,
                742.,
                40.,
                9.,
                MUTED,
                &format!("{}.{}", &date[5..], &date[2..4]),
            );
        }
        p.label(
            36.,
            772.,
            500.,
            10.,
            INK,
            &format!(
                "На накопительных счетах   {}    /    {}",
                money(amount(&last["capital"])),
                if history.iter().any(|v| v["partial"] == true) {
                    "Только известные остатки"
                } else {
                    "Фактические остатки"
                }
            ),
        );
    } else {
        p.label(36., 673., 490., 11., MUTED, "Нет подтверждённых остатков");
    }
    p.rect(36., 796., 523., 1., PALE);
    p.label(
        36.,
        817.,
        500.,
        9.,
        MUTED,
        "Возвраты уменьшают расходы. Переводы между своими счетами исключены из трат.",
    );
    p.finish()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn report_file() {
        assert_eq!(money(-123456789), "−1 234 567,89 ₽");
        let sample: Value =
            serde_json::from_str(include_str!("../../../../fixtures/api/comparison.json")).unwrap();
        let data = render(&sample).unwrap();
        let doc = Document::load_mem(&data).unwrap();
        assert_eq!(doc.get_pages().len(), 1);
        assert!(doc.extract_text(&[1]).unwrap().contains("Декабрь"));
        if let Ok(path) = std::env::var("CATYQ_SAMPLE_PDF") {
            std::fs::write(path, data).unwrap();
        }
    }
}
