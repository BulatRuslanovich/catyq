use super::*;
use chrono::NaiveDate;

pub(super) fn quick_month(data: &Value, today: NaiveDate) -> R<String> {
    let date: chrono::NaiveDate =
        from_value(data["date"].clone()).map_err(|_| Error::new(422, "Укажите дату").at("date"))?;
    let salary = data["quick_plan"] == "salary";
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
    Ok(ym(date))
}

pub(super) fn quick_item(p: &Plan, data: Value) -> R<Value> {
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
        return Err("Уже есть в плане на эту дату. Откройте запись в разделе «План».".into());
    }
    let item = json!({"id":if salary {format!("salary@{}",id())} else {id()},
                    "kind":if salary{"income"}else{"bill"},"date":date,"amount":amount,"name":name,"status":"open"});
    Ok(item)
}

pub(super) fn add_route(
    b: &mut Book,
    old: &Book,
    data: &mut Value,
    preview: bool,
    today: NaiveDate,
    hour: u32,
) -> R<Option<Value>> {
    let mut lines: Vec<Item> = from_value(data["lines"].take())?;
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
            let prev = old.dashboard(&month, today, hour)?;
            let next = b.dashboard(&month, today, hour)?;

            let lines: Vec<_> = next["items"]
                .as_array()
                .ok_or("Нет строк плана")?
                .iter()
                .filter(|item| item["route"] == route)
                .collect();
            result.push(json!({
             "month":month,"before":prev["free"],"after":next["free"],"lines":lines
            }));
        }
        return Ok(Some(json!({"months":result})));
    }
    Ok(None)
}

pub(super) fn finish_route(b: &mut Book, route: &str, action: &str) -> R<()> {
    for plan in b.plans.values_mut() {
        for i in plan
            .items
            .iter_mut()
            .filter(|i| i.route == route && !i.route.is_empty())
        {
            if plan.closed {
                return Err("Месяц закрыт".into());
            }
            i.status = if action == "close" {
                "closed"
            } else {
                "cancelled"
            }
            .into()
        }
    }
    Ok(())
}

pub(super) fn update_loan(b: &mut Book, mut data: Value, today: NaiveDate) -> R<()> {
    b.loan_end = value(&data, "loan_end").into();
    b.debt = data["debt"].as_i64();
    b.last_payment = data["last_payment"].as_i64();
    b.raised = data["raised"] == true;
    if data["payments"].is_array() {
        let payments: Vec<LoanPayment> = from_value(data["payments"].take())?;
        b.loan_monthly = from_value(data["loan_monthly"].take())?;
        if b.loan_monthly.is_some()
            && payments != b.loan_payments
            && payments.first().is_some_and(|p| p.date < today)
        {
            return Err("Выберите ближайший неоплаченный взнос с сегодняшней даты".into());
        }
        b.loan_payments = payments;
    }
    if data.get("loan_rate_bps").is_some() {
        b.loan_rate_bps = from_value(data["loan_rate_bps"].take())?;
    }
    if let Some(last) = b.loan_payments.iter().max_by_key(|p| p.date) {
        b.loan_end = ym(last.date);
        b.last_payment = Some(last.amount);
    }
    b.validate_extra()?;
    history::rebuild_loan(b, today)
}

pub(super) fn match_transaction(b: &mut Book, month: &str, item: &str, data: &Value) -> R<()> {
    let t =
        b.tx.iter_mut()
            .find(|t| t.id == value(data, "transaction") && ym(t.date) == month)
            .ok_or("Операция не найдена")?;
    if !t.parts.is_empty() || !t.item.is_empty() {
        return Err("Проверьте существующую привязку".into());
    }
    t.item = item.to_string();
    if t.kind == "unknown" {
        t.kind = "income".into();
    }
    t.final_payment = data["final_payment"] == true;
    Ok(())
}

#[cfg(test)]
mod loan_tests {
    use super::*;
    use chrono::Months;

    #[test]
    fn scheduled_payments_replace_template_once_and_stop_after_final_payment() {
        let today: NaiveDate = "2026-12-20".parse().unwrap();
        let start = first("2027-01").unwrap() + chrono::Days::new(4);
        let mut b = Book {
            schedules: Plan::template(today),
            start: today,
            ..Default::default()
        };
        let loan = b
            .schedules
            .items
            .iter_mut()
            .find(|i| i.id == "loan")
            .unwrap();
        loan.amount = 3_000_000;
        loan.date = Some(today);
        let mut dec = b.plan("2026-12").unwrap();
        dec.items
            .iter_mut()
            .find(|i| i.id == "loan")
            .unwrap()
            .status = "included".into();
        b.plans.insert("2026-12".into(), dec.clone());
        b.plans.insert("2027-01".into(), b.plan("2027-01").unwrap());
        let payments: Vec<_> = (0..6).map(|i|json!({"date":start+Months::new(i),"amount":if i==5 {2_500_000} else {2_900_000}})).collect();
        let data = json!({"debt":17_000_000,"loan_monthly":2_900_000,"loan_rate_bps":1500,"payments":payments});
        update_loan(&mut b, data.clone(), today).ok().unwrap();
        assert_eq!(b.loan_end, "2027-06");
        assert_eq!(b.last_payment, Some(2_500_000));
        assert_eq!(b.plan("2026-12").unwrap(), dec);
        assert!(b.tx.is_empty());
        for i in 0..=6 {
            let when = start + Months::new(i);
            let plan = b.plan(&ym(when)).unwrap();
            let loans: Vec<_> = plan.items.iter().filter(|item| item.id == "loan").collect();
            assert_eq!(loans.len(), usize::from(i < 6));
            if i < 6 {
                assert_eq!(loans[0].date, Some(when));
                assert_eq!(loans[0].amount, if i == 5 { 2_500_000 } else { 2_900_000 });
            }
        }
        b.tx.push(Tx {
            id: "first".into(),
            date: start,
            item: "loan".into(),
            amount: -2_900_000,
            kind: "expense".into(),
            ..Default::default()
        });
        assert_eq!(b.loan_paid(today), 0);
        assert_eq!(b.loan_paid(start), 2_900_000);
        let mut wrong = data.clone();
        wrong["payments"][5]["amount"] = json!(2_900_000);
        assert!(update_loan(&mut b.clone(), wrong, today).is_err());
        let mut wrong = data;
        wrong["payments"][1]["date"] = json!("2027-02-06");
        assert!(update_loan(&mut b, wrong, today).is_err());
    }
}
