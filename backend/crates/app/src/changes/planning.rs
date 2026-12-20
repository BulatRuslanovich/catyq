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
