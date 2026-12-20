use super::*;
use std::collections::BTreeMap;

type Records = BTreeMap<(String, String), Value>;
fn records(b: &Book) -> Records {
    let mut r = Records::new();
    r.insert(("reserve".into(), "owner".into()), json!(b.reserve));
    if !b.reserve_account.is_empty() {
        r.insert(
            ("reserve_account".into(), "owner".into()),
            json!(b.reserve_account),
        );
    }
    for (section, items) in [
        ("accounts", json!(b.accounts)),
        ("rules", json!(b.rules)),
        ("goals", json!(b.goals)),
        ("schedules", json!(b.schedules.items)),
    ] {
        for item in items.as_array().unwrap() {
            r.insert((section.into(), value(item, "id").into()), item.clone());
        }
    }
    for (month, plan) in &b.plans {
        let mut meta = json!(plan);
        meta.as_object_mut().unwrap().remove("items");
        r.insert(("plans".into(), month.clone()), meta);
        for item in &plan.items {
            r.insert(
                ("events".into(), format!("{month}/{}", item.id)),
                json!(item),
            );
        }
        for (cat, limit) in &plan.limits {
            r.insert(("limits".into(), format!("{month}/{cat}")), json!(limit));
        }
    }
    r.insert(
        ("loans".into(), "auto".into()),
        json!({
            "end": b.loan_end, "raised": b.raised, "debt": b.debt,
            "last": b.last_payment, "payments": b.loan_payments
        }),
    );
    r.insert(("preferences".into(), "owner".into()), json!(b.preferences));
    r.insert(("schedules".into(), "template".into()), json!(b.schedules));
    r.insert(("profiles".into(), "owner".into()), json!(b.profiles));
    r
}

pub async fn record(db: &mut Db<'_>, old: &Book, b: &Book, version: i64) -> R<()> {
    let before = records(old);
    let after = records(b);
    let ids: std::collections::BTreeSet<_> = before.keys().chain(after.keys()).collect();
    let mut changes = vec![];
    for key in ids {
        if before.get(key) != after.get(key) {
            changes.push(json!({"section":key.0,"entity":key.1,"previous":before.get(key),"current_data":after.get(key)}))
        }
    }
    let previous: HashMap<_, _> = old.tx.iter().map(|t| (&t.id, t)).collect();
    let current: HashMap<_, _> = b.tx.iter().map(|t| (&t.id, t)).collect();
    for key in previous
        .keys()
        .chain(current.keys().filter(|k| !previous.contains_key(*k)))
    {
        if previous.get(key) != current.get(key) {
            changes.push(json!({"section":"transactions","entity":key,"previous":previous.get(key),"current_data":current.get(key)}))
        }
    }
    for part in changes.chunks(500) {
        sqlx::query(
            "insert into revisions(section,entity,version,previous,current_data)
            select value->>'section',value->>'entity',$1,value->'previous',value->'current_data'
            from json_each($2)",
        )
        .bind(version)
        .bind(json!(part))
        .execute(&mut **db)
        .await?;
    }
    Ok(())
}

pub async fn matches(
    db: &mut Db<'_>,
    parts: &[&str],
    month: &str,
    requested: i64,
    current: i64,
) -> R<bool> {
    if requested == current {
        return Ok(true);
    }
    if requested <= 0 || requested > current {
        return Ok(false);
    }
    let [section, key] = parts else {
        return Ok(false);
    };
    if !matches!(
        *section,
        "accounts" | "transactions" | "goals" | "rules" | "events"
    ) {
        return Ok(false);
    }
    let id = if *section == "events" {
        format!("{month}/{key}")
    } else {
        key.to_string()
    };
    Ok(sqlx::query_scalar(
        "select exists(select 1 from revisions where section=$1 and entity=$2 and version<=$3)
        and not exists(select 1 from revisions where section=$1 and entity=$2 and version>$3)",
    )
    .bind(section)
    .bind(id)
    .bind(requested)
    .fetch_one(&mut **db)
    .await?)
}

pub async fn list(db: &SqlitePool, q: &HashMap<String, String>) -> R<Value> {
    let rows = sqlx::query_scalar::<_, Value>(
        "select json_object(
        'section',section,'entity',entity,'version',version,'modified',modified,
        'previous',json(previous),'current_data',json(current_data))
        from revisions where ($1 is null or section=$1) and ($2 is null or entity=$2)
        order by version desc,section,entity limit 100 offset $3",
    )
    .bind(q.get("section"))
    .bind(q.get("id"))
    .bind(
        q.get("offset")
            .and_then(|v| v.parse::<i64>().ok())
            .unwrap_or_default()
            .max(0),
    )
    .fetch_all(db)
    .await?;
    Ok(json!(rows))
}

pub async fn close(
    db: &mut Db<'_>,
    b: &Book,
    m: &str,
    today: chrono::NaiveDate,
    hour: u32,
    v: i64,
) -> R<()> {
    let mut snapshot = b.dashboard(m, today, hour)?;
    snapshot["closed_version"] = json!(v);
    snapshot["as_of"] = json!(today);
    sqlx::query("insert into closed_months(month,version,snapshot) values($1,$2,$3)")
        .bind(m)
        .bind(v)
        .bind(snapshot)
        .execute(&mut **db)
        .await?;
    Ok(())
}

pub async fn frozen(db: &mut Db<'_>, m: &str) -> R<Option<Value>> {
    Ok(sqlx::query_scalar(
        "select snapshot from closed_months where month=$1 order by version desc limit 1",
    )
    .bind(m)
    .fetch_optional(&mut **db)
    .await?)
}

pub fn apply_rules(b: &mut Book, ids: &Value) -> R<()> {
    let wanted: HashSet<_> = ids
        .as_array()
        .ok_or("Сначала проверьте список")?
        .iter()
        .filter_map(Value::as_str)
        .collect();
    let changes: HashMap<_, _> = b
        .recategorize()
        .into_iter()
        .filter(|v| wanted.contains(value(v, "id")))
        .map(|v| (value(&v, "id").to_owned(), value(&v, "category").to_owned()))
        .collect();
    if changes.len() != wanted.len() || wanted.is_empty() {
        return Err(CONFLICT);
    }
    for t in &mut b.tx {
        if let Some(c) = changes.get(&t.id) {
            t.category = c.clone()
        }
    }
    Ok(())
}

pub fn rebuild_loan(b: &mut Book, today: chrono::NaiveDate) -> R<()> {
    let months: Vec<_> = b
        .plans
        .keys()
        .filter(|m| **m >= ym(today))
        .cloned()
        .collect();
    for m in months {
        let next = b.schedule_for(first(&m)?)?;
        let current = b.plans.get(&m).unwrap();
        if current.closed {
            continue;
        }
        let mut items: Vec<_> = current
            .items
            .iter()
            .filter(|i| i.id != "loan" && !i.id.starts_with("loan@"))
            .cloned()
            .collect();
        for old in &current.items {
            if (old.id == "loan" || old.id.starts_with("loan@"))
                && (b.payment(&m, old).0 > 0 || old.inactive())
            {
                items.push(old.clone())
            }
        }
        for item in next.items {
            if (item.id == "loan" || item.id.starts_with("loan@"))
                && !items.iter().any(|i| i.id == item.id)
            {
                items.push(item)
            }
        }
        let p = b.plans.get_mut(&m).unwrap();
        p.items = items;
        if b.raised && !b.loan_end.is_empty() && m > b.loan_end {
            p.target = 6000000
        }
    }
    Ok(())
}
