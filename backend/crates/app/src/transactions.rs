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

// A reserve withdrawal is an actual expense, independent of the scheduled loan instalment.
// Never estimate a new principal or change the bank's repayment schedule.
pub fn prepay(b: &mut Book, data: &Value, today: chrono::NaiveDate) -> R<()> {
    let existing = value(data, "existing");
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
        if -t.amount > b.reserve {
            return Err("Платёж больше резерва".into());
        }
        t.from_reserve = true;
        b.reserve += t.amount;
    } else {
        let account = value(data, "account");
        let sum = data["amount"]
            .as_i64()
            .filter(|n| *n > 0 && *n <= b.reserve)
            .ok_or("Укажите сумму в пределах резерва")?;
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
            name: "Досрочное погашение кредита".into(),
            category: "Кредит".into(),
            from_reserve: true,
            manual: true,
            after_check: Some(data["included"] != true),
            ..Tx::default()
        });
        b.reserve -= sum;
    }
    Ok(())
}
