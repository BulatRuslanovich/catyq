use super::*;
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
    let now = Utc::now().with_timezone(&b.zone.parse().unwrap_or(chrono_tz::Europe::Moscow));
    let today = now.date_naive();
    let m = q
        .get("month")
        .filter(|s| !s.is_empty())
        .cloned()
        .unwrap_or_else(|| ym(today));
    first(&m).map_err(|msg| Error::from(msg).at("month"))?;
    let frozen = if b.plans.get(&m).is_some_and(|p| p.closed) && !q.contains_key("days") {
        history::frozen(&mut db, &m).await?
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
        json!({"setup":true,"today":today,"month":m,"plan":Plan::template()})
    } else {
        b.dashboard(&m, today, now.hour())?
    };
    d["version"] = json!(version);
    d["book"] = json!(b);
    let data = match parts.as_slice() {
        ["dashboard"] | ["reports"] => {
            if !b.accounts.is_empty() {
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
