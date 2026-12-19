use super::*;

async fn commit(pool: &SqlitePool, old: &Book, b: &Book, path: &str) {
    let mut db = pool.begin().await.unwrap();
    persistence::save(&mut db, old, b, path, "", "")
        .await
        .ok()
        .unwrap();
    // 1 January in the owner's time zone, 31 December in UTC.
    sqlx::query("update revisions set modified='2026-12-31T21:30:00.000Z' where version=(select version from owner)")
        .execute(&mut *db).await.unwrap();
    db.commit().await.unwrap();
}

async fn setup() -> (SqlitePool, Book) {
    let pool = persistence::open(sqlx::sqlite::SqliteConnectOptions::new().in_memory(true))
        .await
        .unwrap();
    sqlx::query("insert into owner(id,password) values(1,'unused')")
        .execute(&pool)
        .await
        .unwrap();
    let b: Book = from_value(json!({
        "start":"2027-01-01","zone":"Europe/Moscow","reserve":30000,
        "accounts":[
            {"id":"card","kind":"card","name":"Карта","date":"2027-01-01","opening":100000},
            {"id":"save","kind":"saving","name":"Вклад","date":"2027-01-01","opening":0}
        ]
    }))
    .unwrap();
    commit(&pool, &Book::default(), &b, "setup").await;
    (pool, b)
}

#[tokio::test]
async fn groups_transfers_and_restores_historical_checkpoints() {
    let (pool, b) = setup().await;
    let mut moved = b.clone();
    moved.tx.push(Tx {
        id: "tx".into(),
        kind: "transfer".into(),
        amount: -5000,
        account: "card".into(),
        peer: "save".into(),
        date: b.start,
        ..Default::default()
    });
    commit(&pool, &b, &moved, "transactions").await;
    let mut checked = moved.clone();
    checked.reserve = 40000;
    checked
        .reconcile("card", b.start, 91000, &Default::default())
        .unwrap();
    commit(&pool, &moved, &checked, "reconcile").await;
    commit(&pool, &checked, &moved, "undo").await;
    let page = list(&pool, &HashMap::new()).await.ok().unwrap();
    let entries = page["items"].as_array().unwrap();
    assert_eq!(entries.len(), 4);
    assert_eq!(entries[0]["reason"], "Отмена последнего действия");
    assert_eq!(
        entries[0]["amounts"],
        json!([
            {"label":"Резерв","from":40000,"to":30000},
            {"label":"Карта","from":91000,"to":95000}
        ])
    );
    assert_eq!(entries[1]["amounts"][1]["from"], 95000);
    assert_eq!(entries[1]["amounts"][1]["to"], 91000);
    assert_eq!(entries[2]["reason"], "Перевод");
    assert_eq!(
        entries[2]["amounts"],
        json!([
            {"label":"Карта","from":100000,"to":95000},
            {"label":"Вклад","from":0,"to":5000}
        ])
    );
    assert_eq!(
        entries[3]["amounts"][2],
        json!({"label":"Вклад","from":null,"to":0})
    );
    assert!(page["next"].is_null());
}

#[tokio::test]
async fn included_import_is_not_counted_again_and_renames_do_not_rewrite_history() {
    let (pool, mut b) = setup().await;
    let initial = b.clone();
    b.reconcile("card", b.start, 92000, &Default::default())
        .unwrap();
    commit(&pool, &initial, &b, "reconcile").await;
    let mut imported = b.clone();
    imported.tx.push(Tx {
        id: "row".into(),
        name: "Кофе".into(),
        kind: "expense".into(),
        account: "card".into(),
        date: b.start,
        amount: -8000,
        batch: "batch".into(),
        ..Default::default()
    });
    commit(&pool, &b, &imported, "imports/batch/apply").await;
    let mut renamed = imported.clone();
    renamed.accounts[0].name = "Новое имя".into();
    commit(&pool, &imported, &renamed, "accounts/card").await;
    let page = list(&pool, &HashMap::new()).await.ok().unwrap();
    assert_eq!(page["items"].as_array().unwrap().len(), 2);
    assert_eq!(
        page["items"][0]["amounts"][0],
        json!({"label":"Карта","from":100000,"to":92000})
    );
}

#[tokio::test]
async fn cursor_is_stable_across_new_writes_and_multiple_edits() {
    let (pool, mut b) = setup().await;
    for _ in 0..27 {
        let prior = b.clone();
        b.reserve += 1;
        commit(&pool, &prior, &b, "reconcile").await;
    }
    let first = list(&pool, &HashMap::new()).await.ok().unwrap();
    assert_eq!(first["items"].as_array().unwrap().len(), PAGE);
    assert_eq!(first["items"][24]["version"], 4);
    let prior = b.clone();
    b.reserve = 80000;
    commit(&pool, &prior, &b, "reconcile").await;
    let cursor = HashMap::from([("before".to_owned(), first["next"].to_string())]);
    let second = list(&pool, &cursor).await.ok().unwrap();
    assert_eq!(second["items"].as_array().unwrap().len(), 3);
    assert_eq!(second["items"][0]["version"], 3);
    assert_eq!(second["items"][0]["amounts"][0]["to"], 30002);
    assert!(second["next"].is_null());
    assert!(
        list(
            &pool,
            &HashMap::from([("before".to_owned(), "0".to_owned())])
        )
        .await
        .is_err()
    );
}
