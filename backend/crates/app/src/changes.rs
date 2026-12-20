use super::*;

mod accounts;
mod planning;
mod request;

fn require_open(p: &Plan) -> R<()> {
    if p.closed {
        Err("Месяц закрыт".into())
    } else {
        Ok(())
    }
}

pub async fn endpoint(
    State(pool): State<SqlitePool>,
    Path(path): Path<String>,
    Query(q): Query<HashMap<String, String>>,
    method: Method,
    h: HeaderMap,
    body: Bytes,
) -> R<Response> {
    execute(pool, path, q, method, h, body).await
}

// All mutation routes acquire the single database connection and commit exactly once.
pub async fn execute(
    pool: SqlitePool,
    path: String,
    q: HashMap<String, String>,
    method: Method,
    h: HeaderMap,
    body: Bytes,
) -> R<Response> {
    let parts: Vec<_> = path.split('/').collect();
    if let Some(response) = contract::method_error(&parts, &method) {
        return Ok(response);
    }
    let get = method == Method::GET;

    if !get {
        auth::check_header(&h)?;
    }
    let token = auth::require(&pool, &h).await?;
    let upload = path == "imports" && !get;
    let mut v: Value = if upload || body.is_empty() {
        json!({})
    } else {
        serde_json::from_slice(&body)?
    };
    if matches!(path.as_str(), "auth/logout" | "auth/revoke-all") && !get {
        return auth::logout(&pool, token, path.ends_with("all")).await;
    }
    if path == "openapi.json" {
        return Ok(Json(serde_json::from_str::<Value>(include_str!(
            "../openapi.json"
        ))?)
        .into_response());
    }
    if get {
        return request::read(pool, &path, &q).await;
    }

    let preview = request::is_preview(&path);
    let mut db = pool.begin().await?;
    let (version, mut b, timer) = persistence::load(&mut db).await?;
    let zone = if b.accounts.is_empty() && path.starts_with("setup") {
        value(&v["data"], "zone")
    } else {
        &b.zone
    };
    let now = dashboard::owner_time(Utc::now(), zone);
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
            && b.dashboard(&ym(today), today, now.hour())?["mood"] != 4
        {
            mood = reactions::claim(&mut db).await?;
        }
        db.commit().await?;
        timer.committed("changes");
        return Ok(Json(json!({"mood":mood})).into_response());
    }
    if upload {
        db.commit().await?;
        timer.committed("changes");
        return imports::start(pool, b, q, body, version).await;
    }

    let key = hdr(&h, "idempotency-key");
    let digest = request::digest(&path, q.get("month"), &body);

    if let Some(receipt) = request::replay(&mut db, &path, key, &digest).await? {
        return Ok(Json(receipt).into_response());
    }
    request::validate(&mut db, &parts, &method, &m, &v, version).await?;

    let old = b.clone();
    // The short forms start from Today, including when payday is next month.
    // Preview the current daily allowance, but store the item in its due month.
    let quick = matches!(path.as_str(), "events" | "scenarios/preview")
        && v["data"]["quick_plan"].is_string();
    let m = if quick {
        planning::quick_month(&v["data"], today)?
    } else if parts.first() == Some(&"plans") && parts.len() > 1 {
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
    let update = request::Update {
        method: &method,
        id: parts.get(1).copied(),
        preview,
    };
    let reversible = !preview && path != "undo" && !old.accounts.is_empty();
    if reversible {
        undo::capture(&mut db, &parts).await?;
    }
    match parts.as_slice() {
        ["undo"] => undo::restore(&mut db, &mut b, version).await?,
        ["setup"] | ["setup", "preview"] if b.accounts.is_empty() => {
            b = accounts::setup(data, today)?;
        }
        ["reconcile"] | ["reconcile", "preview"] => {
            let reviews = accounts::reconcile(&mut b, &data, &p, today, preview)?;
            if preview {
                b.validate()?;
                let mut report = b.dashboard(&m, today, now.hour())?;
                report["reviews"] = json!(reviews);
                return Ok(Json(report).into_response());
            }
        }
        ["loan-payment" | "reserve-expense"] | ["loan-payment" | "reserve-expense", "preview"] => {
            require_open(&p)?;
            if m != ym(today) {
                return Err("Списание из резерва доступно в текущем месяце".into());
            }
            transactions::spend_reserve(&mut b, &data, today, parts[0] == "loan-payment")?;
        }
        ["transactions"] | ["transactions", _] => {
            transactions::apply(&mut b, method, &parts, data)?
        }
        ["preferences"] => {
            b.preferences = from_value(data)?;
        }
        ["routes"] | ["routes", "preview"] => {
            if let Some(result) =
                planning::add_route(&mut b, &old, &mut data, preview, today, now.hour())?
            {
                return Ok(Json(result).into_response());
            }
        }
        ["routes", route, action] if matches!(*action, "close" | "cancel") => {
            planning::finish_route(&mut b, route, action)?;
        }
        ["rules", "preview"] => {
            return Ok(Json(json!({"changes":b.recategorize()})).into_response());
        }
        ["rules", "apply"] => history::apply_rules(&mut b, &data["ids"])?,
        ["categories"] => {
            transactions::set_category(&mut b, &data)?;
        }
        ["accounts"] | ["accounts", _] => {
            accounts::preserve_history(&b, &mut data, today);
            update.upsert(&mut b.accounts, from_value(data)?, |row| &row.id)?
        }
        ["goals"] | ["goals", _] => {
            update.upsert(&mut b.goals, from_value(data)?, |row| &row.id)?
        }
        ["rules"] | ["rules", _] => {
            update.upsert(&mut b.rules, from_value(data)?, |row| &row.id)?
        }
        ["schedules"] | ["schedules", _] => {
            b.schedules = from_value(data)?;
        }
        ["loans"] | ["loans", _] => {
            planning::update_loan(&mut b, data, today)?;
        }
        ["plans", _] | ["budget", "preview"] => {
            require_open(&p)?;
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
            require_open(&p)?;
            if quick {
                data = planning::quick_item(&p, data)?;
            }
            if !data["trip"].is_null() {
                data["amount"] = json!(from_value::<Trip>(data["trip"].clone())?.cost()?)
            }
            update.upsert(&mut p.items, from_value(data)?, |row| &row.id)?;
            update_plan = true
        }
        ["plan-items", item, "move"] => {
            b.move_remaining(&m, item, from_value(data["date"].clone())?, id())?;
        }
        ["plan-items", item, "match"] => {
            require_open(&p)?;
            planning::match_transaction(&mut b, &m, item, &data)?;
        }
        ["transfers", "link"] => {
            transactions::link_transfer(&mut b, &data)?;
        }
        ["imports", batch, "preview"] => {
            data["reopen"] = json!(true);
            imports::apply(&mut db, &mut b, batch, "apply", &data, version).await?;
            b.apply_funding()?;
            b.validate()?;
            let changes = imports::changed_months(&mut db, &old, &b, today, now.hour()).await?;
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

    // An inverse write already contains the original allocations.
    if path != "undo" {
        b.apply_funding()?;
    }
    if preview {
        let view = if quick { ym(today) } else { m.clone() };
        return Ok(Json(b.dashboard(&view, today, now.hour())?).into_response());
    }
    persistence::save(&mut db, &old, &b, &path, key, &digest).await?;
    if path.ends_with("/close") && path.starts_with("plans/") {
        history::close(&mut db, &b, &m, today, now.hour(), version + 1).await?
    }
    if reversible {
        undo::describe(&mut db, &parts, &old, &b, today).await?;
    }
    if path != "undo" {
        reactions::record(&mut db, &old, &b, today).await?;
    }
    db.commit().await?;
    timer.committed("changes");
    Ok(Json(Receipt {
        version: version + 1,
    })
    .into_response())
}
