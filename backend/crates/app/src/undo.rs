use super::*;
use chrono::NaiveDate;

// Capture before imports mutate their batch. A failed write rolls back the slot too.
pub async fn capture(db: &mut Db<'_>, parts: &[&str]) -> R<()> {
    let batch = match parts {
        ["imports", id, "apply" | "undo"] => Some(*id),
        _ => None,
    };
    sqlx::query(
        "insert or replace into last_change(id,version,book,batch,reaction_row)
         select 1,version+1,data,
           (select json_object('id',id,'file',file,'account',account,'data',data,
                               'applied',applied,'created',created) from batches where id=?),
           coalesce((select max(rowid) from reactions),0)
         from owner where id=1",
    )
    .bind(batch)
    .execute(&mut **db)
    .await?;
    Ok(())
}

fn description(parts: &[&str], old: &Book, current: &Book) -> &'static str {
    match parts {
        ["transactions", ..] if old.tx.len() < current.tx.len() => "Удалить добавленную операцию",
        ["transactions", ..] if old.tx.len() > current.tx.len() => {
            "Восстановить удалённую операцию"
        }
        ["transactions", ..] => "Вернуть прежние данные операции",
        ["imports", _, "apply"] => "Отменить импорт выписки и восстановить прежние связи операций",
        ["imports", _, "undo"] => "Вернуть отменённый импорт выписки",
        ["reconcile"] => "Вернуть счета, резерв и распределение по целям до сверки",
        ["reserve-expense" | "loan-payment"] => "Вернуть операцию и резерв в прежнее состояние",
        ["transfers", "link"] => "Разъединить перевод и восстановить обе операции",
        ["loans", ..] => "Восстановить прежние условия кредита и график платежей",
        ["preferences"] => "Вернуть прежние настройки бюджета",
        ["goals", ..] => "Восстановить прежние цели и распределение средств",
        ["accounts", ..] => "Восстановить прежний список счетов и их параметры",
        ["categories"] | ["rules", "apply"] => "Вернуть прежние категории операций",
        ["rules", ..] => "Восстановить прежние правила",
        ["schedules", ..] => "Вернуть прежний шаблон месяца",
        ["plans", _, "close"] => "Открыть только что закрытый месяц",
        ["plans", _, "reopen"] => "Вернуть закрытый месяц и его сохранённый отчёт",
        ["plan-items", _, "match"] => "Вернуть операцию и её прежнюю связь с планом",
        ["routes", ..] => "Восстановить прежний маршрут и план расходов",
        _ => "Восстановить предыдущий план платежей и поступлений",
    }
}

// Values are in the direction of the undo, from the current state to the saved one.
pub async fn describe(
    db: &mut Db<'_>,
    parts: &[&str],
    old: &Book,
    current: &Book,
    today: NaiveDate,
) -> R<()> {
    if old == current && parts[0] != "imports" {
        sqlx::query("delete from last_change")
            .execute(&mut **db)
            .await?;
        return Ok(());
    }
    let mut amounts = vec![];
    let mut difference = |label: &str, from: Option<i64>, to: Option<i64>| {
        if from != to {
            amounts.push(json!({"label":label,"from":from,"to":to}));
        }
    };
    difference("Резерв", Some(current.reserve), Some(old.reserve));
    difference("Остаток долга", current.debt, old.debt);
    for a in &current.accounts {
        let prior = old.accounts.iter().find(|other| other.id == a.id);
        difference(
            &a.name,
            current.balance(a, today),
            prior.and_then(|account| old.balance(account, today)),
        );
    }
    for goal in &current.goals {
        let prior = old.goals.iter().find(|other| other.id == goal.id);
        if prior.map(|g| g.allocated) != Some(goal.allocated) {
            difference(
                &format!("Цель «{}»", goal.name),
                Some(goal.allocated - current.spent_goal(&goal.id)),
                prior.map(|g| g.allocated - old.spent_goal(&g.id)),
            );
        }
    }
    let count: i64 = sqlx::query_scalar(
        "select count(*) from revisions
         where section='transactions' and version=(select version from last_change)",
    )
    .fetch_one(&mut **db)
    .await?;
    let mut info = json!({
        "description": description(parts,old,current),
        "created": Utc::now(),
        "amounts": amounts,
        "transactions": count
    });
    if count == 1 {
        let tx: Value = sqlx::query_scalar(
            "select coalesce(nullif(current_data,'null'), previous) from revisions
            where section='transactions' and version=(select version from last_change)",
        )
        .fetch_one(&mut **db)
        .await?;
        info["operation"] = json!({"name":tx["name"], "date":tx["date"], "amount":tx["amount"]});
    }
    if let ["plans", month, ..] = parts {
        info["month"] = json!(month);
    }
    sqlx::query("update last_change set preview=?")
        .bind(info)
        .execute(&mut **db)
        .await?;
    Ok(())
}

pub async fn restore(db: &mut Db<'_>, current: &mut Book, version: i64) -> R<()> {
    let saved: Value =
        sqlx::query_scalar("select book from last_change where version=? and preview is not null")
            .bind(version)
            .fetch_optional(&mut **db)
            .await?
            .ok_or("Нет доступного действия для отмены")?;
    let mut prior: Book = from_value(saved)?;
    let changes: Vec<(String, Value)> = sqlx::query_as(
        "select entity,coalesce(previous,'null') from revisions
         where section='transactions' and version=?",
    )
    .bind(version)
    .fetch_all(&mut **db)
    .await?;
    let mut changes: HashMap<_, _> = changes.into_iter().collect();
    for row in current.tx.drain(..) {
        match changes.remove(&row.id) {
            None => prior.tx.push(row),
            Some(Value::Null) => (),
            Some(previous) => prior.tx.push(from_value(previous)?),
        }
    }
    for previous in changes.into_values() {
        prior.tx.push(from_value(previous)?);
    }

    // An unapplied batch may already have expired during maintenance.
    sqlx::query(
        "insert into batches(id,account,file,data,applied,created)
         select batch->>'id',batch->>'account',batch->>'file',batch->>'data',batch->>'applied',batch->>'created'
         from last_change where batch is not null
         on conflict(id) do update set data=excluded.data,applied=excluded.applied"
    ).execute(&mut **db).await?;
    sqlx::query("delete from reactions where rowid>(select reaction_row from last_change)")
        .execute(&mut **db)
        .await?;
    sqlx::query("delete from last_change")
        .execute(&mut **db)
        .await?;
    *current = prior;
    Ok(())
}

#[cfg(test)]
mod tests;
