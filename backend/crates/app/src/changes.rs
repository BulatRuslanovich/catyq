use super::*;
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
    let preview = path.starts_with("imports/") && path.ends_with("/preview")
        || matches!(
            path.as_str(),
            "setup/preview"
                | "reconcile/preview"
                | "loan-payment/preview"
                | "reserve-expense/preview"
                | "budget/preview"
                | "scenarios/preview"
                | "routes/preview"
                | "rules/preview"
        );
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
    let key = hdr(&h, "idempotency-key");
    let digest = hash(
        [
            path.as_bytes(),
            q.get("month").map_or("", String::as_str).as_bytes(),
            &body,
        ]
        .concat(),
    );
    if upload {
        db.commit().await?;
        timer.committed("changes");
        return imports::start(pool, b, q, body, version).await;
    }
    if key.is_empty()
        && (matches!(
            path.as_str(),
            "undo" | "transactions" | "loan-payment" | "reserve-expense"
        ) || path.ends_with("/apply"))
    {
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
            | ["undo"]
            | ["setup", "preview"]
            | ["budget", "preview"]
            | ["reconcile"]
            | ["reconcile", "preview"]
            | ["loan-payment" | "reserve-expense"]
            | ["loan-payment" | "reserve-expense", "preview"]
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
    // The short forms start from Today, including when payday is next month.
    // Preview the current daily allowance, but store the item in its due month.
    let quick = matches!(path.as_str(), "events" | "scenarios/preview")
        && v["data"]["quick_plan"].is_string();
    let m = if quick {
        let date: chrono::NaiveDate = from_value(v["data"]["date"].clone())
            .map_err(|_| Error::new(422, "Укажите дату").at("date"))?;
        let salary = v["data"]["quick_plan"] == "salary";
        if date < today || (salary && date == today) {
            return Err(if salary {
                "Выберите будущую дату. Полученную зарплату запишите как доход."
            } else {
                "Для прошедшей оплаты выберите расход."
            }
            .into());
        }
        let limit = first(&ym(today))? + chrono::Months::new(13);
        if date >= limit {
            return Err("Выберите дату в пределах ближайших 12 месяцев".into());
        }
        ym(date)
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
    let reversible = !preview && path != "undo" && !old.accounts.is_empty();
    if reversible {
        undo::capture(&mut db, &parts).await?;
    }
    match parts.as_slice() {
        ["undo"] => undo::restore(&mut db, &mut b, version).await?,
        ["setup"] | ["setup", "preview"] if b.accounts.is_empty() => {
            let first_plan = data.get("first_plan").cloned();
            b = from_value(data)?;
            b.zone
                .parse::<chrono_tz::Tz>()
                .map_err(|_| "Неверный часовой пояс")?;
            b.plans.clear();
            b.validate()?;
            let month = ym(b.start);
            let mut initial = if let Some(v) = first_plan {
                from_value::<Plan>(v)?.instantiate(first(&month)?)
            } else {
                b.plan(&month)?
            };
            initial.closed = false;
            b.plans.insert(month.clone(), initial);
            for a in &mut b.accounts {
                a.checks.clear();
                if let (Some(date), Some(amount)) = (a.checked, a.bank_balance) {
                    if Some(date) < a.date || date > today {
                        return Err("Проверьте дату сверки".into());
                    }
                    a.checks.insert(
                        date,
                        Checkpoint {
                            amount,
                            difference: None,
                            included: Default::default(),
                        },
                    );
                }
            }
            let current = ym(today);
            if b.start <= today {
                b.plans.insert(current.clone(), b.plan(&current)?);
            }
        }

        ["reconcile"] | ["reconcile", "preview"] => {
            if b.accounts.is_empty()
                || (data.get("reserve").is_none() && data.get("accounts").is_none())
            {
                return Err("Укажите счета или резерв".into());
            }
            if preview {
                check(&p)?;
            }
            let mut reviews = vec![];
            if let Some(reserve) = data.get("reserve") {
                b.reserve = from_value(reserve.clone())?;
            }
            if let Some(account) = data.get("reserve_account") {
                b.reserve_account = from_value(account.clone())?;
            }
            if let Some(goals) = data.get("reserve_goals") {
                check(&p)?;
                allocate_reserve(&mut b, goals)?;
            }
            if let Some(accounts) = data.get("accounts") {
                let date = from_value(data["date"].clone())?;
                if date > today || b.plans.get(&ym(date)).is_some_and(|p| p.closed) {
                    return Err("Выберите прошедший день или сегодня в открытом месяце".into());
                }
                let mut ids = HashSet::new();
                for record in accounts.as_array().ok_or("Проверьте счета")? {
                    let account = value(record, "id");
                    if !ids.insert(account) {
                        return Err("Повтор счёта".into());
                    }
                    let choices = from_value(record.get("included").cloned().unwrap_or(json!({})))?;
                    reviews.push(b.reconcile(
                        account,
                        date,
                        from_value(record["amount"].clone())?,
                        &choices,
                    )?);
                }
            }
            if preview {
                b.validate()?;
                let mut report = b.dashboard(&m, today, now.hour())?;
                report["reviews"] = json!(reviews);
                return Ok(Json(report).into_response());
            }
        }
        ["loan-payment" | "reserve-expense"] | ["loan-payment" | "reserve-expense", "preview"] => {
            check(&p)?;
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
            if quick {
                let salary = match value(&data, "quick_plan") {
                    "salary" => true,
                    "bill" => false,
                    _ => return Err("Выберите зарплату или платёж".into()),
                };
                let date: chrono::NaiveDate = from_value(data["date"].clone())?;
                let amount = data["amount"]
                    .as_i64()
                    .filter(|n| *n > 0)
                    .ok_or("Введите сумму больше нуля")?;
                let name = if salary {
                    "Зарплата"
                } else {
                    value(&data, "name").trim()
                };
                if name.is_empty() {
                    return Err("Введите название платежа".into());
                }
                if p.items.iter().any(|i| {
                    i.date == Some(date)
                        && i.amount > 0
                        && !i.inactive()
                        && if salary {
                            i.kind == "income" && is_salary(&i.id)
                        } else {
                            i.kind != "income"
                                && i.amount == amount
                                && i.name.trim().to_lowercase() == name.to_lowercase()
                        }
                }) {
                    return Err(
                        "Уже есть в плане на эту дату. Откройте запись в разделе «План».".into(),
                    );
                }
                data = json!({"id":if salary {format!("salary@{}",id())} else {id()},
                    "kind":if salary{"income"}else{"bill"},"date":date,"amount":amount,"name":name,"status":"open"});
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
            check(&p)?;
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
fn allocate_reserve(b: &mut Book, changes: &Value) -> R<()> {
    let rows = changes
        .as_array()
        .filter(|v| v.len() <= 1000)
        .ok_or("Проверьте распределение резерва")?;
    let mut seen = HashSet::new();
    for row in rows {
        let balance = row["balance"]
            .as_i64()
            .filter(|n| (0..=MAX).contains(n))
            .ok_or("Укажите сумму цели от нуля")?;
        let key = value(row, "id");
        if key.is_empty() {
            let name = value(row, "name").trim();
            if name.is_empty() || name.chars().count() > 80 || balance == 0 {
                return Err("Для новой цели нужны название и сумма больше нуля".into());
            }
            if b.goals
                .iter()
                .any(|g| g.name.trim().to_lowercase() == name.to_lowercase())
            {
                return Err("Такая цель уже есть. Измените её сумму.".into());
            }
            b.goals.push(Goal {
                id: id(),
                name: name.into(),
                allocated: balance,
                ..Goal::default()
            });
        } else {
            if !seen.insert(key) {
                return Err("Цель указана дважды".into());
            }
            let spent = b.spent_goal(key);
            let goal = b
                .goals
                .iter_mut()
                .find(|g| g.id == key)
                .ok_or("Цель не найдена")?;
            goal.allocated = balance + spent;
        }
    }
    let assigned: i64 = b
        .goals
        .iter()
        .map(|g| g.allocated - b.spent_goal(&g.id))
        .sum();
    if assigned > b.reserve {
        return Err(
            "Сумма по целям больше резерва. Уменьшите суммы целей или увеличьте резерв.".into(),
        );
    }
    Ok(())
}
