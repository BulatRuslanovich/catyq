use super::*;

mod batch;
mod reader;

#[cfg(test)]
mod tests;

pub(crate) use batch::{apply, changed_months};
pub(crate) use reader::worker;

// Candidates are already grouped by account, transaction day and signed amount.
// Consume each one once. A match always needs an explicit decision before apply.
fn match_candidate<'a>(list: &mut Vec<&'a Tx>, r: &Row, pdf: bool) -> Option<&'a Tx> {
    let index = list
        .iter()
        .enumerate()
        .filter_map(|(i, t)| {
            let rank = if t.batch.is_empty() {
                3
            } else if !r.external.is_empty() && !t.external.is_empty() {
                return None;
            } else if r.name == t.name && r.time == t.time {
                0
            } else if pdf
                && r.posted.is_some()
                && r.posted == t.posted
                && (r.time.is_empty() || t.time.is_empty() || r.time == t.time)
            {
                if r.name == t.name { 1 } else { 2 }
            } else {
                return None;
            };
            Some((rank, i))
        })
        .min()?
        .1;
    Some(list.remove(index))
}

async fn preview(
    pool: &SqlitePool,
    b: Book,
    q: &HashMap<String, String>,
    body: Bytes,
    version: i64,
) -> R<Value> {
    let account = q.get("account").ok_or("Выберите счёт")?;
    if !b.accounts.iter().any(|a| &a.id == account) {
        return Err("Нет счёта".into());
    }
    let is_pdf = body.starts_with(b"%PDF-");
    let file = hash(&body);
    if let Some(data) = sqlx::query_scalar::<_, Value>(
        "select data from batches where account=$1 and file=$2 and applied",
    )
    .bind(account)
    .bind(&file)
    .fetch_optional(pool)
    .await?
    {
        return Ok(data);
    }
    let p: Profile = serde_json::from_str(q.get("profile").map(String::as_str).unwrap_or("{}"))?;
    let parsed = reader::parse(body, &p).await?;
    let mut rows = match parsed {
        Ok(r) => r,
        Err(s) => {
            return Ok(json!({"message":s,"code":422,"field":"file"}));
        }
    };
    let signature = if is_pdf {
        String::new()
    } else {
        let headers = std::mem::take(&mut rows.first_mut().ok_or("Нет строк")?.headers);
        hash(serde_json::to_vec(&headers)?)
    };
    let (inc, out) = catyq_import::totals(&rows);
    let batch = id();
    let mut result = vec![];
    let mut seen = HashSet::new();
    let mut candidates = HashMap::new();
    for t in b.tx.iter().filter(|t| &t.account == account) {
        if !t.external.is_empty() {
            seen.insert(t.external.clone());
        }
        candidates
            .entry((t.date, t.amount))
            .or_insert_with(Vec::new)
            .push(t)
    }
    let mut by_amount = HashMap::new();
    for t in b.tx.iter().filter(|t| {
        &t.account != account
            && t.original.is_empty()
            && t.item.is_empty()
            && t.parts.is_empty()
            && t.goal.is_empty()
            && t.peer.is_empty()
            && !b.plans.get(&ym(t.date)).is_some_and(|p| p.closed)
    }) {
        by_amount
            .entry((t.amount, t.date))
            .or_insert_with(Vec::new)
            .push(t);
    }
    let mut scheduled = HashMap::new();
    for (m, plan) in &b.plans {
        if plan.closed {
            continue;
        }
        for item in plan.items.iter().filter(|i| {
            i.account == *account
                && i.date.is_some()
                && !i.merchant.trim().is_empty()
                && !i.inactive()
                && !b.is_final(m, i)
        }) {
            let due = item.amount - b.payment(m, item).0;
            if due > 0 {
                scheduled
                    .entry((
                        item.date.unwrap(),
                        if item.kind == "income" { due } else { -due },
                        item.merchant.trim().to_lowercase(),
                    ))
                    .or_insert_with(Vec::new)
                    .push(json!({"id":item.id,"name":item.name}));
            }
        }
    }
    let mut closed = std::collections::BTreeSet::new();
    let savings: Vec<_> = b
        .accounts
        .iter()
        .filter(|a| a.kind == "saving" && &a.id != account)
        .map(|a| &a.id)
        .collect();
    let card = b
        .accounts
        .iter()
        .any(|a| &a.id == account && a.kind == "card");
    for r in rows {
        let duplicate = !r.external.is_empty() && !seen.insert(r.external.clone());
        let candidate = if duplicate {
            None
        } else {
            candidates
                .get_mut(&(r.date, r.amount))
                .and_then(|list| match_candidate(list, &r, is_pdf))
        };
        let kind = if r.amount > 0 { "unknown" } else { "expense" };
        let rule = b.rule_for(account, kind, &r.name);
        let cat = rule
            .map(|r| r.category.as_str())
            .unwrap_or_else(|| catyq_import::category(&r.name));
        let cat = if b.preferences.archived.iter().any(|c| c == cat) {
            "Без категории"
        } else {
            cat
        };
        let mut t = json!(r);
        for (k, v) in [
            ("id", id()),
            ("kind", kind.into()),
            ("account", account.clone()),
            ("category", cat.into()),
            ("batch", batch.clone()),
        ] {
            t[k] = json!(v)
        }
        t["duplicate"] = json!(duplicate);
        t["candidate"] = json!(candidate.map(|t| &t.id));
        if let Some(existing) = candidate {
            t["existing_name"] = json!(existing.name);
            t["same_import"] = json!(
                !existing.batch.is_empty()
                    && existing.name == r.name
                    && existing.posted.is_some()
                    && existing.posted == r.posted
            );
        }
        if !duplicate {
            if b.plans.get(&ym(r.date)).is_some_and(|plan| plan.closed) {
                closed.insert(ym(r.date));
            } else if t["candidate"].is_null() {
                if let Some(matches) =
                    scheduled.get(&(r.date, r.amount, r.name.trim().to_lowercase()))
                {
                    t["matches"] = json!(matches);
                }
                let transfers: Vec<_> = (-3..=3)
                    .flat_map(|offset| {
                        by_amount
                            .get(&(-r.amount, r.date + chrono::Duration::days(offset)))
                            .into_iter()
                            .flatten()
                    })
                    .take(10)
                    .map(|v| json!({"id":v.id,"account":v.account,"name":v.name,"date":v.date}))
                    .collect();
                // A card-only statement can account for both sides. Prefer linking
                // an actual counter-entry if the other statement is already here.
                if card && r.amount > 0 && !savings.is_empty() {
                    let sources: Vec<_> = savings
                        .iter()
                        .filter(|id| !transfers.iter().any(|t| t["account"] == id.as_str()))
                        .collect();
                    if !sources.is_empty() {
                        t["sources"] = json!(sources);
                    }
                }
                if !transfers.is_empty() {
                    t["transfers"] = json!(transfers)
                }
            }
        }
        result.push(t)
    }
    let mut profile = json!(p);
    profile["signature"] = json!(signature);
    for k in ["total_in", "total_out"] {
        profile.as_object_mut().unwrap().remove(k);
    }
    let dates = || result.iter().filter_map(|row| row["date"].as_str());
    let data = json!({
     "period":[dates().min(),dates().max()],
     "pdf":is_pdf, "profile":profile, "account":account,
     "closed":closed, "id":batch, "version":version,
     "verified":is_pdf || (p.total_in.is_some() && p.total_out.is_some()),
     "income":inc, "out":out, "rows":result, "applied":false
    });
    sqlx::query("insert into batches(id,account,file,data) values($1,$2,$3,$4)")
        .bind(&batch)
        .bind(account)
        .bind(file)
        .bind(&data)
        .execute(pool)
        .await?;
    dashboard::invalidate();
    Ok(data)
}

pub async fn start(
    pool: SqlitePool,
    b: Book,
    q: HashMap<String, String>,
    body: Bytes,
    version: i64,
) -> R<Response> {
    if q.get("async").is_none_or(|v| v != "1") {
        let data = preview(&pool, b, &q, body, version).await?;
        return Ok((
            if data["code"] == 422 {
                StatusCode::UNPROCESSABLE_ENTITY
            } else {
                StatusCode::OK
            },
            Json(data),
        )
            .into_response());
    }
    let job = id();
    sqlx::query("insert into import_jobs(id) values($1)")
        .bind(&job)
        .execute(&pool)
        .await?;
    let ack = json!({"id":job,"status":"processing"});
    tokio::spawn(async move {
        let data = match preview(&pool, b, &q, body, version).await {
            Ok(v) => v,
            Err(e) => json!({"message":e.message}),
        };
        let _ = sqlx::query("update import_jobs set batch=$2,error=$3,finished=true where id=$1")
            .bind(job)
            .bind(data["id"].as_str())
            .bind(data["message"].as_str())
            .execute(&pool)
            .await;
    });
    Ok((StatusCode::ACCEPTED, Json(ack)).into_response())
}

pub async fn status(pool: &SqlitePool, job: &str) -> R<Value> {
    let result = sqlx::query_as::<_, (bool, Option<String>, Option<String>)>(
        "select finished,batch,error from import_jobs
         where id=$1 and created>datetime('now','-1 day')",
    )
    .bind(job)
    .fetch_optional(pool)
    .await?;
    let id = match result {
        Some((false, _, _)) => return Ok(json!({"id":job,"status":"processing"})),
        Some((true, _, Some(message))) => {
            return Ok(json!({"id":job,"status":"error","message":message}));
        }
        Some((true, Some(batch), _)) => batch,
        _ => job.to_owned(),
    };
    let mut v = sqlx::query_scalar::<_, Value>(
        "select data from batches where id=$1 and (applied or created>datetime('now','-1 day'))",
    )
    .bind(id)
    .fetch_optional(pool)
    .await?
    .ok_or("Предпросмотр недоступен")?;
    v["status"] = json!("ready");
    Ok(v)
}
