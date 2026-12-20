use super::*;

async fn request(
    pool: &SqlitePool,
    path: &str,
    version: i64,
    data: Value,
    key: &str,
    status: u16,
) -> Value {
    let mut headers = HeaderMap::new();
    headers.insert("authorization", "Bearer local-test".parse().unwrap());
    headers.insert("x-catyq", "1".parse().unwrap());
    headers.insert("idempotency-key", key.parse().unwrap());
    let method = match path {
        "transactions/test" if data.get("amount").is_none() => Method::DELETE,
        "transactions/test" => Method::PATCH,
        "dashboard" | "history/balances" => Method::GET,
        _ => Method::POST,
    };
    // Omit cache hits shared between independent test databases.
    let params = HashMap::from([("days".into(), "31".into())]);
    let response = changes::execute(
        pool.clone(),
        path.into(),
        params,
        method,
        headers,
        json!({"version":version,"data":data}).to_string().into(),
    )
    .await
    .into_response();
    let code = response.status().as_u16();
    let body = axum::body::to_bytes(response.into_body(), 1024 * 1024)
        .await
        .unwrap();
    let result: Value = serde_json::from_slice(&body).unwrap();
    assert_eq!(code, status, "{path} {result}");
    result
}

fn date() -> NaiveDate {
    dashboard::owner_time(Utc::now(), "Europe/Moscow").date_naive()
}

async fn setup() -> SqlitePool {
    setup_with(sqlx::sqlite::SqliteConnectOptions::new().in_memory(true)).await
}

async fn setup_with(options: sqlx::sqlite::SqliteConnectOptions) -> SqlitePool {
    let pool = persistence::open(options).await.unwrap();
    sqlx::query("insert into owner(id,password) values(1,'unused')")
        .execute(&pool)
        .await
        .unwrap();
    sqlx::query("insert into sessions(token,expires) values(?,unixepoch()+600)")
        .bind(hash("local-test"))
        .execute(&pool)
        .await
        .unwrap();
    let data = json!({"start":date(),"zone":"Europe/Moscow","reserve":30000,
        "accounts":[{"date":date(),"name":"Карта","kind":"card","id":"card","opening":100000}],
        "goals":[{"id":"loan","name":"На кредит","allocated":30000}]});
    request(&pool, "setup", 0, data, "setup", 200).await;
    pool
}

async fn dashboard(pool: &SqlitePool) -> Value {
    request(pool, "dashboard", 0, json!({}), "", 200).await
}

fn expense(amount: i64) -> Value {
    json!({"id":"test","name":"Кофе","account":"card","date":date(),"amount":amount,"kind":"expense","category":"Еда"})
}

#[tokio::test]
async fn undo_is_atomic_versioned_and_single_use() {
    let pool = setup().await;
    let initial = dashboard(&pool).await;
    assert!(initial.get("undo").is_none());
    request(&pool, "undo", 1, json!({}), "empty", 422).await;
    request(&pool, "transactions", 1, expense(-4000), "coffee", 200).await;
    let before = dashboard(&pool).await;
    assert_eq!(
        before["undo"]["amounts"][0],
        json!({"label":"Карта","from":96000,"to":100000})
    );
    assert_eq!(before["undo"]["operation"]["name"], "Кофе");
    request(
        &pool,
        "reconcile/preview",
        2,
        json!({"reserve":40000}),
        "",
        200,
    )
    .await;
    request(&pool, "reconcile", 2, json!({"reserve":-1}), "bad", 422).await;
    assert_eq!(before["undo"], dashboard(&pool).await["undo"]);
    request(&pool, "undo", 2, json!({}), "", 422).await;
    request(&pool, "undo", 1, json!({}), "stale", 409).await;
    let result = request(&pool, "undo", 2, json!({}), "ok", 200).await;
    assert_eq!(result, json!({"version":3}));
    assert_eq!(
        request(&pool, "undo", 2, json!({}), "ok", 200).await,
        result
    );
    request(&pool, "undo", 3, json!({}), "twice", 422).await;
    let after = dashboard(&pool).await;
    for k in ["rows", "reserve", "total", "day_budget", "book", "goals"] {
        assert_eq!(after[k], initial[k], "{k}");
    }
    assert!(after.get("undo").is_none());
    let history = request(&pool, "history/balances", 0, json!({}), "", 200).await;
    assert_eq!(history["items"][0]["version"], 3);
    assert_eq!(history["items"][0]["amounts"], before["undo"]["amounts"]);
    assert_eq!(history["items"][1]["reason"], "Расход · Кофе");
    assert_eq!(
        history["items"][1]["amounts"][0],
        json!({"label":"Карта","from":100000,"to":96000})
    );
}

#[tokio::test]
async fn undo_edits_deletes_and_reserve_spending() {
    let pool = setup().await;
    request(&pool, "transactions", 1, expense(-4000), "new", 200).await;
    let original = dashboard(&pool).await;
    request(&pool, "transactions/test", 2, expense(-1000), "edit", 200).await;
    request(&pool, "undo", 2, json!({}), "old-screen", 409).await;
    request(&pool, "undo", 3, json!({}), "undo-edit", 200).await;
    assert_eq!(dashboard(&pool).await["rows"], original["rows"]);
    request(
        &pool,
        "transactions/test",
        4,
        json!({"id":"test"}),
        "delete",
        200,
    )
    .await;
    assert_eq!(dashboard(&pool).await["rows"], json!([]));
    request(&pool, "undo", 5, json!({}), "undo-delete", 200).await;
    assert_eq!(dashboard(&pool).await["rows"], original["rows"]);
    request(
        &pool,
        "reserve-expense",
        6,
        json!({"existing":"test","goal":"loan"}),
        "reserve",
        200,
    )
    .await;
    let pending = dashboard(&pool).await;
    assert_eq!(pending["reserve"], 26000);
    assert_eq!(pending["undo"]["amounts"][0]["to"], 30000);
    request(&pool, "undo", 7, json!({}), "undo-reserve", 200).await;
    let after = dashboard(&pool).await;
    for k in ["rows", "reserve", "goals", "day_budget"] {
        assert_eq!(after[k], original[k], "{k}");
    }
}

#[tokio::test]
async fn undo_restores_import_state_and_prevents_duplicate_rows() {
    let pool = setup().await;
    let mut row = expense(-500);
    row["batch"] = json!("sample");
    let batch = json!({"version":1,"id":"sample","applied":false,"account":"card","rows":[row],"closed":[]});
    sqlx::query("insert into batches(id,account,file,data) values('sample','card','file',?)")
        .bind(batch)
        .execute(&pool)
        .await
        .unwrap();
    request(&pool, "imports/sample/apply", 1, json!({}), "apply", 200).await;
    let imported = dashboard(&pool).await;
    assert_eq!(imported["total"], 99500);
    request(&pool, "undo", 2, json!({}), "undo-import", 200).await;
    let restored = dashboard(&pool).await;
    assert_eq!(restored["total"], 100000);
    assert_eq!(restored["imports"][0]["applied"], false);
    sqlx::query("update batches set data=json_set(data,'$.version',3)")
        .execute(&pool)
        .await
        .unwrap();
    request(
        &pool,
        "imports/sample/apply",
        3,
        json!({}),
        "apply-again",
        200,
    )
    .await;
    request(&pool, "imports/sample/undo", 4, json!({}), "remove", 200).await;
    sqlx::query("delete from batches where not applied")
        .execute(&pool)
        .await
        .unwrap();
    request(&pool, "undo", 5, json!({}), "restore", 200).await;
    let current = dashboard(&pool).await;
    assert_eq!(current["rows"], imported["rows"]);
    assert_eq!(current["imports"][0]["applied"], true);
}

#[tokio::test]
async fn undo_survives_reopening_the_database_and_restores_reconciliation() {
    let path = std::env::temp_dir().join(format!("catyq-{}.sqlite", id()));
    let pool = setup_with(
        sqlx::sqlite::SqliteConnectOptions::new()
            .filename(&path)
            .create_if_missing(true),
    )
    .await;
    let before = dashboard(&pool).await;
    let change = json!({
        "date": date(), "accounts": [{"id":"card","amount":110000}], "reserve":40000,
        "reserve_goals":[{"id":"loan","balance":39000}]
    });
    request(&pool, "reconcile", 1, change, "check", 200).await;
    pool.close().await;
    let pool = persistence::open(sqlx::sqlite::SqliteConnectOptions::new().filename(&path))
        .await
        .unwrap();
    let state = dashboard(&pool).await;
    assert_eq!(state["undo"]["amounts"][0]["to"], 30000);
    assert_eq!(state["total"], 110000);
    request(&pool, "undo", 2, json!({}), "restore", 200).await;
    let after = dashboard(&pool).await;
    pool.close().await;
    std::fs::remove_file(path).unwrap();
    for k in ["book", "goals", "day_budget", "balances", "reserve"] {
        assert_eq!(after[k], before[k], "{k}");
    }
}

#[tokio::test]
async fn undo_reopening_restores_the_original_frozen_month() {
    let pool = setup().await;
    let month = ym(date());
    let close = format!("plans/{month}/close");
    request(&pool, &close, 1, json!({}), "close", 200).await;
    let frozen = dashboard(&pool).await;
    assert_eq!(frozen["closed_version"], 2);
    request(
        &pool,
        &format!("plans/{month}/reopen"),
        2,
        json!({}),
        "reopen",
        200,
    )
    .await;
    request(&pool, "undo", 3, json!({}), "undo-open", 200).await;
    let after = dashboard(&pool).await;
    assert_eq!(after["plan"]["closed"], true);
    assert_eq!(after["closed_version"], 2);
    assert!(after.get("undo").is_none());
}

#[tokio::test]
async fn calculated_loan_round_trips_and_can_be_undone() {
    let pool = setup().await;
    let start = first(&ym(date())).unwrap() + chrono::Months::new(1) + chrono::Days::new(4);
    let payments:Vec<_>=(0..6).map(|i|json!({"date":start+chrono::Months::new(i),"amount":if i==5 {2_500_000} else {2_900_000}})).collect();
    let data = json!({"debt":17_000_000,"loan_monthly":2_900_000,"loan_rate_bps":1250,"payments":payments});
    request(&pool, "loans", 1, data, "schedule", 200).await;
    let d = dashboard(&pool).await;
    assert_eq!(d["book"]["loan_payments"], json!(payments));
    assert_eq!(d["book"]["loan_monthly"], 2_900_000);
    assert_eq!(d["book"]["loan_rate_bps"], 1250);
    assert_eq!(d["book"]["last_payment"], 2_500_000);
    assert_eq!(d["loan_paid"], 0);
    assert_eq!(d["card"], 100000);
    request(&pool, "undo", 2, json!({}), "cancel-loan", 200).await;
    let book = dashboard(&pool).await["book"].take();
    assert_eq!(book["loan_payments"], json!([]));
    assert!(book["loan_monthly"].is_null());
}
