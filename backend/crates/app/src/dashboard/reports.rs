use super::*;

pub(super) fn csv(b: &Book) -> Response {
    let mut s = String::from("\u{feff}Дата;Счёт;Описание;Копейки;Категория\r\n");
    let field = |s: &str| format!("\"'{}\"", s.replace('"', "\"\""));
    for t in &b.tx {
        s.push_str(&format!(
            "{};{};{};{};{}\r\n",
            t.date,
            field(&t.account),
            field(&t.name),
            t.amount,
            field(&t.category)
        ))
    }
    (
        [
            (header::CONTENT_TYPE, "text/csv; charset=utf-8"),
            (
                header::CONTENT_DISPOSITION,
                "attachment; filename=catyq.csv",
            ),
        ],
        s,
    )
        .into_response()
}

pub(super) fn comparison(
    b: &Book,
    m: &str,
    compare: &str,
    today: chrono::NaiveDate,
    snapshots: [Option<&Value>; 2],
    saved: &HashMap<String, Value>,
    pdf: bool,
) -> R<Response> {
    let mut report = b.comparison(m, compare, today, snapshots)?;
    report["history"] = json!(b.capital_history(m, today, saved)?);
    if pdf {
        let bytes =
            pdf::render(&report).map_err(|_| Error::new(500, "Не удалось создать отчёт"))?;
        return Ok((
            [
                (header::CONTENT_TYPE, "application/pdf".to_string()),
                (
                    header::CONTENT_DISPOSITION,
                    format!("attachment; filename=catyq-{m}.pdf"),
                ),
                (header::CACHE_CONTROL, "private, no-store".to_string()),
            ],
            bytes,
        )
            .into_response());
    }
    Ok(Json(report).into_response())
}
