use argon2::{
    Argon2, PasswordHasher, PasswordVerifier,
    password_hash::{PasswordHash, SaltString, rand_core::OsRng},
};
use axum::{
    Json, Router,
    body::Bytes,
    extract::{DefaultBodyLimit, Path, Query, State},
    http::{HeaderMap, Method, StatusCode, header},
    response::{IntoResponse, Response},
    routing::any,
};
use catyq_domain::*;
use catyq_import::{Profile, Row};
use chrono::{Timelike, Utc};
use serde_json::{Value, from_value, json};
use sha2::{Digest, Sha256};
use sqlx::{PgPool, Postgres, Transaction};
use std::{
    collections::{HashMap, HashSet},
    env,
    time::Duration,
};
use tokio::io::AsyncWriteExt;
use tower_http::{services::ServeDir, set_header::SetResponseHeaderLayer};
use uuid::Uuid;
type Db<'a> = Transaction<'a, Postgres>;
type R<T> = std::result::Result<T, Error>;
mod contract;
use contract::{CONFLICT, Error, LOGIN, Receipt, RequestStatus};
fn id() -> String {
    Uuid::new_v4().simple().to_string()
}
fn hash(s: impl AsRef<[u8]>) -> String {
    format!("{:x}", Sha256::digest(s.as_ref()))
}
fn value<'a>(v: &'a Value, k: &str) -> &'a str {
    v[k].as_str().unwrap_or("")
}
fn hdr<'a>(h: &'a HeaderMap, k: &str) -> &'a str {
    h.get(k).and_then(|v| v.to_str().ok()).unwrap_or("")
}
fn cookie(token: &str) -> String {
    format!(
        "catyq={token}; HttpOnly; SameSite=Strict; Path=/; Max-Age={}{}",
        if token.is_empty() { 0 } else { 86400 },
        if env::var("CATYQ_LOCAL").as_deref() == Ok("1") {
            ""
        } else {
            "; Secure"
        }
    )
}
async fn session(db: &PgPool, mobile: bool) -> R<Response> {
    let token = id();
    let refresh = id();
    sqlx::query(
        "insert into sessions(token,refresh,expires) values($1,$2,now()+$3*interval '1 second')",
    )
    .bind(hash(&token))
    .bind(if mobile { Some(hash(&refresh)) } else { None })
    .bind(if mobile { 900i32 } else { 86400 })
    .execute(db)
    .await?;
    if mobile {
        Ok(Json(json!({"access":token,"refresh":refresh})).into_response())
    } else {
        Ok((
            [(header::SET_COOKIE, cookie(&token))],
            Json(json!({"ok":true})),
        )
            .into_response())
    }
}
async fn load(db: &mut Db<'_>, write: bool) -> R<(i64, Book)> {
    let (version, v): (i64, Value) = sqlx::query_as(if write {
        "select version,data from owner where id=1 for update"
    } else {
        "select version,data from owner where id=1 for share"
    })
    .fetch_one(&mut **db)
    .await?;
    let mut b: Book = from_value(v)?;
    let tx: Vec<Value> =
        sqlx::query_scalar("select data from entries order by day desc,created desc")
            .fetch_all(&mut **db)
            .await?;
    b.tx = tx
        .into_iter()
        .map(from_value)
        .collect::<std::result::Result<_, _>>()?;
    Ok((version, b))
}
async fn save(db: &mut Db<'_>, old: &Book, b: &Book, path: &str, key: &str, digest: &str) -> R<()> {
    b.validate()?;
    let prev: HashMap<_, _> = old.tx.iter().map(|t| (&t.id, t)).collect();
    let current: HashMap<_, _> = b.tx.iter().map(|t| (&t.id, t)).collect();
    for t in old.tx.iter().chain(&b.tx) {
        if prev.get(&t.id) != current.get(&t.id)
            && old.plans.get(&ym(t.date)).is_some_and(|p| p.closed)
            && b.plans.get(&ym(t.date)).is_none_or(|p| p.closed)
        {
            return Err("Сначала откройте закрытый месяц для пересмотра".into());
        }
    }
    let removed: Vec<_> = prev
        .keys()
        .filter(|k| !current.contains_key(**k))
        .map(|k| k.as_str())
        .collect();
    sqlx::query("delete from entries where id=any($1)")
        .bind(removed)
        .execute(&mut **db)
        .await?;
    let changed: Vec<_> =
        b.tx.iter()
            .filter(|t| prev.get(&t.id).copied() != Some(*t))
            .collect();
    for chunk in changed.chunks(1000) {
        let mut q = sqlx::QueryBuilder::new("insert into entries(id,day,amount,data) ");
        q.push_values(chunk, |mut row, t| {
            row.push_bind(&t.id)
                .push_bind(t.date)
                .push_bind(t.amount)
                .push_bind(json!(t));
        });
        q.push(" on conflict(id) do update set data=excluded.data,amount=excluded.amount,day=excluded.day,version=entries.version+1,modified=now()");
        q.build().execute(&mut **db).await?;
    }
    let version: i64 = sqlx::query_scalar(
        "update owner set data=$1,version=version+1 where id=1 returning version",
    )
    .bind(json!(b))
    .fetch_one(&mut **db)
    .await?;
    history::record(db, old, b, version).await?;
    sqlx::query("insert into audit(version,action,key,digest) values($1,$2,$3,$4)")
        .bind(version)
        .bind(path)
        .bind(if key.is_empty() { None } else { Some(key) })
        .bind(digest)
        .execute(&mut **db)
        .await?;
    Ok(())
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
async fn endpoint(
    State(pool): State<PgPool>,
    Path(path): Path<String>,
    Query(q): Query<HashMap<String, String>>,
    method: Method,
    h: HeaderMap,
    body: Bytes,
) -> R<Response> {
    let parts: Vec<_> = path.split('/').collect();
    if let Some(response) = contract::method_error(&parts, &method) {
        return Ok(response);
    }
    let get = method == Method::GET;
    if !get && hdr(&h, "x-catyq") != "1" {
        return Err(Error::new(403, "Неверный запрос").at("X-Catyq"));
    }
    let upload = path == "imports" && !get;
    let mut v: Value = if upload || body.is_empty() {
        json!({})
    } else {
        serde_json::from_slice(&body)?
    };
    if path == "auth/login" && method == Method::POST {
        let attempts:i64=sqlx::query_scalar("insert into attempts(bucket) values(date_trunc('minute',now())) on conflict(bucket) do update set n=attempts.n+1 returning n").fetch_one(&pool).await?;
        if attempts > 10 {
            return Err(Error::new(429, "Повторите вход через минуту"));
        }
        let pw = value(&v, "password").to_owned();
        let stored: String = sqlx::query_scalar("select password from owner")
            .fetch_one(&pool)
            .await?;
        if !tokio::task::spawn_blocking(move || {
            PasswordHash::new(&stored)
                .is_ok_and(|s| Argon2::default().verify_password(pw.as_bytes(), &s).is_ok())
        })
        .await
        .unwrap_or(false)
        {
            return Err(Error::new(401, "Неверный пароль"));
        }
        return session(&pool, v["mobile"] == true).await;
    }
    if path == "auth/refresh" && method == Method::POST {
        if sqlx::query("delete from sessions where refresh=$1 and created>now()-interval '30 days'")
            .bind(hash(value(&v, "refresh")))
            .execute(&pool)
            .await?
            .rows_affected()
            == 0
        {
            return Err(LOGIN);
        }
        return session(&pool, true).await;
    }
    let token = hash(
        hdr(&h, "authorization")
            .strip_prefix("Bearer ")
            .or_else(|| {
                hdr(&h, "cookie")
                    .split(';')
                    .find_map(|s| s.trim().strip_prefix("catyq="))
            })
            .unwrap_or(""),
    );
    if !sqlx::query_scalar::<_, bool>(
        "select exists(select 1 from sessions where token=$1 and expires>now())",
    )
    .bind(&token)
    .fetch_one(&pool)
    .await?
    {
        return Err(LOGIN);
    }
    if matches!(path.as_str(), "auth/logout" | "auth/revoke-all") && !get {
        sqlx::query("delete from sessions where token=$1 or $2")
            .bind(token)
            .bind(path.ends_with("all"))
            .execute(&pool)
            .await?;
        return Ok(([(header::SET_COOKIE, cookie(""))], Json(json!({}))).into_response());
    }
    if path == "openapi.json" {
        return Ok(Json(serde_json::from_str::<Value>(include_str!(
            "../openapi.json"
        ))?)
        .into_response());
    }
    if get && let Some(job) = path.strip_prefix("imports/") {
        return Ok(Json(imports::status(&pool, job).await?).into_response());
    }
    if get && let Some(key) = path.strip_prefix("requests/") {
        let version: Option<i64> = sqlx::query_scalar("select version from audit where key=$1")
            .bind(key)
            .fetch_optional(&pool)
            .await?;
        return Ok(Json(RequestStatus { version }).into_response());
    }
    if path == "history" && get {
        return Ok(Json(history::list(&pool, &q).await?).into_response());
    }
    let minute = Utc::now().timestamp().div_euclid(60);
    let requested = q.get("month").cloned().unwrap_or_default();
    if get && path == "dashboard" {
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
    let preview = path.starts_with("imports/") && path.ends_with("/preview")
        || matches!(
            path.as_str(),
            "scenarios/preview" | "routes/preview" | "rules/preview"
        );
    let mut db = pool.begin().await?;
    let (version, mut b) = load(&mut db, !get && !preview).await?;
    let now = Utc::now().with_timezone(&b.zone.parse().unwrap_or(chrono_tz::Europe::Moscow));
    let today = now.date_naive();
    let m = q
        .get("month")
        .filter(|s| !s.is_empty())
        .cloned()
        .unwrap_or_else(|| ym(today));
    first(&m).map_err(|msg| Error::from(msg).at("month"))?;
    if path == "reactions/claim" && method == Method::POST {
        let mut mood = None;
        if (6..22).contains(&now.hour())
            && !b.accounts.iter().any(|a| {
                a.checked
                    .is_some_and(|d| d < today - chrono::Days::new(b.freshness()))
            })
            && !b.accounts.is_empty()
            && b.dashboard(&ym(today), today, now.hour())?["free"]
                .as_i64()
                .unwrap()
                >= 0
        {
            mood = reactions::claim(&mut db).await?;
        }
        db.commit().await?;
        return Ok(Json(json!({"mood":mood})).into_response());
    }
    let key = hdr(&h, "idempotency-key");
    let digest = hash(
        [
            path.as_bytes(),
            q.get("month").map_or("", String::as_str).as_bytes(),
            &body,
        ]
        .concat(),
    );
    if get {
        let frozen = if b.plans.get(&m).is_some_and(|p| p.closed) && !q.contains_key("days") {
            history::frozen(&mut db, &m).await?
        } else {
            None
        };
        db.commit().await?;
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
                    if last.is_some_and(|v| {
                        v < Utc::now() - chrono::Duration::days(b.freshness() as i64)
                    }) {
                        d["alerts"]
                            .as_array_mut()
                            .unwrap()
                            .push(json!("Выписка устарела"));
                        d["stale"] = json!(true)
                    }
                }
                let dir = env::var_os("BACKUP_DIR").map(std::path::PathBuf::from);
                let (stale, verified) = backup::status(&pool, dir.as_deref()).await?;
                d["backup_stale"] = json!(stale);
                d["backup_verified_at"] = json!(verified);
                d["imports"]=json!(sqlx::query_scalar::<_,Value>("select jsonb_build_object('id',id,'account',account,'applied',applied,'created',created,'count',jsonb_array_length(data->'rows')) from batches where applied or created>now()-interval '24 hours' order by created desc limit 25").fetch_all(&pool).await?);
                d
            }
            ["cashflow"] => d["flow"].take(),
            ["transactions"] => json!(
                b.tx.iter()
                    .filter(|t| q.get("month").is_none_or(|k| ym(t.date) == *k)
                        && q.get("account").is_none_or(|k| t.account == *k)
                        && q.get("search")
                            .is_none_or(|k| t.name.to_lowercase().contains(&k.to_lowercase())))
                    .skip(q.get("offset").and_then(|n| n.parse().ok()).unwrap_or(0))
                    .take(500)
                    .collect::<Vec<_>>()
            ),
            ["plans", month] => json!(b.plan(month)?),
            ["accounts" | "goals" | "rules" | "schedules"] => json!(b)[&path].take(),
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
        if path == "dashboard" {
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
        return Ok(Json(data).into_response());
    }
    if upload {
        db.commit().await?;
        return imports::start(pool, b, q, body, version).await;
    }
    if key.is_empty() && (path == "transactions" || path.ends_with("/apply")) {
        return Err(Error::new(422, "Нужен ключ операции").at("Idempotency-Key"));
    }
    if !key.is_empty()
        && let Some((prev, n)) =
            sqlx::query_as::<_, (String, i64)>("select digest,version from audit where key=$1")
                .bind(key)
                .fetch_optional(&mut *db)
                .await?
    {
        if prev != digest {
            return Err(CONFLICT.at("Idempotency-Key"));
        }
        return Ok(Json(Receipt { version: n }).into_response());
    }
    if v["version"].as_i64().is_none_or(|n| n < 0) {
        return Err(Error::new(422, "Укажите версию данных").at("version"));
    }
    if matches!(
        parts.as_slice(),
        ["setup"]
            | ["transactions"]
            | ["transactions", _]
            | ["imports", _, "apply" | "undo" | "preview"]
            | ["plans", _, "close" | "reopen"]
    ) && !v["data"].is_object()
    {
        return Err(Error::new(422, "Проверьте данные операции").at("data"));
    }
    if v["version"] != version
        && !(method == Method::PATCH
            && history::matches(
                &mut db,
                &parts,
                &m,
                v["version"].as_i64().unwrap_or(-1),
                version,
            )
            .await?)
    {
        return Err(CONFLICT.at("version"));
    }
    let old = b.clone();
    let m = if parts.first() == Some(&"plans") && parts.len() > 1 {
        parts[1].to_owned()
    } else {
        m
    };
    let mut p = b.plan(&m)?;
    let mut update_plan = false;
    let mut data = v["data"].take();
    if data.is_object() && value(&data, "id").is_empty() {
        data["id"] = json!(parts.get(1).map(|s| s.to_string()).unwrap_or_else(id))
    }
    let check = |p: &Plan| -> R<()> {
        if p.closed {
            Err("Месяц закрыт".into())
        } else {
            Ok(())
        }
    };
    macro_rules! upsert {
        ($list:expr,$ty:ty) => {{
            let record: $ty = from_value(data)?;
            if method == Method::PATCH && parts.get(1).copied() != Some(record.id.as_str()) {
                return Err(CONFLICT);
            }
            if method == Method::PATCH && !$list.iter().any(|a| a.id == record.id) {
                return Err("Запись не найдена".into());
            }
            if let Some(idx) = $list.iter().position(|a| a.id == record.id) {
                if method == Method::POST && !preview {
                    return Err(CONFLICT);
                }
                $list[idx] = record
            } else {
                $list.push(record)
            }
        }};
    }
    match parts.as_slice() {
        ["setup"] if b.accounts.is_empty() => {
            b = from_value(data)?;
            b.zone
                .parse::<chrono_tz::Tz>()
                .map_err(|_| "Неверный часовой пояс")?;
            b.plans.clear();
            b.validate()?;
            let month = ym(b.start);
            b.plans.insert(month.clone(), b.plan(&month)?);
            let current = ym(today);
            if b.start <= today {
                b.plans.insert(current.clone(), b.plan(&current)?);
            }
        }
        ["transactions"] | ["transactions", _] => {
            if method == Method::DELETE {
                if parts.get(1).copied() != Some(value(&data, "id")) {
                    return Err(CONFLICT);
                }
                b.tx.retain(|t| t.id != value(&data, "id"))
            } else {
                contract::transaction_fields(&data, &b)?;
                data["name"] = json!(catyq_import::clean(value(&data, "name")));
                data["manual"] = json!(true);
                data["note"] = json!(catyq_import::clean(value(&data, "note")));
                if data["kind"] == "refund"
                    && let Some(o) = b.tx.iter().find(|t| t.id == value(&data, "original"))
                {
                    data["category"] = json!(o.category)
                }
                if let Some(t) = b.tx.iter().find(|t| t.id == value(&data, "id")) {
                    data["batch"] = json!(t.batch);
                    data["external"] = json!(t.external)
                } else {
                    data["batch"] = json!("")
                }
                upsert!(b.tx, Tx)
            }
        }
        ["preferences"] => {
            b.preferences = from_value(data)?;
        }
        ["routes"] | ["routes", "preview"] => {
            let mut lines: Vec<Item> = from_value(data["lines"].clone())?;
            let route = id();
            for i in &mut lines {
                i.id = id()
            }
            let months: std::collections::BTreeSet<_> =
                lines.iter().filter_map(|i| i.date.map(ym)).collect();
            b.route(lines, &route)?;
            if preview {
                let mut result = vec![];
                for month in months {
                    let prev = old.dashboard(&month, today, now.hour())?;
                    let next = b.dashboard(&month, today, now.hour())?;
                    result.push(json!({"month":month,"before":prev["free"],"after":next["free"],"lines":next["items"].as_array().unwrap().iter().filter(|i|i["route"]==route).collect::<Vec<_>>()}))
                }
                return Ok(Json(json!({"months":result})).into_response());
            }
        }
        ["routes", route, action] if matches!(*action, "close" | "cancel") => {
            for plan in b.plans.values_mut() {
                for i in plan
                    .items
                    .iter_mut()
                    .filter(|i| i.route == *route && !i.route.is_empty())
                {
                    if plan.closed {
                        return Err("Месяц закрыт".into());
                    }
                    i.status = if *action == "close" {
                        "closed"
                    } else {
                        "cancelled"
                    }
                    .into()
                }
            }
        }
        ["rules", "preview"] => {
            return Ok(Json(json!({"changes":b.recategorize()})).into_response());
        }
        ["rules", "apply"] => history::apply_rules(&mut b, &data["ids"])?,
        ["categories"] => {
            let ids = data["ids"].as_array().ok_or("Выберите операции")?;
            let category = value(&data, "category");
            if category.trim().is_empty() {
                return Err("Укажите категорию".into());
            }
            for t in &mut b.tx {
                if ids.iter().any(|k| k == &t.id) {
                    if t.kind != "expense" || !t.parts.is_empty() {
                        return Err("Разделённые чеки изменяйте отдельно".into());
                    }
                    t.category = category.into();
                    t.manual = true;
                }
            }
        }
        ["accounts"] | ["accounts", _] => upsert!(b.accounts, Account),
        ["goals"] | ["goals", _] => upsert!(b.goals, Goal),
        ["rules"] | ["rules", _] => upsert!(b.rules, Rule),
        ["schedules"] | ["schedules", _] => {
            b.schedules = from_value(data)?;
        }
        ["loans"] | ["loans", _] => {
            b.loan_end = value(&data, "loan_end").into();
            b.debt = data["debt"].as_i64();
            b.last_payment = data["last_payment"].as_i64();
            b.raised = data["raised"] == true;
            if data["payments"].is_array() {
                b.loan_payments = from_value(data["payments"].clone())?;
            }
            if let Some(last) = b.loan_payments.iter().max_by_key(|p| p.date) {
                b.loan_end = ym(last.date);
                b.last_payment = Some(last.amount);
            }
            b.validate_extra()?;
            history::rebuild_loan(&mut b, today)?;
        }
        ["plans", month] if *month == m => {
            check(&p)?;
            let mut next: Plan = from_value(data)?;
            next.closed = false;
            next.baseline = p.baseline;
            p = next;
            update_plan = true
        }
        ["plans", month, action] if *month == m && matches!(*action, "close" | "reopen") => {
            if p.closed == (*action == "close") {
                return Err(CONFLICT);
            }
            p.closed = *action == "close";
            update_plan = true
        }
        ["events"] | ["events", _] | ["scenarios", "preview"] => {
            check(&p)?;
            if !data["trip"].is_null() {
                data["amount"] = json!(from_value::<Trip>(data["trip"].clone())?.cost()?)
            }
            upsert!(p.items, Item);
            update_plan = true
        }
        ["plan-items", item, "move"] => {
            b.move_remaining(&m, item, from_value(data["date"].clone())?, id())?;
        }
        ["plan-items", item, "match"] => {
            check(&p)?;
            let t =
                b.tx.iter_mut()
                    .find(|t| t.id == value(&data, "transaction") && ym(t.date) == m)
                    .ok_or("Операция не найдена")?;
            if !t.parts.is_empty() || !t.item.is_empty() {
                return Err("Проверьте существующую привязку".into());
            }
            t.item = item.to_string();
        }
        ["transfers", "link"] => {
            let (a, c) = (value(&data, "first"), value(&data, "second"));
            let one =
                b.tx.iter()
                    .find(|t| t.id == a)
                    .ok_or("Нет операции")?
                    .clone();
            let two =
                b.tx.iter()
                    .find(|t| t.id == c)
                    .ok_or("Нет второй операции")?;
            if [&one, two].iter().any(|t| {
                !t.parts.is_empty()
                    || !t.original.is_empty()
                    || !t.peer.is_empty()
                    || !t.goal.is_empty()
                    || !t.item.is_empty()
            }) {
                return Err("Сначала проверьте существующую привязку или разделение чека".into());
            }
            if one.amount != -two.amount
                || one.account == two.account
                || (one.date - two.date).num_days().abs() > 3
            {
                return Err("Переводы не совпадают".into());
            }
            for t in b.tx.iter_mut().filter(|t| t.id == a || t.id == c) {
                t.kind = "transfer".into();
                t.peer.clear();
                t.item.clear();
                t.original = if t.id == a { c } else { a }.into()
            }
        }
        ["imports", batch, "preview"] => {
            data["reopen"] = json!(true);
            imports::apply(&mut db, &mut b, batch, "apply", &data, version).await?;
            b.apply_funding()?;
            b.validate()?;
            let mut changes = vec![];
            for (m, _) in old
                .plans
                .iter()
                .filter(|(k, p)| p.closed && b.plans.get(*k).is_some_and(|next| !next.closed))
            {
                let before = history::frozen(&mut db, m).await?.unwrap_or(old.dashboard(
                    m,
                    today,
                    now.hour(),
                )?);
                let after = b.dashboard(m, today, now.hour())?;
                changes.push(json!({"month":m,"before":before["gross"],"after":after["gross"],"old_free":before["free"],"free":after["free"],"count":after["rows"].as_array().unwrap().len()-before["rows"].as_array().unwrap().len()}));
            }
            db.rollback().await?;
            return Ok(Json(json!({"changes":changes})).into_response());
        }
        ["imports", batch, action] => {
            imports::apply(&mut db, &mut b, batch, action, &data, version).await?
        }
        _ => return Err(Error::new(404, "Действие недоступно")),
    }
    if update_plan {
        b.plans.insert(m.clone(), p);
    }
    b.apply_funding()?;
    if preview {
        return Ok(Json(b.dashboard(&m, today, now.hour())?).into_response());
    }
    save(&mut db, &old, &b, &path, key, &digest).await?;
    if path.ends_with("/close") && path.starts_with("plans/") {
        history::close(&mut db, &b, &m, today, now.hour(), version + 1).await?
    }
    reactions::record(&mut db, &old, &b, today).await?;
    db.commit().await?;
    if path == "setup" {
        backup::SETUP_DONE.notify_one();
    }
    Ok(Json(Receipt {
        version: version + 1,
    })
    .into_response())
}
mod backup;
mod history;
mod imports;
mod reactions;
fn main() {
    if env::args().nth(1).as_deref() == Some("parse") {
        imports::worker();
        return;
    }
    tokio::runtime::Builder::new_multi_thread()
        .worker_threads(2)
        .enable_all()
        .build()
        .unwrap()
        .block_on(server())
}
async fn server() {
    if env::args().nth(1).as_deref() == Some("hash") {
        let mut p = String::new();
        std::io::stdin().read_line(&mut p).unwrap();
        assert!(p.trim_end().chars().count() >= 12, "Минимум 12 символов");
        println!(
            "{}",
            Argon2::default()
                .hash_password(p.trim_end().as_bytes(), &SaltString::generate(&mut OsRng))
                .unwrap()
        );
        return;
    }
    tracing_subscriber::fmt::init();
    let db = PgPool::connect(&env::var("DATABASE_URL").expect("DATABASE_URL"))
        .await
        .expect("PostgreSQL");
    sqlx::migrate!().run(&db).await.unwrap();
    if env::args().nth(1).as_deref() == Some("restore") {
        backup::restore(
            &db,
            std::path::Path::new(&env::args().nth(2).expect("path")),
        )
        .await
        .expect("restore");
        return;
    }
    if env::args().nth(1).as_deref() == Some("backup") {
        println!(
            "{}",
            backup::backup(
                &db,
                std::path::Path::new(&env::var("BACKUP_DIR").expect("BACKUP_DIR"))
            )
            .await
            .expect("backup")
            .display()
        );
        return;
    }
    if env::args().nth(1).as_deref() == Some("verify-backup") {
        let dir = env::var("BACKUP_DIR").expect("BACKUP_DIR");
        if backup::verify_latest(&db, std::path::Path::new(&dir))
            .await
            .is_err()
        {
            eprintln!("Не удалось проверить последнюю резервную копию");
            std::process::exit(1);
        }
        println!("Пробное восстановление успешно");
        return;
    }
    let hash =
        std::fs::read_to_string(env::var("PASSWORD_FILE").unwrap_or_else(|_| "owner.hash".into()))
            .expect("PASSWORD_FILE");
    assert!(hash.starts_with("$argon2id$"));
    sqlx::query("insert into owner(password) values($1) on conflict do nothing")
        .bind(hash.trim())
        .execute(&db)
        .await
        .unwrap();
    sqlx::query("update import_jobs set finished=true,error='Обработка прервана. Загрузите файл повторно' where not finished").execute(&db).await.unwrap();
    if let Ok(dir) = env::var("BACKUP_DIR") {
        tokio::spawn(backup::daily(db.clone(), dir.into()));
    }
    let pool = db.clone();
    tokio::spawn(async move {
        loop {
            if maintenance(&pool).await.is_err() {
                eprintln!("Ошибка фонового обслуживания");
            }
            tokio::time::sleep(Duration::from_secs(60)).await
        }
    });
    let app = Router::new()
        .route("/api/v1/{*path}", any(endpoint))
        .with_state(db)
        .fallback_service(ServeDir::new(
            env::var("WEB_DIR").unwrap_or_else(|_| "../frontend/out-v2".into()),
        ))
        .layer(DefaultBodyLimit::max(21 * 1024 * 1024))
        .layer(SetResponseHeaderLayer::overriding(
            header::CACHE_CONTROL,
            "no-store".parse::<header::HeaderValue>().unwrap(),
        ));
    let listener =
        tokio::net::TcpListener::bind(env::var("BIND").unwrap_or_else(|_| "127.0.0.1:8787".into()))
            .await
            .unwrap();
    axum::serve(listener, app).await.unwrap()
}
async fn maintenance(pool: &PgPool) -> R<()> {
    sqlx::query("delete from import_jobs where created<now()-interval '24 hours'")
        .execute(pool)
        .await?;
    sqlx::query("delete from attempts where bucket<now()-interval '1 day'")
        .execute(pool)
        .await?;
    sqlx::query("delete from batches where not applied and created<now()-interval '24 hours'")
        .execute(pool)
        .await?;
    sqlx::query("delete from sessions where created<now()-interval '30 days' or (refresh is null and expires<now())").execute(pool).await?;
    let mut db = pool.begin().await?;
    let (v, ver): (Value, i64) =
        sqlx::query_as("select data,version from owner where id=1 for update")
            .fetch_one(&mut *db)
            .await?;
    let mut b: Book = from_value(v)?;
    let now = Utc::now()
        .with_timezone(&b.zone.parse().unwrap_or(chrono_tz::Europe::Moscow))
        .date_naive();
    let m = ym(now);
    if !b.accounts.is_empty() && !b.plans.contains_key(&m) && b.start <= now {
        let old = b.clone();
        b.plans.insert(m.clone(), b.plan(&m)?);
        history::record(&mut db, &old, &b, ver + 1).await?;
        sqlx::query("update owner set data=$1,version=version+1")
            .bind(json!(b))
            .execute(&mut *db)
            .await?;
    }
    db.commit().await?;
    Ok(())
}
