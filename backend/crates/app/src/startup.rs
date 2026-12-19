use super::*;

fn read_password() -> String {
    let mut password = String::new();
    std::io::stdin().read_line(&mut password).unwrap();
    assert!(
        password.trim_end().chars().count() >= 12,
        "Минимум 12 символов"
    );
    Argon2::default()
        .hash_password(
            password.trim_end().as_bytes(),
            &SaltString::generate(&mut OsRng),
        )
        .unwrap()
        .to_string()
}

pub async fn server() {
    let command = env::args().nth(1);
    match command.as_deref() {
        Some("--version") => {
            println!("catyq {}", env!("CARGO_PKG_VERSION"));
            return;
        }
        Some("healthcheck") => {
            health::probe().await;
            return;
        }
        Some("hash") => {
            println!("{}", read_password());
            return;
        }
        Some("reset-password") | None => {}
        _ => {
            eprintln!("catyq [--version|hash|reset-password|healthcheck]");
            std::process::exit(2)
        }
    }
    tracing_subscriber::fmt::init();
    let options = sqlx::sqlite::SqliteConnectOptions::new()
        .filename(env::var_os("CATYQ_DB").expect("CATYQ_DB"))
        .create_if_missing(command.is_none());
    let db = persistence::open(options).await.expect("SQLite");
    if command.is_some() {
        let hash = read_password();
        let mut tx = db.begin().await.unwrap();
        let changed = sqlx::query("update owner set password=$1 where id=1")
            .bind(hash)
            .execute(&mut *tx)
            .await
            .unwrap();
        assert_eq!(changed.rows_affected(), 1);
        sqlx::query("delete from sessions")
            .execute(&mut *tx)
            .await
            .unwrap();
        tx.commit().await.unwrap();
        return;
    }
    let hash = env::var("OWNER_HASH").expect("OWNER_HASH");
    assert!(hash.starts_with("$argon2id$") && PasswordHash::new(hash.trim()).is_ok());
    sqlx::query("insert into owner(id,password) values(1,$1) on conflict(id) do nothing")
        .bind(hash.trim())
        .execute(&db)
        .await
        .unwrap();
    sqlx::query("update import_jobs set finished=true,error='Обработка прервана. Загрузите файл повторно' where not finished").execute(&db).await.unwrap();
    let pool = db.clone();
    tokio::spawn(async move {
        loop {
            let failed = maintenance(&pool).await.is_err();
            health::MAINTENANCE_FAILED.store(failed, std::sync::atomic::Ordering::Relaxed);
            if failed {
                eprintln!("Ошибка фонового обслуживания");
            }
            tokio::time::sleep(Duration::from_secs(60)).await
        }
    });
    let app = Router::new()
        .route("/health/ready", axum::routing::get(health::ready))
        .route("/api/v1/auth/login", axum::routing::post(auth::login))
        .route("/api/v1/auth/refresh", axum::routing::post(auth::refresh))
        .route("/api/v1/dashboard", any(dashboard::dashboard))
        .route("/api/v1/transactions", any(transactions::list_or_create))
        .route("/api/v1/transactions/{id}", any(transactions::edit))
        .route("/api/v1/{*path}", any(changes::endpoint))
        .with_state(db);
    let app = if let Some(web) = env::var_os("WEB_DIR") {
        app.fallback_service(ServeDir::new(web))
    } else {
        app
    };
    let app = app.layer(DefaultBodyLimit::max(21 * 1024 * 1024)).layer(
        SetResponseHeaderLayer::overriding(
            header::CACHE_CONTROL,
            "no-store".parse::<header::HeaderValue>().unwrap(),
        ),
    );
    let listener =
        tokio::net::TcpListener::bind(env::var("BIND").unwrap_or_else(|_| "127.0.0.1:8787".into()))
            .await
            .unwrap();
    axum::serve(listener, app)
        .with_graceful_shutdown(shutdown())
        .await
        .unwrap()
}

async fn shutdown() {
    #[cfg(unix)]
    {
        use tokio::signal::unix::{SignalKind, signal};
        let mut stop = signal(SignalKind::terminate()).unwrap();
        tokio::select! {
            _ = stop.recv() => {},
            _ = tokio::signal::ctrl_c() => {},
        }
    }
    #[cfg(not(unix))]
    tokio::signal::ctrl_c().await.unwrap();
}
async fn maintenance(pool: &SqlitePool) -> R<()> {
    sqlx::query("delete from import_jobs where created<datetime('now','-1 day')")
        .execute(pool)
        .await?;
    sqlx::query("delete from attempts where bucket<unixepoch()/60-1440")
        .execute(pool)
        .await?;
    sqlx::query("delete from batches where not applied and created<datetime('now','-1 day')")
        .execute(pool)
        .await?;
    sqlx::query("delete from sessions where created<unixepoch()-2592000 or (refresh is null and expires<unixepoch())").execute(pool).await?;
    let mut db = pool.begin().await?;
    let (v, ver): (Value, i64) = sqlx::query_as("select data,version from owner where id=1")
        .fetch_one(&mut *db)
        .await?;
    let mut b: Book = from_value(v)?;
    let now = Utc::now()
        .with_timezone(&b.zone.parse().unwrap_or(chrono_tz::Europe::Moscow))
        .date_naive();
    let m = ym(now);
    if !b.accounts.is_empty() && !b.plans.contains_key(&m) && b.start <= now {
        let old = b.clone();
        b.plans.insert(m.clone(), b.plan(&m)?);
        history::record(&mut db, &old, &b, ver + 1).await?;
        sqlx::query("update owner set data=$1,version=version+1")
            .bind(json!(b))
            .execute(&mut *db)
            .await?;
    }
    db.commit().await?;
    Ok(())
}
