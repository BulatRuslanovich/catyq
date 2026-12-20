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
    if path == "history/balances" && get {
        return Ok(Json(balance_history::list(&pool, &q).await?).into_response());
    }
    if path == "history" && get {
        return Ok(Json(history::list(&pool, &q).await?).into_response());
    }

    if get {
        return dashboard::read(pool, &path, &q).await;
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
    let mut hasher = Sha256::new();
    hasher.update(path.as_bytes());
    hasher.update(q.get("month").map_or("", String::as_str).as_bytes());
    hasher.update(&body);
    let digest = format!("{:x}", hasher.finalize());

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
    macro_rules! upsert {
        ($list:expr,$ty:ty) => {{
            let record: $ty = from_value(data)?;
            if method == Method::PATCH && parts.get(1).copied() != Some(record.id.as_str()) {
                return Err(CONFLICT);
            }
            let existing = $list.iter().position(|a| a.id == record.id);
            if method == Method::PATCH && existing.is_none() {
                return Err("Запись не найдена".into());
            }
            if let Some(idx) = existing {
                if method == Method::POST && !preview {
                    return Err(CONFLICT);
                }
                $list[idx] = record
            } else {
                $list.push(record)
            }
        }};
    }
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
        ["accounts"] | ["accounts", _] => {
            // Metadata edits by older clients must not erase the reconciliation history.
            if let Some(existing) = b.accounts.iter().find(|a| a.id == value(&data, "id")) {
                data["checks"] = json!(existing.checks);
                if !existing.checks.is_empty() {
                    data["bank_balance"] = json!(existing.bank_balance);
                    data["checked"] = json!(existing.checked);
                }
            } else {
                data["checks"] = json!({});
                if data["current_balance"] == true
                    && data["date"] == json!(today)
                    && data["opening"].is_i64()
                {
                    let amount = data["opening"].clone();
                    data["bank_balance"] = amount.clone();
                    data["checked"] = json!(today);
                    data["checks"][today.to_string()] =
                        json!({"amount":amount,"difference":null,"included":{}});
                }
            }
            upsert!(b.accounts, Account)
        }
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
            upsert!(p.items, Item);
            update_plan = true
        }
        ["plan-items", item, "move"] => {
            b.move_remaining(&m, item, from_value(data["date"].clone())?, id())?;
        }
        ["plan-items", item, "match"] => {
            require_open(&p)?;
            let t =
                b.tx.iter_mut()
                    .find(|t| t.id == value(&data, "transaction") && ym(t.date) == m)
                    .ok_or("Операция не найдена")?;
            if !t.parts.is_empty() || !t.item.is_empty() {
                return Err("Проверьте существующую привязку".into());
            }
            t.item = item.to_string();
            if t.kind == "unknown" {
                t.kind = "income".into();
            }
            t.final_payment = data["final_payment"] == true;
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

// The form edits what is left in each goal, while the ledger stores the
// lifetime allocation. Preserve past spending and any target or deadline.
