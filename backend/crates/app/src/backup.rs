use super::*;
use aes_gcm::{
    Aes256Gcm, KeyInit, Nonce,
    aead::{Aead, AeadCore},
};
use std::{
    fs,
    path::{Path, PathBuf},
};
type BackupResult<T> = std::result::Result<T, Box<dyn std::error::Error + Send + Sync>>;
fn cipher() -> BackupResult<Aes256Gcm> {
    let key = fs::read(env::var("BACKUP_KEY_FILE")?)?;
    Ok(Aes256Gcm::new_from_slice(&key).map_err(|_| "Expected 32-byte key")?)
}
async fn snapshot(pool: &PgPool) -> BackupResult<Vec<u8>> {
    let mut tx = pool.begin().await?;
    sqlx::query("set transaction isolation level repeatable read read only")
        .execute(&mut *tx)
        .await?;
    let mut data = json!({"schema":1});
    for table in [
        "owner",
        "entries",
        "audit",
        "batches",
        "reactions",
        "closed_months",
        "revisions",
    ] {
        let sql = format!("select to_jsonb(t) from {table} t");
        data[table] = Value::Array(sqlx::query_scalar(&sql).fetch_all(&mut *tx).await?);
    }
    tx.commit().await?;
    Ok(serde_json::to_vec(&data)?)
}
pub async fn backup(pool: &PgPool, folder: &Path) -> BackupResult<PathBuf> {
    fs::create_dir_all(folder)?;
    let key = cipher()?;
    let bytes = snapshot(pool).await?;
    let sealed = tokio::task::spawn_blocking(move || {
        let nonce = Aes256Gcm::generate_nonce(&mut OsRng);
        let body = key
            .encrypt(&nonce, bytes.as_ref())
            .map_err(|_| "Encryption failed")?;
        Ok::<_, &str>([nonce.as_slice(), &body].concat())
    })
    .await??;
    let path = folder.join(format!("catyq-{}.enc", Utc::now().format("%Y%m%d-%H%M%S")));
    let tmp = path.with_extension("tmp");
    fs::write(&tmp, sealed)?;
    fs::rename(tmp, &path)?;
    for entry in fs::read_dir(folder)? {
        let file = entry?;
        let name = file.file_name();
        let n = name.to_string_lossy();
        if n.starts_with("catyq-")
            && n.ends_with(".enc")
            && n.len() == 25
            && file.metadata()?.modified()?.elapsed()? > Duration::from_secs(14 * 86400)
        {
            fs::remove_file(file.path())?
        }
    }
    sqlx::query("insert into backup_status(id,created) values(1,now()) on conflict(id) do update set created=now()").execute(pool).await?;
    Ok(path)
}
pub async fn restore(pool: &PgPool, path: &Path) -> BackupResult<()> {
    let raw = fs::read(path)?;
    if raw.len() < 28 {
        return Err("Truncated backup".into());
    }
    let bytes = cipher()?
        .decrypt(Nonce::from_slice(&raw[..12]), &raw[12..])
        .map_err(|_| "Authentication failed")?;
    let data: Value = serde_json::from_slice(&bytes)?;
    if data["schema"] != 1 || data["owner"].as_array().map(Vec::len) != Some(1) {
        return Err("Unknown schema".into());
    }
    let mut tx = pool.begin().await?;
    for table in [
        "owner",
        "entries",
        "audit",
        "batches",
        "reactions",
        "closed_months",
        "revisions",
    ] {
        sqlx::query(&format!("lock table {table} in access exclusive mode"))
            .execute(&mut *tx)
            .await?;
        if sqlx::query_scalar::<_, bool>(&format!("select exists(select 1 from {table})"))
            .fetch_one(&mut *tx)
            .await?
        {
            return Err("Database must be empty".into());
        }
        if data[table].is_null() && matches!(table, "closed_months" | "revisions") {
            continue;
        }
        sqlx::query(&format!(
            "insert into {table} select * from jsonb_populate_recordset(null::{table},$1)"
        ))
        .bind(&data[table])
        .execute(&mut *tx)
        .await?;
    }
    let (_, b) = load(&mut tx, false).await.map_err(|_| "Unreadable data")?;
    if !b.accounts.is_empty() {
        b.validate()?
    }
    tx.commit().await?;
    Ok(())
}
pub async fn stale(pool: &PgPool) -> R<bool> {
    Ok(sqlx::query_scalar(
        "select not exists(select 1 from backup_status where created>now()-interval '24 hours')",
    )
    .fetch_one(pool)
    .await?)
}
pub async fn daily(pool: PgPool, dir: PathBuf) {
    loop {
        if stale(&pool).await.unwrap_or(true) && backup(&pool, &dir).await.is_err() {
            eprintln!("Backup failed")
        }
        tokio::time::sleep(Duration::from_secs(600)).await
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[sqlx::test]
    #[ignore = "requires local PostgreSQL with CREATEDB and BACKUP_KEY_FILE"]
    async fn restore_roundtrip(db: PgPool) {
        let dir = env::temp_dir().join(id());
        let mut b = Book {
            zone: "Europe/Moscow".into(),
            schedules: Plan::template(),
            ..Book::default()
        };
        b.accounts.push(Account {
            id: "t".into(),
            name: "Тест".into(),
            date: Some(first("2026-12").unwrap()),
            opening: Some(100000),
            kind: "saving".into(),
            ..Default::default()
        });
        b.goals.push(Goal {
            id: "g".into(),
            name: "Резерв".into(),
            amount: 20000,
            allocated: 10000,
            ..Default::default()
        });
        let mut plan = b.plan("2026-12").unwrap();
        plan.items.push(Item {
            id: "event".into(),
            name: "Поездка".into(),
            kind: "event".into(),
            amount: 50000,
            ..Default::default()
        });
        b.plans.insert("2026-12".into(), plan);
        b.tx.push(Tx {
            id: "tx".into(),
            amount: -30989,
            date: first("2026-12").unwrap(),
            kind: "expense".into(),
            account: "t".into(),
            item: "event".into(),
            ..Default::default()
        });
        sqlx::query("insert into owner(password) values('test')")
            .execute(&db)
            .await
            .unwrap();
        let mut tx = db.begin().await.unwrap();
        save(&mut tx, &Book::default(), &b, "test", "test", "test")
            .await
            .ok()
            .unwrap();
        tx.commit().await.unwrap();
        let file = backup(&db, &dir).await.unwrap();
        assert!(restore(&db, &file).await.is_err());
        sqlx::query("truncate owner,entries,audit,batches,reactions,closed_months,revisions")
            .execute(&db)
            .await
            .unwrap();
        restore(&db, &file).await.unwrap();
        let mut tx = db.begin().await.unwrap();
        let (_, restored) = load(&mut tx, false).await.ok().unwrap();
        tx.commit().await.unwrap();
        let report = |b: &Book| {
            b.dashboard("2026-12", first("2026-12").unwrap(), 12)
                .unwrap()
        };
        assert_eq!(report(&b), report(&restored));
        let mut raw = fs::read(&file).unwrap();
        raw[14] ^= 1;
        fs::write(&file, raw).unwrap();
        assert!(restore(&db, &file).await.is_err());
        fs::remove_file(file).unwrap();
        fs::remove_dir(dir).unwrap();
    }
}
