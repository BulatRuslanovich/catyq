use super::*;

pub(crate) async fn apply(
    db: &mut Db<'_>,
    b: &mut Book,
    batch: &str,
    action: &str,
    options: &Value,
    version: i64,
) -> R<()> {
    let mut data: Value = sqlx::query_scalar(
        "select data from batches where id=$1 and (applied or created>datetime('now','-1 day'))",
    )
    .bind(batch)
    .fetch_optional(&mut **db)
    .await?
    .ok_or("Пакет недоступен")?;
    if action == "apply" && data["applied"] == false {
        if data["version"] != version {
            return Err(CONFLICT);
        }
        for m in data["closed"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(Value::as_str)
        {
            if options["reopen"] != true {
                return Err("Сначала проверьте изменения закрытого месяца".into());
            }
            b.plans.get_mut(m).ok_or(CONFLICT)?.closed = false;
        }
        if !data["pdf"].as_bool().unwrap_or(false) && data["profile"].is_object() {
            let name = value(options, "profile_name").trim();
            if name.chars().count() > 50 {
                return Err("Слишком длинное имя профиля".into());
            }
            let key = format!(
                "{}:{}",
                value(&data, "account"),
                if name.is_empty() {
                    "Основной"
                } else {
                    name
                }
            );
            let key = if b
                .profiles
                .get(&key)
                .is_some_and(|p| p["signature"] != data["profile"]["signature"])
            {
                format!(
                    "{} · {}",
                    key,
                    value(&data["profile"], "signature")
                        .chars()
                        .take(8)
                        .collect::<String>()
                )
            } else {
                key
            };
            b.profiles.insert(key, data["profile"].clone());
        }
        let mut bound = HashSet::new();
        let mut added = vec![];
        let mut merged = vec![];
        for row in data["rows"].as_array().unwrap() {
            if row["duplicate"] == true {
                continue;
            }
            if !row["candidate"].is_null() {
                match options["decisions"][value(row, "id")].as_str() {
                    Some("skip") => {
                        let t =
                            b.tx.iter_mut()
                                .find(|t| t.id == value(row, "candidate"))
                                .ok_or(CONFLICT)?;
                        if t.batch.is_empty() && t.external.is_empty() {
                            let before = t.clone();
                            t.external = value(row, "external").to_string();
                            t.posted = from_value(row["posted"].clone())?;
                            t.time = value(row, "time").to_string();
                            merged.push(json!({"before":before,"after":t}));
                        }
                        continue;
                    }
                    Some("new") => {}
                    _ => return Err("Разберите совпадения".into()),
                }
            }
            let mut t: Tx = from_value(row.clone())?;
            if let Some(flag) = options["after_check"][&t.id].as_bool() {
                t.after_check = Some(flag);
            }
            let choice = value(&options["links"], &t.id);
            if !choice.is_empty() {
                if row["matches"]
                    .as_array()
                    .is_some_and(|list| list.iter().any(|i| i["id"] == choice))
                {
                    if !bound.insert((ym(t.date), choice)) {
                        return Err("Платёж уже выбран".into());
                    }
                    t.item = choice.into();
                    t.final_payment = options["final_payment"][&t.id] == true;
                    if t.amount > 0 {
                        t.kind = "income".into();
                        t.category = "Доход".into()
                    }
                } else if row["transfers"]
                    .as_array()
                    .is_some_and(|list| list.iter().any(|i| i["id"] == choice))
                {
                    let other =
                        b.tx.iter_mut()
                            .find(|x| x.id == choice && x.original.is_empty())
                            .ok_or(CONFLICT)?;
                    let before = other.clone();
                    other.kind = "transfer".into();
                    other.original = t.id.clone();
                    t.original = other.id.clone();
                    t.kind = "transfer".into();
                    merged.push(json!({"before":before,"after":other}));
                } else if let Some(source) = choice.strip_prefix("saving:")
                    && t.amount > 0
                    && row["sources"]
                        .as_array()
                        .is_some_and(|ids| ids.iter().any(|id| id == source))
                    && b.accounts
                        .iter()
                        .any(|a| a.id == source && a.kind == "saving")
                {
                    t.peer = source.to_owned();
                    t.kind = "transfer".into();
                    t.category = "Перевод".into();
                } else {
                    return Err(CONFLICT);
                }
            }
            added.push(t.clone());
            b.tx.push(t);
        }

        // The inverse of an import must include automatic goal allocation.
        b.apply_funding()?;
        let saved: HashMap<_, _> =
            b.tx.iter()
                .filter(|t| t.batch == batch)
                .map(|t| (&t.id, t))
                .collect();
        for t in &mut added {
            if let Some(after) = saved.get(&t.id) {
                *t = (*after).clone()
            }
        }
        data["merged"] = json!(merged);
        data["added"] = json!(added);
        data["applied"] = json!(true)
    } else if action == "undo" && data["applied"] == true {
        if let Some(merged) = data["merged"].as_array() {
            for pair in merged {
                let after: Tx = from_value(pair["after"].clone())?;
                let t = b.tx.iter_mut().find(|t| t.id == after.id).ok_or(CONFLICT)?;
                if *t != after {
                    return Err(CONFLICT);
                }
                *t = from_value(pair["before"].clone())?;
            }
        }
        let added: Vec<Tx> = from_value(data["added"].take())?;
        let keep = options["keep_edited"] == true;
        if !keep && b.tx.iter().filter(|t| t.batch == batch).count() != added.len() {
            return Err(CONFLICT);
        }
        let ids: HashMap<_, _> = added.iter().map(|t| (&t.id, t)).collect();
        if !keep
            && b.tx
                .iter()
                .any(|t| t.batch == batch && ids.get(&t.id).copied() != Some(t))
        {
            return Err(CONFLICT);
        }
        b.tx.retain_mut(|t| {
            if t.batch != batch {
                return true;
            }
            if keep && ids.get(&t.id).copied() != Some(t) {
                t.batch.clear();
                t.manual = true;
                return true;
            }
            false
        });
        data["applied"] = json!(false);
        data["version"] = json!(-1);
    } else {
        return Err(CONFLICT);
    }
    sqlx::query("update batches set applied=$1,data=$2 where id=$3")
        .bind(data["applied"] == true)
        .bind(data)
        .bind(batch)
        .execute(&mut **db)
        .await?;
    Ok(())
}

pub(crate) async fn changed_months(
    db: &mut Db<'_>,
    old: &Book,
    b: &Book,
    today: chrono::NaiveDate,
    hour: u32,
) -> R<Vec<Value>> {
    let mut changes = vec![];
    for (m, _) in old
        .plans
        .iter()
        .filter(|(k, p)| p.closed && b.plans.get(*k).is_some_and(|next| !next.closed))
    {
        let before = match history::frozen(db, m).await? {
            Some(snapshot) => snapshot,
            None => old.dashboard(m, today, hour)?,
        };
        let after = b.dashboard(m, today, hour)?;
        let count = |view: &Value| {
            view["rows"]
                .as_array()
                .map(Vec::len)
                .ok_or("Нет списка операций")
        };
        let added = count(&after)?
            .checked_sub(count(&before)?)
            .ok_or("Проверьте число операций")?;
        changes.push(json!({
         "month":m,"before":before["gross"],"after":after["gross"],
         "old_free":before["free"],"free":after["free"],"count":added
        }));
    }
    Ok(changes)
}
