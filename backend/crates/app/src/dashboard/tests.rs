use super::*;

#[test]
fn rollover_uses_owner_midnight() {
    let before = "2026-12-19T20:59:59Z".parse().unwrap();
    let after = before + chrono::Duration::seconds(1);
    let mut b:Book=serde_json::from_value(json!({"zone":"Europe/Moscow","accounts":[{"date":"2026-12-19","name":"Card","id":"t","kind":"card","opening":1800200}],"schedules":{"items":[{"kind":"income","name":"Salary","id":"salary","date":"2026-12-04","amount":100}]}})).unwrap();
    b.tx.push(Tx {
        date: owner_time(before, &b.zone).date_naive(),
        kind: "expense".into(),
        account: "t".into(),
        amount: -65000,
        ..Default::default()
    });
    let view = |time| {
        let d = owner_time(time, &b.zone);
        b.dashboard(&ym(d.date_naive()), d.date_naive(), d.hour())
            .unwrap()
    };
    assert_eq!(view(before)["day_budget"]["remaining"], 47512);
    assert_eq!(view(after)["day_budget"]["remaining"], 115680);
    assert_eq!(view(after)["day_budget"]["spent"], 0);
}

#[tokio::test]
async fn mascot_hints_only_on_the_current_dashboard() {
    let pool = persistence::open(sqlx::sqlite::SqliteConnectOptions::new().in_memory(true))
        .await
        .unwrap();
    sqlx::query("insert into owner(id,password) values(1,'unused')")
        .execute(&pool)
        .await
        .unwrap();
    let today = owner_time(Utc::now(), "Europe/Moscow").date_naive();
    let month = first(&ym(today)).unwrap();
    let start = month - chrono::Months::new(1);
    let mut b: Book = from_value(json!({
        "start":start, "zone":"Europe/Moscow", "reserve":7500,
        "goals":[{"id":"loan","name":"На кредит","amount":10000,"allocated":7500}],
        "schedules":{"items":[{"kind":"income","name":"Зарплата","id":"salary",
            "date":today.succ_opt().unwrap(),"amount":4500000}]},
        "accounts":[{"date":start,"name":"Карта","kind":"card","id":"card","opening":100000},
                    {"date":start,"name":"Вклад","kind":"saving","id":"save","opening":1207500}]
    }))
    .unwrap();
    for (date, amount) in [(start, -10000), (month, -11800)] {
        b.tx.push(
            from_value(
                json!({"id":ym(date),"name":"Магазин","account":"card","date":date,
            "amount":amount,"kind":"expense","category":"Продукты"}),
            )
            .unwrap(),
        );
    }
    b.tx.push(
        from_value(
            json!({"id":"coffee","name":"Кофе","account":"card","date":today.pred_opt().unwrap(),
        "amount":-700,"kind":"expense","category":"Кафе"}),
        )
        .unwrap(),
    );
    let mut db = pool.begin().await.unwrap();
    persistence::save(&mut db, &Book::default(), &b, "setup", "", "")
        .await
        .ok()
        .unwrap();
    db.commit().await.unwrap();
    for period in [month, start] {
        let q = HashMap::from([("month".into(), ym(period)), ("days".into(), "31".into())]);
        let res = read(pool.clone(), "dashboard", &q).await.ok().unwrap();
        let body = axum::body::to_bytes(res.into_body(), 1024 * 1024)
            .await
            .unwrap();
        let data: Value = serde_json::from_slice(&body).unwrap();
        if period == month {
            assert_eq!(data["loan_hint"]["percent"], 75);
            assert_eq!(data["card_hint"], json!({"card":77500,"available":1200000}));
            assert_eq!(data["category_hint"]["percent"], 18);
            assert_eq!(data["payday_hint"]["days"], 7);
            assert!(data["payday_hint"]["remaining"].is_number());
        } else {
            assert!(data.get("loan_hint").is_none());
            assert!(data.get("card_hint").is_none());
            assert!(data.get("category_hint").is_none());
            assert!(data.get("payday_hint").is_none());
        }
    }
}
