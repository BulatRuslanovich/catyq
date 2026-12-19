use super::*;

pub fn owner_time(instant: chrono::DateTime<Utc>, zone: &str) -> chrono::DateTime<chrono_tz::Tz> {
    instant.with_timezone(&zone.parse().unwrap_or(chrono_tz::Europe::Moscow))
}

#[test]
fn rollover_uses_owner_midnight() {
    let before = "2026-12-19T20:59:59Z".parse().unwrap();
    let after = before + chrono::Duration::seconds(1);
    let mut b:Book=serde_json::from_value(json!({"zone":"Europe/Moscow","accounts":[{"date":"2026-12-19","name":"Card","id":"t","kind":"card","opening":1800200}],"schedules":{"items":[{"kind":"income","name":"Salary","id":"salary","date":"2026-12-04","amount":100}]}})).unwrap();
    b.tx.push(Tx {
        date: owner_time(before, &b.zone).date_naive(),
        kind: "expense".into(),
        account: "t".into(),
        amount: -65000,
        ..Default::default()
    });
    let view = |time| {
        let d = owner_time(time, &b.zone);
        b.dashboard(&ym(d.date_naive()), d.date_naive(), d.hour())
            .unwrap()
    };
    assert_eq!(view(before)["day_budget"]["remaining"], 47512);
    assert_eq!(view(after)["day_budget"]["remaining"], 115680);
    assert_eq!(view(after)["day_budget"]["spent"], 0);
}

// One owner per process. Authentication and the committed database version
// are checked on every hit. Bound memory to one encoded monthly report.
struct DashboardCache {
    version: i64,
    minute: i64,
    month: String,
    body: Bytes,
}
static DASHBOARD: std::sync::Mutex<Option<DashboardCache>> = std::sync::Mutex::new(None);
fn dashboard_response(body: Bytes) -> Response {
    ([(header::CONTENT_TYPE, "application/json")], body).into_response()
}

pub async fn dashboard(
    State(pool): State<SqlitePool>,
    Query(q): Query<HashMap<String, String>>,
    method: Method,
    h: HeaderMap,
) -> R<Response> {
    if let Some(response) = contract::method_error(&["dashboard"], &method) {
        return Ok(response);
    }
    auth::require(&pool, &h).await?;
    read(pool, "dashboard", &q).await
}
pub async fn read(pool: SqlitePool, path: &str, q: &HashMap<String, String>) -> R<Response> {
    let parts: Vec<_> = path.split('/').collect();
    let minute = Utc::now().timestamp().div_euclid(60);
    let requested = q.get("month").cloned().unwrap_or_default();
    if path == "dashboard" && !q.contains_key("days") {
        let version: i64 = sqlx::query_scalar("select version from owner where id=1")
            .fetch_one(&pool)
            .await?;
        if let Ok(cache) = DASHBOARD.lock()
            && let Some(c) = cache.as_ref()
            && c.version == version
            && c.minute == minute
            && c.month == requested
        {
            return Ok(dashboard_response(c.body.clone()));
        }
    }
    let mut db = pool.begin().await?;
    let (version, mut b, timer) = persistence::load(&mut db).await?;
    let now = owner_time(Utc::now(), &b.zone);
    let today = now.date_naive();
    let m = q
        .get("month")
        .filter(|s| !s.is_empty())
        .cloned()
        .unwrap_or_else(|| ym(today));
    first(&m).map_err(|msg| Error::from(msg).at("month"))?;
    let frozen = if b.plans.get(&m).is_some_and(|p| p.closed) {
        history::frozen(&mut db, &m).await?
    } else {
        None
    };
    if matches!(path, "reports/comparison" | "reports/monthly.pdf") {
        let pdf = path.ends_with(".pdf");
        let compare = if pdf {
            &m
        } else {
            q.get("compare")
                .ok_or(Error::new(422, "Выберите месяц").at("compare"))?
        };
        first(compare).map_err(|msg| Error::from(msg).at("compare"))?;
        if pdf && m > ym(today) {
            return Err(Error::new(422, "Выберите прошедший или текущий месяц").at("month"));
        }
        let other = if compare != &m && b.plans.get(compare).is_some_and(|p| p.closed) {
            history::frozen(&mut db, compare).await?
        } else {
            None
        };
        let end = first(&m)?.min(first(&ym(today))?);
        let mut saved = HashMap::new();
        for k in 0..12 {
            let period = ym(end - chrono::Months::new(k));
            if b.plans.get(&period).is_some_and(|p| p.closed) {
                let point: Option<Value>=sqlx::query_scalar("select json_object(
                    'total',snapshot->'total','capital',snapshot->'capital','date',snapshot->'today',
                    'partial',json(case when snapshot->>'unknown_accounts'>0 or snapshot->>'partial_month' then 'true' else 'false' end),
                    'known',json(case when json_array_length(snapshot,'$.balances')=snapshot->>'unknown_accounts' then 'false' else 'true' end))
                    from closed_months where month=$1 order by version desc limit 1")
                    .bind(&period).fetch_optional(&mut *db).await?;
                if let Some(point) = point {
                    saved.insert(period, point);
                }
            }
        }
        db.commit().await?;
        timer.committed("comparison");
        let reference = if compare == &m {
            frozen.as_ref()
        } else {
            other.as_ref()
        };
        let mut report = b.comparison(&m, compare, today, [frozen.as_ref(), reference])?;
        report["history"] = json!(b.capital_history(&m, today, &saved)?);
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
        return Ok(Json(report).into_response());
    }
    let show_hint = path == "dashboard"
        && m == ym(today)
        && !b.partial
        && !b.accounts.is_empty()
        && !b.plans.get(&m).is_some_and(|p| p.closed);
    let mut previous = HashMap::new();
    if show_hint {
        let start = first(&m)?;
        for offset in 1..=3 {
            let period = ym(start - chrono::Months::new(offset));
            if b.plans.get(&period).is_some_and(|p| p.closed)
                && let Some(snapshot) = history::frozen(&mut db, &period).await?
            {
                previous.insert(period, snapshot);
            }
        }
    }
    let undo: Option<Value> = if path == "dashboard" {
        sqlx::query_scalar(
            "select preview from last_change where version=? and preview is not null",
        )
        .bind(version)
        .fetch_optional(&mut *db)
        .await?
    } else {
        None
    };
    db.commit().await?;
    timer.committed("dashboard");
    if path == "reports"
        && let Some(limit) = q.get("days").and_then(|n| n.parse::<u32>().ok())
    {
        use chrono::Datelike;
        b.tx.retain(|t| ym(t.date) != m || t.date.day() <= limit);
    }
    let mut d = if let Some(snapshot) = frozen {
        snapshot
    } else if b.accounts.is_empty() {
        json!({"setup":true,"today":today,"month":m,"plan":Plan::template(first(&m)?)})
    } else {
        b.dashboard(&m, today, now.hour())?
    };
    // Legacy frozen months predate the daily allowance. Never recompute them from live data.
    if d.get("day_budget").is_none() && !b.accounts.is_empty() {
        d["day_budget"] = Value::Null;
    }
    if let Some(info) = undo {
        d["undo"] = info;
    }
    d["version"] = json!(version);
    d["book"] = json!(b);
    let data = match parts.as_slice() {
        ["dashboard"] | ["reports"] => {
            if !b.accounts.is_empty() {
                d["upcoming"] = json!(b.upcoming(today)?);
                d["alerts"] = json!(b.alerts(&m, today, &d));
                d["category_names"] = json!(b.rule_categories());
                d["freshness"] = json!(b.freshness());
                d["server_date"] = json!(today);
                let last: Option<chrono::DateTime<Utc>> =
                    sqlx::query_scalar("select max(created) from batches where applied")
                        .fetch_one(&pool)
                        .await?;
                d["last_import"] = json!(last);
                if last
                    .is_some_and(|v| v < Utc::now() - chrono::Duration::days(b.freshness() as i64))
                {
                    d["alerts"]
                        .as_array_mut()
                        .unwrap()
                        .push(json!("Выписка устарела"));
                    d["stale"] = json!(true)
                }
            }
            if show_hint && d["stale"] == false {
                if let Some(hint) = b.loan_hint(&d) {
                    d["loan_hint"] = hint;
                }
                if let Some(hint) = b.card_hint(&d) {
                    d["card_hint"] = hint;
                }
                if let Some(hint) = b.category_hint(today, &previous) {
                    d["category_hint"] = hint;
                }
                if let Some(hint) = b.payday_hint(today, &d) {
                    d["payday_hint"] = hint;
                }
            }
            d["imports"]=json!(sqlx::query_scalar::<_,Value>("select json_object('id',id,'account',account,'applied',json(case when applied then 'true' else 'false' end),'created',strftime('%FT%TZ',created),'count',json_array_length(data,'$.rows')) from batches where applied or created>datetime('now','-1 day') order by rowid desc limit 25").fetch_all(&pool).await?);
            d
        }
        ["cashflow"] => d["flow"].take(),
        ["plans", month] => json!(b.plan(month)?),
        ["accounts" | "goals" | "rules" | "schedules"] => json!(b)[path].take(),
        ["loans"] => {
            json!({"loan_end":b.loan_end,"debt":b.debt,"last_payment":b.last_payment,"raised":b.raised})
        }
        ["export"] if q.get("format").is_some_and(|s| s == "csv") => {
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
            return Ok((
                [
                    (header::CONTENT_TYPE, "text/csv; charset=utf-8"),
                    (
                        header::CONTENT_DISPOSITION,
                        "attachment; filename=catyq.csv",
                    ),
                ],
                s,
            )
                .into_response());
        }
        ["export"] => json!({"schema":1,"book":b,"transactions":b.tx}),
        _ => return Err(Error::new(404, "Раздел не найден")),
    };
    if path == "dashboard" && !q.contains_key("days") {
        let body = Bytes::from(serde_json::to_vec(&data)?);
        if body.len() < 32 * 1024 * 1024
            && let Ok(mut cache) = DASHBOARD.lock()
        {
            *cache = Some(DashboardCache {
                version,
                minute,
                month: requested,
                body: body.clone(),
            })
        }
        return Ok(dashboard_response(body));
    }
    Ok(Json(data).into_response())
}

pub fn invalidate() {
    if let Ok(mut cache) = DASHBOARD.lock() {
        *cache = None;
    }
}

#[tokio::test]
async fn mascot_hints_only_on_the_current_dashboard() {
    let pool = persistence::open(sqlx::sqlite::SqliteConnectOptions::new().in_memory(true))
        .await
        .unwrap();
    sqlx::query("insert into owner(id,password) values(1,'unused')")
        .execute(&pool)
        .await
        .unwrap();
    let today = owner_time(Utc::now(), "Europe/Moscow").date_naive();
    let month = first(&ym(today)).unwrap();
    let start = month - chrono::Months::new(1);
    let mut b: Book = from_value(json!({
        "start":start, "zone":"Europe/Moscow", "reserve":7500,
        "goals":[{"id":"loan","name":"На кредит","amount":10000,"allocated":7500}],
        "schedules":{"items":[{"kind":"income","name":"Зарплата","id":"salary",
            "date":today.succ_opt().unwrap(),"amount":4500000}]},
        "accounts":[{"date":start,"name":"Карта","kind":"card","id":"card","opening":100000},
                    {"date":start,"name":"Вклад","kind":"saving","id":"save","opening":1207500}]
    }))
    .unwrap();
    for (date, amount) in [(start, -10000), (month, -11800)] {
        b.tx.push(
            from_value(
                json!({"id":ym(date),"name":"Магазин","account":"card","date":date,
            "amount":amount,"kind":"expense","category":"Продукты"}),
            )
            .unwrap(),
        );
    }
    b.tx.push(
        from_value(
            json!({"id":"coffee","name":"Кофе","account":"card","date":today.pred_opt().unwrap(),
        "amount":-700,"kind":"expense","category":"Кафе"}),
        )
        .unwrap(),
    );
    let mut db = pool.begin().await.unwrap();
    persistence::save(&mut db, &Book::default(), &b, "setup", "", "")
        .await
        .ok()
        .unwrap();
    db.commit().await.unwrap();
    for period in [month, start] {
        let q = HashMap::from([("month".into(), ym(period)), ("days".into(), "31".into())]);
        let res = read(pool.clone(), "dashboard", &q).await.ok().unwrap();
        let body = axum::body::to_bytes(res.into_body(), 1024 * 1024)
            .await
            .unwrap();
        let data: Value = serde_json::from_slice(&body).unwrap();
        if period == month {
            assert_eq!(data["loan_hint"]["percent"], 75);
            assert_eq!(data["card_hint"], json!({"card":77500,"available":1200000}));
            assert_eq!(data["category_hint"]["percent"], 18);
            assert_eq!(data["payday_hint"]["days"], 7);
            assert!(data["payday_hint"]["remaining"].is_number());
        } else {
            assert!(data.get("loan_hint").is_none());
            assert!(data.get("card_hint").is_none());
            assert!(data.get("category_hint").is_none());
            assert!(data.get("payday_hint").is_none());
        }
    }
}
