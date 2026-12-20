use super::*;

// A single connection serializes reads and writes for this one-owner application.
pub async fn open(
    options: sqlx::sqlite::SqliteConnectOptions,
) -> std::result::Result<SqlitePool, sqlx::Error> {
    let pool = sqlx::sqlite::SqlitePoolOptions::new()
        .max_connections(1)
        .connect_with(options)
        .await?;
    let mut db = pool.begin().await?;
    sqlx::raw_sql(include_str!("../schema.sql"))
        .execute(&mut *db)
        .await?;
    db.commit().await?;
    Ok(pool)
}

// Measure the time spent holding the connection, excluding queueing.
pub struct LockTimer(std::time::Instant);
impl LockTimer {
    pub fn committed(self, operation: &'static str) {
        if env::var("CATYQ_MEASURE").as_deref() == Ok("1") {
            eprintln!(
                "transaction_us {operation} {}",
                self.0.elapsed().as_micros()
            );
        }
    }
}

pub async fn load(db: &mut Db<'_>) -> R<(i64, Book, LockTimer)> {
    let timer = LockTimer(std::time::Instant::now());
    let (version, v): (i64, Value) = sqlx::query_as("select version,data from owner where id=1")
        .fetch_one(&mut **db)
        .await?;
    let mut b: Book = from_value(v)?;
    let tx: Vec<Value> =
        sqlx::query_scalar("select data from entries order by day desc,rowid desc")
            .fetch_all(&mut **db)
            .await?;
    b.tx = tx
        .into_iter()
        .map(from_value)
        .collect::<std::result::Result<_, _>>()?;
    Ok((version, b, timer))
}

pub async fn save(
    db: &mut Db<'_>,
    old: &Book,
    b: &Book,
    path: &str,
    key: &str,
    digest: &str,
) -> R<()> {
    b.validate()?;
    let prev: HashMap<_, _> = old.tx.iter().map(|t| (&t.id, t)).collect();
    let current: HashMap<_, _> = b.tx.iter().map(|t| (&t.id, t)).collect();
    for t in old.tx.iter().chain(&b.tx) {
        if prev.get(&t.id) != current.get(&t.id)
            && old.plans.get(&ym(t.date)).is_some_and(|p| p.closed)
            && b.plans.get(&ym(t.date)).is_none_or(|p| p.closed)
        {
            return Err("Сначала откройте закрытый месяц для пересмотра".into());
        }
    }
    let removed: Vec<_> = prev
        .keys()
        .filter(|k| !current.contains_key(**k))
        .map(|k| k.as_str())
        .collect();
    sqlx::query("delete from entries where id in (select value from json_each($1))")
        .bind(json!(removed))
        .execute(&mut **db)
        .await?;
    let changed: Vec<_> =
        b.tx.iter()
            .filter(|t| prev.get(&t.id).copied() != Some(*t))
            .collect();
    for chunk in changed.chunks(1000) {
        let mut q = sqlx::QueryBuilder::new("insert into entries(id,day,search_name,data) ");
        q.push_values(chunk, |mut row, t| {
            row.push_bind(&t.id)
                .push_bind(t.date)
                .push_bind(t.name.to_lowercase())
                .push_bind(json!(t));
        });
        q.push(" on conflict(id) do update set data=excluded.data,search_name=excluded.search_name,day=excluded.day");
        q.build().execute(&mut **db).await?;
    }
    let version: i64 = sqlx::query_scalar(
        "update owner set data=$1,version=version+1 where id=1 returning version",
    )
    .bind(json!(b))
    .fetch_one(&mut **db)
    .await?;
    history::record(db, old, b, version).await?;
    sqlx::query("insert into audit(version,action,key,digest) values($1,$2,$3,$4)")
        .bind(version)
        .bind(path)
        .bind(if key.is_empty() { None } else { Some(key) })
        .bind(digest)
        .execute(&mut **db)
        .await?;
    Ok(())
}

// Keep calculation inputs complete. Only the list endpoint pages through SQL.
pub async fn page(pool: &SqlitePool, q: &HashMap<String, String>) -> R<Vec<Value>> {
    let month = q
        .get("month")
        .filter(|s| !s.is_empty())
        .map(|s| first(s))
        .transpose()
        .map_err(|msg| Error::from(msg).at("month"))?;
    let offset = q
        .get("offset")
        .and_then(|s| s.parse::<i64>().ok())
        .unwrap_or(0)
        .max(0);
    Ok(sqlx::query_scalar(
        "select data from entries
       where ($1 is null or (day >= $1 and day < date($1,'+1 month')))
       and ($2 is null or data->>'account' = $2)
       and ($3 is null or instr(search_name,$3) > 0)
       order by day desc,rowid desc limit 500 offset $4",
    )
    .bind(month)
    .bind(q.get("account"))
    .bind(q.get("search").map(|s| s.to_lowercase()))
    .bind(offset)
    .fetch_all(pool)
    .await?)
}
