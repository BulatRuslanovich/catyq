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
const TABLES: [&str; 7] = [
    "owner",
    "entries",
    "audit",
    "batches",
    "reactions",
    "closed_months",
    "revisions",
];
pub static SETUP_DONE: tokio::sync::Notify = tokio::sync::Notify::const_new();

fn validate_snapshot(data: &Value) -> BackupResult<()> {
    if data["schema"] != 1
        || data["owner"].as_array().map(Vec::len) != Some(1)
        || data["owner"][0]["id"] != 1
        || !data["owner"][0]["data"].is_object()
        || !data["owner"][0]["password"].is_string()
        || !data["owner"][0]["version"].is_i64()
    {
        return Err("Invalid backup owner or schema".into());
    }
    for table in TABLES {
        // Copies made before migration 004 do not contain these tables.
        if data.get(table).is_none() && matches!(table, "closed_months" | "revisions") {
            continue;
        }
        if !data[table].is_array() {
            return Err("Missing backup table".into());
        }
    }
    Ok(())
}

async fn snapshot(pool: &PgPool) -> BackupResult<Vec<u8>> {
    let mut tx = pool.begin().await?;
    sqlx::query("set transaction isolation level repeatable read read only")
        .execute(&mut *tx)
        .await?;
    let mut data = json!({"schema":1});
    for table in TABLES {
        let sql = format!("select to_jsonb(t) from {table} t");
        data[table] = Value::Array(sqlx::query_scalar(&sql).fetch_all(&mut *tx).await?);
    }
    tx.commit().await?;
    validate_snapshot(&data)?;
    Ok(serde_json::to_vec(&data)?)
}

fn backup_name(name: &str) -> bool {
    let Some(stamp) = name
        .strip_prefix("catyq-")
        .and_then(|n| n.strip_suffix(".enc"))
    else {
        return false;
    };
    let stamp = match stamp.len() {
        15 => stamp,
        48 if stamp.as_bytes()[15] == b'-'
            && stamp.as_bytes()[16..].iter().all(u8::is_ascii_hexdigit) =>
        {
            &stamp[..15]
        }
        _ => return false,
    };
    chrono::NaiveDateTime::parse_from_str(stamp, "%Y%m%d-%H%M%S").is_ok()
}

pub async fn backup(pool: &PgPool, folder: &Path) -> BackupResult<PathBuf> {
    let key = cipher()?;
    let bytes = snapshot(pool).await?;
    let folder = folder.to_owned();
    let (path, name, size) = tokio::task::spawn_blocking(move || -> BackupResult<_> {
        fs::create_dir_all(&folder)?;
        let nonce = Aes256Gcm::generate_nonce(&mut OsRng);
        let body = key
            .encrypt(&nonce, bytes.as_ref())
            .map_err(|_| "Encryption failed")?;
        let name = format!("catyq-{}-{}.enc", Utc::now().format("%Y%m%d-%H%M%S"), id());
        let path = folder.join(&name);
        let tmp = path.with_extension("tmp");
        {
            use std::io::Write;
            let mut out = fs::File::create_new(&tmp)?;
            out.write_all(&nonce)?;
            out.write_all(&body)?;
            out.sync_all()?;
        }
        fs::rename(tmp, &path)?;
        let size = (nonce.len() + body.len()) as i64;
        if !readable(&path, size) {
            return Err("Backup unavailable".into());
        }
        for entry in fs::read_dir(folder)? {
            let file = entry?;
            if backup_name(&file.file_name().to_string_lossy())
                && file.file_type()?.is_file()
                && file
                    .metadata()?
                    .modified()?
                    .elapsed()
                    .is_ok_and(|age| age > Duration::from_secs(14 * 86400))
            {
                fs::remove_file(file.path())?;
            }
        }
        Ok((path, name, size))
    })
    .await??;
    sqlx::query("insert into backup_status(id,created,filename,file_size) values(1,now(),$1,$2)
        on conflict(id) do update set created=excluded.created, filename=excluded.filename, file_size=excluded.file_size")
        .bind(name).bind(size).execute(pool).await?;
    Ok(path)
}

fn readable(path: &Path, size: i64) -> bool {
    size >= 28
        && fs::symlink_metadata(path).is_ok_and(|m| m.is_file() && m.len() == size as u64)
        && fs::File::open(path).is_ok()
}

async fn decode(path: &Path) -> BackupResult<Value> {
    let path = path.to_owned();
    tokio::task::spawn_blocking(move || -> BackupResult<Value> {
        let raw = fs::read(path)?;
        if raw.len() < 28 {
            return Err("Truncated backup".into());
        }
        let bytes = cipher()?
            .decrypt(Nonce::from_slice(&raw[..12]), &raw[12..])
            .map_err(|_| "Authentication failed")?;
        let data = serde_json::from_slice(&bytes)?;
        validate_snapshot(&data)?;
        Ok(data)
    })
    .await?
}

async fn populate(tx: &mut Db<'_>, data: &Value) -> BackupResult<()> {
    for table in TABLES {
        sqlx::query(&format!("lock table {table} in access exclusive mode"))
            .execute(&mut **tx)
            .await?;
        if sqlx::query_scalar::<_, bool>(&format!("select exists(select 1 from {table})"))
            .fetch_one(&mut **tx)
            .await?
        {
            return Err("Database must be empty".into());
        }
        if data.get(table).is_none() {
            continue;
        }
        let rows = sqlx::query(&format!(
            "insert into {table} select * from jsonb_populate_recordset(null::{table},$1)"
        ))
        .bind(&data[table])
        .execute(&mut **tx)
        .await?
        .rows_affected();
        if rows != data[table].as_array().unwrap().len() as u64 {
            return Err("Incomplete restore".into());
        }
    }
    let (_, b) = load(tx, false).await.map_err(|_| "Unreadable data")?;
    if !b.accounts.is_empty() {
        b.validate()?
    }
    Ok(())
}

pub async fn restore(pool: &PgPool, path: &Path) -> BackupResult<()> {
    let data = decode(path).await?;
    let mut tx = pool.begin().await?;
    populate(&mut tx, &data).await?;
    tx.commit().await?;
    Ok(())
}

pub async fn verify_latest(pool: &PgPool, dir: &Path) -> BackupResult<()> {
    let name: String = sqlx::query_scalar(
        "select filename from backup_status where id=1 and filename is not null",
    )
    .fetch_one(pool)
    .await?;
    if !backup_name(&name) {
        return Err("Invalid filename".into());
    }
    let data = decode(&dir.join(&name)).await?;
    let mut tx = pool.begin().await?;
    // Only the temporary schema is visible to the same code used by real restores.
    sqlx::query("set local search_path = pg_temp")
        .execute(&mut *tx)
        .await?;
    for table in TABLES {
        sqlx::query(&format!(
            "create temporary table {table} (like public.{table} including all)"
        ))
        .execute(&mut *tx)
        .await?;
    }
    populate(&mut tx, &data).await?;
    tx.rollback().await?;
    let result =
        sqlx::query("update backup_status set verified_at=now() where id=1 and filename=$1")
            .bind(name)
            .execute(pool)
            .await?;
    if result.rows_affected() != 1 {
        return Err("Backup changed during verification".into());
    }
    Ok(())
}

#[derive(sqlx::FromRow)]
struct Status {
    filename: Option<String>,
    file_size: Option<i64>,
    recent: bool,
    verified_at: Option<chrono::DateTime<Utc>>,
}
pub async fn status(pool: &PgPool, dir: Option<&Path>) -> R<(bool, Option<chrono::DateTime<Utc>>)> {
    let Some(row) = sqlx::query_as::<_,Status>("select filename,file_size,created>now()-interval '24 hours' as recent,verified_at from backup_status where id=1")
        .fetch_optional(pool).await? else {
        return Ok((true,None));
    };
    let available = match (dir, row.filename, row.file_size) {
        (Some(dir), Some(name), Some(size)) if row.recent && backup_name(&name) => {
            let path = dir.join(name);
            tokio::task::spawn_blocking(move || readable(&path, size))
                .await
                .unwrap_or(false)
        }
        _ => false,
    };
    Ok((!available, row.verified_at))
}

async fn run_if_due(pool: &PgPool, dir: &Path) -> BackupResult<()> {
    let ready: bool = sqlx::query_scalar(
        "select exists(select 1 from owner where id=1 and jsonb_array_length(data->'accounts')>0)",
    )
    .fetch_one(pool)
    .await?;
    if ready
        && status(pool, Some(dir))
            .await
            .map_err(|_| "Backup status unavailable")?
            .0
    {
        backup(pool, dir).await?;
    }
    Ok(())
}

pub async fn daily(pool: PgPool, dir: PathBuf) {
    loop {
        if run_if_due(&pool, &dir).await.is_err() {
            eprintln!("Не удалось создать резервную копию");
        }
        tokio::select! {
            _ = tokio::time::sleep(Duration::from_secs(600)) => {},
            _ = SETUP_DONE.notified() => {},
        }
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_managed_names() {
        assert!(backup_name("catyq-20261219-191530.enc"));
        assert!(backup_name(&format!("catyq-20261219-191530-{}.enc", id())));
        assert!(!backup_name("catyq-20261219-191530.tmp"));
        assert!(!backup_name("../catyq-20261219-191530.enc"));
        assert!(!backup_name("catyq-saved.enc"));
    }

    #[sqlx::test]
    #[ignore = "requires local PostgreSQL with CREATEDB and BACKUP_KEY_FILE"]
    async fn restore_roundtrip(db: PgPool) {
        let dir = env::temp_dir().join(id());
        assert!(backup(&db, &dir).await.is_err());
        run_if_due(&db, &dir).await.unwrap();
        assert!(!dir.exists());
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
        run_if_due(&db, &dir).await.unwrap();
        assert!(!dir.exists());
        let mut tx = db.begin().await.unwrap();
        save(&mut tx, &Book::default(), &b, "test", "test", "test")
            .await
            .ok()
            .unwrap();
        tx.commit().await.unwrap();
        let blocked = dir.with_extension("blocked");
        fs::write(&blocked, []).unwrap();
        assert!(backup(&db, &blocked).await.is_err());
        fs::remove_file(blocked).unwrap();
        assert!(status(&db, Some(&dir)).await.ok().unwrap().0);
        run_if_due(&db, &dir).await.unwrap();
        let file = fs::read_dir(&dir).unwrap().next().unwrap().unwrap().path();
        assert!(!status(&db, Some(&dir)).await.ok().unwrap().0);
        verify_latest(&db, &dir).await.unwrap();
        assert!(status(&db, Some(&dir)).await.ok().unwrap().1.is_some());
        run_if_due(&db, &dir).await.unwrap();
        assert_eq!(fs::read_dir(&dir).unwrap().count(), 1);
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
        assert!(verify_latest(&db, &dir).await.is_err());
        fs::remove_file(file).unwrap();
        assert!(status(&db, Some(&dir)).await.ok().unwrap().0);
        run_if_due(&db, &dir).await.unwrap();
        assert!(!status(&db, Some(&dir)).await.ok().unwrap().0);
        let replacement = fs::read_dir(&dir).unwrap().next().unwrap().unwrap().path();
        fs::write(&replacement, [0; 20]).unwrap();
        assert!(status(&db, Some(&dir)).await.ok().unwrap().0);
        fs::remove_file(replacement).unwrap();
        fs::remove_dir(dir).unwrap();
    }
}
