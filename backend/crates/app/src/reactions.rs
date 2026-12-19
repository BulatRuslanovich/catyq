use super::*;
use chrono::{Datelike, Days, Months, NaiveDate};
pub async fn record(db: &mut Db<'_>, old: &Book, b: &Book, today: NaiveDate) -> R<()> {
    let mut events = vec![];
    let previous: HashSet<_> = old
        .tx
        .iter()
        .filter(|t| t.kind == "income" && matches!(t.item.as_str(), "salary" | "advance"))
        .map(|t| &t.id)
        .collect();
    for t in &b.tx {
        if t.kind == "income"
            && matches!(t.item.as_str(), "salary" | "advance")
            && t.date == today
            && !previous.contains(&t.id)
        {
            events.push((format!("salary:{}", t.id), 2))
        }
    }
    for g in &b.goals {
        if g.amount > 0
            && g.allocated - b.spent_goal(&g.id) >= g.amount
            && !old
                .goals
                .iter()
                .any(|o| o.id == g.id && o.allocated - old.spent_goal(&o.id) >= o.amount)
        {
            events.push((format!("goal:{}", g.id), 5))
        }
    }
    let monday = today - Days::new(today.weekday().num_days_from_monday() as u64 + 7);
    let sunday = monday + Days::new(6);
    if !b.partial
        && !b.accounts.is_empty()
        && !b.tx.iter().any(|t| {
            t.date >= monday
                && t.date <= sunday
                && (t.kind == "unknown" || t.category == "Без категории")
        })
        && b.start <= monday
        && b.accounts.iter().all(|a| {
            a.checked.is_some_and(|d| d >= sunday)
                && a.opening.is_some()
                && a.date.is_some_and(|d| d <= monday)
        })
    {
        let mut budget = 0i64;
        let mut spent = 0i64;
        for i in 0..7 {
            let date = monday + Days::new(i);
            let start = date.with_day(1).unwrap();
            let count = (start + Months::new(1) - start).num_days();
            let p = b.plan(&ym(date))?;
            let total = p.limits.values().sum::<i64>();
            budget += total / count + i64::from((date.day0() as i64) < total % count);
            spent +=
                b.tx.iter()
                    .filter(|t| t.date == date && t.kind == "expense")
                    .flat_map(Tx::splits)
                    .filter(|a| p.limits.contains_key(&a.category))
                    .map(|a| a.amount - a.funded)
                    .sum::<i64>();
        }
        if budget > spent {
            events.push((format!("week:{monday}"), 1))
        }
    }
    for (key, mood) in events {
        sqlx::query("insert into reactions(id,mood) values($1,$2) on conflict do nothing")
            .bind(key)
            .bind(mood)
            .execute(&mut **db)
            .await?;
    }
    Ok(())
}

pub async fn claim(db: &mut Db<'_>) -> R<Option<i32>> {
    Ok(sqlx::query_scalar::<_,i32>("update reactions set seen=true where not seen and created>datetime('now','-1 day') returning mood").fetch_all(&mut **db).await?.into_iter().max())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[tokio::test]
    async fn one_scene_across_sessions() {
        let pool = persistence::open(sqlx::sqlite::SqliteConnectOptions::new().in_memory(true))
            .await
            .unwrap();
        let now = first("2026-03").unwrap() + Days::new(1);
        let mut b = Book {
            start: first("2026-01").unwrap(),
            schedules: Plan::template(now),
            ..Book::default()
        };
        b.accounts.push(Account {
            id: "t".into(),
            kind: "card".into(),
            date: Some(b.start),
            opening: Some(0),
            ..Default::default()
        });
        let mut db = pool.begin().await.unwrap();
        b.tx.push(Tx {
            id: "t1".into(),
            date: now,
            kind: "transfer".into(),
            item: "salary".into(),
            amount: 100,
            ..Default::default()
        });
        record(&mut db, &Book::default(), &b, now)
            .await
            .ok()
            .unwrap();
        assert_eq!(claim(&mut db).await.ok().unwrap(), None);
        let old = b.clone();
        b.tx[0].kind = "income".into();
        record(&mut db, &old, &b, now).await.ok().unwrap();
        assert_eq!(claim(&mut db).await.ok().unwrap(), Some(2));
        record(&mut db, &old, &b, now).await.ok().unwrap();
        assert_eq!(claim(&mut db).await.ok().unwrap(), None);
        b.accounts[0].checked = Some(now);
        b.schedules.limits.insert("Продукты".into(), 100000);
        b.goals.push(Goal {
            id: "goal".into(),
            amount: 100,
            allocated: 100,
            ..Default::default()
        });
        record(&mut db, &old, &b, now).await.ok().unwrap();
        let count: i64 = sqlx::query_scalar("select count(*) from reactions where not seen")
            .fetch_one(&mut *db)
            .await
            .unwrap();
        assert_eq!(count, 2);
        db.commit().await.unwrap();
        async fn consume(pool: &SqlitePool) -> Option<i32> {
            let mut db = pool.begin().await.unwrap();
            let seen = claim(&mut db).await.ok().unwrap();
            db.commit().await.unwrap();
            seen
        }
        let (a, b) = tokio::join!(consume(&pool), consume(&pool));
        assert!(matches!((a, b), (Some(5), None) | (None, Some(5))));
    }
}
