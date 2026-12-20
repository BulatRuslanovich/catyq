use super::*;
use chrono::NaiveDate;

pub(super) fn setup(data: Value, today: NaiveDate) -> R<Book> {
    let first_plan = data.get("first_plan").cloned();
    let mut b: Book = from_value(data)?;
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

    Ok(b)
}

pub(super) fn reconcile(
    b: &mut Book,
    data: &Value,
    p: &Plan,
    today: NaiveDate,
    preview: bool,
) -> R<Vec<Value>> {
    if b.accounts.is_empty() || (data.get("reserve").is_none() && data.get("accounts").is_none()) {
        return Err("Укажите счета или резерв".into());
    }
    if preview {
        require_open(p)?;
    }
    let mut reviews = vec![];
    if let Some(reserve) = data.get("reserve") {
        b.reserve = from_value(reserve.clone())?;
    }
    if let Some(account) = data.get("reserve_account") {
        b.reserve_account = from_value(account.clone())?;
    }
    if let Some(goals) = data.get("reserve_goals") {
        require_open(p)?;
        allocate_reserve(b, goals)?;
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
    Ok(reviews)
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

pub(super) fn preserve_history(b: &Book, data: &mut Value, today: NaiveDate) {
    // Metadata edits by older clients must not erase the reconciliation history.
    if let Some(existing) = b.accounts.iter().find(|a| a.id == value(data, "id")) {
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
}
