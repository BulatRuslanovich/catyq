use super::*;
use chrono::NaiveDate;
use std::collections::BTreeSet;

const PAGE: usize = 25;
type Change = (String, String, Value);

// Walk the existing journal backwards. Each side of a write is evaluated on
// the same local day, using the checkpoints that existed on that side.
struct Ledger {
    accounts: HashMap<String, Account>,
    rows: HashMap<String, Tx>,
    reserve: i64,
}

impl From<Book> for Ledger {
    fn from(b: Book) -> Self {
        Self {
            accounts: b.accounts.into_iter().map(|a| (a.id.clone(), a)).collect(),
            rows: b.tx.into_iter().map(|t| (t.id.clone(), t)).collect(),
            reserve: b.reserve,
        }
    }
}

fn reason(action: &str, operation: Option<&Tx>, deleted: bool) -> String {
    let label = match action.split('/').next().unwrap_or_default() {
        "setup" => "Начало учёта",
        "undo" => "Отмена последнего действия",
        "accounts" => "Изменение счёта",
        "reconcile" => "Сверка счетов и резерва",
        "imports" if action.ends_with("/undo") => "Отмена импорта выписки",
        "imports" => "Импорт выписки",
        "transfers" => "Связаны стороны перевода",
        "loan-payment" => "Досрочное погашение",
        "reserve-expense" => "Изменение расхода из резерва",
        "transactions" if deleted => "Удаление операции",
        "transactions" if action.contains('/') => "Изменение операции",
        "transactions" => match operation.map(|t| t.kind.as_str()) {
            Some("transfer") => "Перевод",
            Some("income") => "Доход",
            Some("refund") => "Возврат",
            Some("expense") => "Расход",
            _ => "Операция",
        },
        _ => "Изменение бюджета",
    };
    match operation.map(|t| t.name.trim()).filter(|s| !s.is_empty()) {
        Some(name) => format!("{label} · {name}"),
        None => label.to_owned(),
    }
}

impl Ledger {
    fn balance(&self, id: &str, day: NaiveDate) -> Option<i64> {
        Book::balance_from(self.accounts.get(id)?, day, self.rows.values())
    }

    fn rewind(
        &mut self,
        changes: Vec<Change>,
        event: Option<(&str, NaiveDate)>,
    ) -> R<Option<Value>> {
        let mut affected = BTreeSet::new();
        let mut accounts = vec![];
        let mut rows = vec![];
        let mut prior_reserve = self.reserve;
        for (section, id, previous) in changes {
            match section.as_str() {
                "reserve" => prior_reserve = from_value(previous)?,
                "accounts" => {
                    affected.insert(id.clone());
                    accounts.push((id, from_value::<Option<Account>>(previous)?));
                }
                "transactions" => {
                    let prior = from_value::<Option<Tx>>(previous)?;
                    for tx in self.rows.get(&id).into_iter().chain(prior.as_ref()) {
                        affected.insert(tx.account.clone());
                        if !tx.peer.is_empty() {
                            affected.insert(tx.peer.clone());
                        }
                    }
                    rows.push((id, prior));
                }
                _ => unreachable!(),
            }
        }
        let mut amounts = vec![];
        let mut after = vec![];
        let mut title = String::new();
        if let Some((action, day)) = event {
            let (operation, deleted) = if let [(id, prior)] = rows.as_slice() {
                let current = self.rows.get(id);
                (current.or(prior.as_ref()), current.is_none())
            } else {
                (None, false)
            };
            title = reason(action, operation, deleted);
            if prior_reserve != self.reserve {
                amounts.push(json!({"label":"Резерв","from":prior_reserve,"to":self.reserve}));
            }
            for id in affected {
                let name = self.accounts.get(&id).map(|a| a.name.clone());
                let balance = self.balance(&id, day);
                after.push((id, name, balance));
            }
        }
        self.reserve = prior_reserve;
        for (id, prior) in accounts {
            if let Some(a) = prior {
                self.accounts.insert(id, a);
            } else {
                self.accounts.remove(&id);
            }
        }
        for (id, prior) in rows {
            if let Some(tx) = prior {
                self.rows.insert(id, tx);
            } else {
                self.rows.remove(&id);
            }
        }
        let Some((_, day)) = event else {
            return Ok(None);
        };
        for (id, name, to) in after {
            let from = self.balance(&id, day);
            if from != to {
                let label = name
                    .or_else(|| self.accounts.get(&id).map(|a| a.name.clone()))
                    .unwrap_or(id);
                amounts.push(json!({"label":label,"from":from,"to":to}));
            }
        }
        Ok((!amounts.is_empty()).then(|| json!({"reason":title,"amounts":amounts})))
    }
}

pub async fn list(pool: &SqlitePool, q: &HashMap<String, String>) -> R<Value> {
    let before = q
        .get("before")
        .map(|s| {
            s.parse::<i64>()
                .ok()
                .filter(|n| *n > 0)
                .ok_or(Error::new(422, "Проверьте номер изменения").at("before"))
        })
        .transpose()?;
    let mut db = pool.begin().await?;
    let (version, b, _) = persistence::load(&mut db).await?;
    let zone = b.zone.clone();
    let mut ledger = Ledger::from(b);
    let mut cursor = before.unwrap_or(version + 1);
    if cursor <= version {
        // One inverse per entity takes us directly to the cursor, even when
        // additional writes have arrived since the preceding page.
        let skip = sqlx::query_as(
            "with first_change as (
                 select section,entity,min(version) as version from revisions
                 where version>=? and section in ('accounts','reserve','transactions')
                 group by section,entity
             )
             select section,entity,coalesce(previous,'null') from first_change
             join revisions using(section,entity,version)",
        )
        .bind(cursor)
        .fetch_all(&mut *db)
        .await?;
        ledger.rewind(skip, None)?;
    }
    let mut items = vec![];
    let mut next = None;
    'pages: loop {
        let events: Vec<(i64, chrono::DateTime<Utc>, String)> = sqlx::query_as(
            "select r.version,min(r.modified),a.action from revisions r
             join audit a on r.version=a.version
             where r.version<? and r.section in ('accounts','reserve','transactions')
             group by r.version order by r.version desc limit ?",
        )
        .bind(cursor)
        .bind((PAGE + 1) as i64)
        .fetch_all(&mut *db)
        .await?;
        let size = events.len();
        for (v, created, action) in events {
            cursor = v;
            let changes = sqlx::query_as(
                "select section,entity,coalesce(previous,'null') from revisions
                 where version=? and section in ('accounts','reserve','transactions')",
            )
            .bind(v)
            .fetch_all(&mut *db)
            .await?;
            let day = dashboard::owner_time(created, &zone).date_naive();
            if let Some(mut item) = ledger.rewind(changes, Some((&action, day)))? {
                if items.len() == PAGE {
                    next = Some(v + 1);
                    break 'pages;
                }
                item["version"] = json!(v);
                item["created"] = json!(created);
                items.push(item);
            }
        }
        if size <= PAGE {
            break;
        }
    }
    db.commit().await?;
    Ok(json!({"items":items,"next":next}))
}

#[cfg(test)]
mod tests;
