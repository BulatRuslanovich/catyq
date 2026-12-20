use super::*;

pub async fn list_or_create(
    State(pool): State<SqlitePool>,
    Query(q): Query<HashMap<String, String>>,
    method: Method,
    h: HeaderMap,
    body: Bytes,
) -> R<Response> {
    if let Some(response) = contract::method_error(&["transactions"], &method) {
        return Ok(response);
    }
    if method == Method::GET {
        auth::require(&pool, &h).await?;
        return Ok(Json(persistence::page(&pool, &q).await?).into_response());
    }
    changes::execute(pool, "transactions".into(), q, method, h, body).await
}

pub async fn edit(
    State(pool): State<SqlitePool>,
    Path(id): Path<String>,
    Query(q): Query<HashMap<String, String>>,
    method: Method,
    h: HeaderMap,
    body: Bytes,
) -> R<Response> {
    if id.contains('/') {
        return Err(Error::new(422, "Неверный идентификатор"));
    }
    changes::execute(pool, format!("transactions/{id}"), q, method, h, body).await
}

pub fn apply(b: &mut Book, method: Method, parts: &[&str], mut data: Value) -> R<()> {
    if method == Method::DELETE {
        if parts.get(1).copied() != Some(value(&data, "id")) {
            return Err(CONFLICT);
        }
        if let Some(t) =
            b.tx.iter()
                .find(|t| t.id == value(&data, "id") && t.from_reserve)
        {
            b.reserve -= t.amount;
        }
        b.tx.retain(|t| t.id != value(&data, "id"))
    } else {
        contract::transaction_fields(&data, b)?;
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

        let mut record: Tx = from_value(data)?;
        // Only the dedicated confirmation flow may release money from the reserve.
        record.from_reserve = false;
        if let Some(t) = b.tx.iter().find(|t| t.id == record.id && t.from_reserve) {
            if (t.amount, &t.account, t.date) != (record.amount, &record.account, record.date) {
                return Err("Сначала отмените списание из резерва".into());
            }
            record.from_reserve = true;
            record.goal.clone_from(&t.goal);
            record.funded = t.funded;
        }
        if method == Method::PATCH && parts.get(1).copied() != Some(record.id.as_str()) {
            return Err(CONFLICT);
        }
        match b.tx.iter_mut().find(|t| t.id == record.id) {
            Some(_) if method == Method::POST => return Err(CONFLICT),
            Some(t) => *t = record,
            None if method == Method::PATCH => return Err("Запись не найдена".into()),
            None => b.tx.push(record),
        }
    }
    Ok(())
}

// A goal is a portion of the reserve. Release the same amount from the
// total and the selected portion, keeping other goals intact.
pub fn spend_reserve(b: &mut Book, data: &Value, today: chrono::NaiveDate, loan: bool) -> R<()> {
    let existing = value(data, "existing");
    let goal = value(data, "goal");
    let available = if goal.is_empty() {
        b.reserve
            - b.goals
                .iter()
                .map(|g| g.allocated - b.spent_goal(&g.id))
                .sum::<i64>()
    } else {
        let g = b
            .goals
            .iter()
            .find(|g| g.id == goal)
            .ok_or("Выберите цель из резерва")?;
        (g.allocated - b.spent_goal(goal)).min(b.reserve)
    };
    let insufficient = if goal.is_empty() && available < b.reserve {
        "Не хватает нераспределённых денег. Выберите цель или измените распределение резерва."
    } else {
        "Сумма превышает остаток выбранной части резерва"
    };
    if !existing.is_empty() {
        let t =
            b.tx.iter_mut()
                .find(|t| t.id == existing && t.date <= today && ym(t.date) == ym(today))
                .ok_or("Выберите операцию текущего месяца")?;
        if data["undo"] == true {
            if !t.from_reserve {
                return Err("Списание уже отменено".into());
            }
            t.from_reserve = false;
            t.goal.clear();
            t.funded = 0;
            b.reserve -= t.amount;
            return Ok(());
        }
        if t.from_reserve
            || t.kind != "expense"
            || !t.item.is_empty()
            || !t.parts.is_empty()
            || t.funded != 0
            || !t.goal.is_empty()
        {
            return Err("Выберите отдельный расход без привязки к плану или цели".into());
        }
        if -t.amount > available {
            return Err(insufficient.into());
        }
        t.from_reserve = true;
        t.goal = goal.into();
        if !goal.is_empty() {
            t.funded = -t.amount;
        }
        b.reserve += t.amount;
    } else {
        let account = value(data, "account");
        let sum = data["amount"]
            .as_i64()
            .filter(|n| *n > 0)
            .ok_or("Укажите сумму больше нуля")?;
        if sum > available {
            return Err(insufficient.into());
        }
        let name = if loan {
            "Досрочное погашение кредита"
        } else {
            value(data, "name").trim()
        };
        if name.is_empty() || name.chars().count() > 150 {
            return Err("Укажите название расхода до 150 символов".into());
        }
        let date: chrono::NaiveDate = from_value(data["date"].clone())?;
        let a = b
            .accounts
            .iter()
            .find(|a| a.id == account)
            .ok_or("Выберите счёт списания")?;
        if date > today || date < b.start || ym(date) != ym(today) || Some(date) < a.date {
            return Err("Укажите дату прошедшего списания с начала учёта в текущем месяце".into());
        }
        if data["included"] == true && a.checked.is_none_or(|check| check < date) {
            return Err("После этого списания сверки ещё не было".into());
        }
        if a.checked.is_some_and(|check| check > date) && data["included"] != true {
            return Err(
                "Списание было до сверки. Проверьте остаток и отметьте, что оно уже учтено.".into(),
            );
        }
        if b.tx.iter().any(|t| {
            t.date == date
                && t.account == account
                && t.amount == -sum
                && t.kind == "expense"
                && t.item.is_empty()
        }) {
            return Err("Такой расход уже есть. Выберите его в списке операций.".into());
        }
        b.tx.push(Tx {
            id: id(),
            date,
            account: account.to_string(),
            amount: -sum,
            kind: "expense".into(),
            name: catyq_import::clean(name),
            category: if loan {
                "Кредит".into()
            } else {
                "Из резерва".into()
            },
            goal: goal.into(),
            funded: if goal.is_empty() { 0 } else { sum },
            from_reserve: true,
            manual: true,
            after_check: Some(data["included"] != true),
            ..Tx::default()
        });
        b.reserve -= sum;
    }
    Ok(())
}

pub(super) fn link_transfer(b: &mut Book, data: &Value) -> R<()> {
    let (a, c) = (value(data, "first"), value(data, "second"));
    let one = b.tx.iter().find(|t| t.id == a).ok_or("Нет операции")?;
    let two =
        b.tx.iter()
            .find(|t| t.id == c)
            .ok_or("Нет второй операции")?;
    if [one, two].iter().any(|t| {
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
    Ok(())
}

pub(super) fn set_category(b: &mut Book, data: &Value) -> R<()> {
    let ids = data["ids"].as_array().ok_or("Выберите операции")?;
    let category = value(data, "category");
    if category.trim().is_empty() {
        return Err("Укажите категорию".into());
    }
    let selected: HashSet<_> = ids.iter().filter_map(Value::as_str).collect();
    for t in &mut b.tx {
        if selected.contains(t.id.as_str()) {
            if t.kind != "expense" || !t.parts.is_empty() {
                return Err("Разделённые чеки изменяйте отдельно".into());
            }
            t.category = category.into();
            t.manual = true;
        }
    }
    Ok(())
}
