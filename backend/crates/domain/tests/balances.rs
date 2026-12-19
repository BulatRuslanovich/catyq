use catyq_domain::*;
use chrono::NaiveDate;
use serde_json::{Value, from_value, json};
fn day(s: &str) -> NaiveDate {
    s.parse().unwrap()
}
fn december() -> Book {
    let mut b:Book=from_value(json!({
        "start":"2026-12-19","reserve":8000000,
        "accounts":[
            {"id":"t","name":"Карта","kind":"card","date":"2026-12-19"},
            {"id":"s","name":"Сбер","kind":"card","date":"2026-12-19","opening":0},
            {"id":"save","name":"Сбережения","kind":"saving","date":"2026-12-19","opening":10050000}
        ],
        "schedules":{"target":3000000,"limits":{"Продукты":1200000,"Топливо":560000},
            "items":[
                {"id":"salary","kind":"income","name":"Зарплата","amount":4500000,"date":"2026-12-04"},
                {"id":"advance","kind":"income","name":"Аванс","amount":3500000,"date":"2026-12-18"},
                {"id":"study","kind":"income","name":"Стипендия","amount":800000,"date":"2026-12-23"},
                {"id":"home","kind":"bill","name":"Квартплата","amount":600000,"date":"2026-12-30"},
                {"id":"net","kind":"bill","name":"Интернет","amount":50000,"date":"2026-12-13"}
            ]}
    })).unwrap();
    b.reconcile("t", day("2026-12-19"), 50200, &Default::default())
        .unwrap();
    let mut plan = b.plan("2026-12").unwrap();
    for i in &mut plan.items {
        if i.date.unwrap() < b.start {
            i.status = "included".into()
        }
    }
    plan.limits_since = Some(b.start);
    b.plans.insert("2026-12".into(), plan);
    b
}
fn dash(b: &Book) -> Value {
    b.validate().unwrap();
    b.dashboard("2026-12", b.start, 12).unwrap()
}
#[test]
fn december_through_new_year() {
    let mut b = december();
    let d = dash(&b);
    for (key, n) in [
        ("total", 10100200),
        ("card", 50200),
        ("available", 1500200),
        ("forecast", 2300200),
        ("daily", 176938),
        ("days", 13),
        ("free", 540200),
        ("salary_days", 16),
        ("salary_daily", 143762),
    ] {
        assert_eq!(d[key], n, "{key}")
    }
    assert_eq!(d["partial_month"], true);
    let mut jan = b.plan("2027-01").unwrap();
    assert_eq!(jan.items[4].date, Some(day("2027-01-13")));
    jan.items[0].date = Some(day("2027-01-06"));
    b.plans.insert("2027-01".into(), jan);
    let d = dash(&b);
    assert_eq!(d["salary_days"], 18);
    assert_eq!(d["salary_daily"], 127788);
    b.plans.get_mut("2027-01").unwrap().items[3].date = Some(day("2027-01-02"));
    assert_eq!(dash(&b)["salary_balance"], 1700200);
    assert_eq!(
        b.plan("2027-02").unwrap().items[0].date,
        Some(day("2027-02-04"))
    );
    let d = b.dashboard("2026-12", day("2026-12-24"), 12).unwrap();
    assert_eq!(d["expected"], 0);
    assert_eq!(d["forecast"], 1500200);
}
#[test]
fn balance_cutoff_and_transfer() {
    let mut b = december();
    b.tx.push(from_value(json!({"id":"old","date":b.start,"account":"t","amount":-4275,"kind":"expense","category":"Продукты","batch":"bank"})).unwrap());
    assert_eq!(dash(&b)["card"], 50200);
    assert_eq!(dash(&b)["variable"], 1760000);
    b.tx.push(from_value(json!({"id":"new","date":b.start,"account":"t","amount":-10000,"kind":"expense","category":"Продукты"})).unwrap());
    let d = dash(&b);
    assert_eq!(d["card"], 40200);
    assert_eq!(d["free"], 540200);
    let review = b
        .reconcile("t", b.start, 50200, &[("new".into(), false)].into())
        .unwrap();
    assert_eq!(review["difference"], 0);
    b.tx.push(from_value(json!({"id":"move","date":b.start,"account":"save","amount":-1000000,"kind":"transfer","peer":"t"})).unwrap());
    let after = dash(&b);
    assert_eq!(after["card"], 1040200);
    for k in ["daily", "gross", "total", "reserve"] {
        assert_eq!(after[k], d[k])
    }
    b.accounts[1].opening = None;
    let d = dash(&b);
    assert_eq!(d["unknown_accounts"], 1);
    assert!(d["balances"][1]["balance"].is_null());
    assert_eq!(d["total"], 10100200 - 10000);
}
#[test]
fn shortage_before_income_and_final_bill() {
    let mut b = december();
    b.reserve = 9600000;
    b.plans.get_mut("2026-12").unwrap().items[3].date = Some(day("2026-12-23"));
    let d = dash(&b);
    assert_eq!(d["shortage"], json!({"date":"2026-12-23","amount":99800}));
    assert_eq!(d["forecast"], 700200);
    b.tx.push(from_value(json!({"id":"in","item":"study","account":"t","date":b.start,"amount":800000,"kind":"income"})).unwrap());
    let after = dash(&b);
    assert_eq!(after["expected"], 0);
    assert_eq!(after["total"], 10900200);
    assert_eq!(after["forecast"], d["forecast"]);
    b.tx.push(from_value(json!({"id":"pay","item":"home","account":"t","date":b.start,"amount":-570000,"kind":"expense"})).unwrap());
    assert_eq!(dash(&b)["pending"], 30000);
    b.tx[1].final_payment = true;
    assert_eq!(dash(&b)["forecast"], 730200);
    b.tx.clear();
    assert_eq!(dash(&b)["pending"], 600000);
    assert_eq!(dash(&b)["expected"], 800000);
}

#[test]
fn no_payday_no_invented_deposits_or_extra_days() {
    let mut b = december();
    b.schedules = Plan::template(b.start);
    let d = dash(&b);
    assert!(d["salary"].is_null());
    assert!(d["salary_daily"].is_null());
    assert_eq!(d["flow"].as_array().unwrap().len(), 13);
    assert_eq!(d["projection"][12], 13050000); // Only the explicit December target.
    b.tx.push(from_value(json!({"id":"scholarship","item":"study","account":"t","date":"2026-12-23","amount":800000,"kind":"income"})).unwrap());
    let d = dash(&b);
    assert_eq!(d["received"], 0);
    assert_eq!(d["expected"], 800000);
    assert_eq!(d["forecast"], 2300200);
    assert_eq!(d["available"], 1500200);
}
#[test]
fn linked_statement_transfer_is_not_an_expense() {
    let mut b = december();
    for (id, account, amount, original) in
        [("out", "save", -1000000, "in"), ("in", "t", 1000000, "out")]
    {
        b.tx.push(from_value(json!({"id":id,"original":original,"date":b.start,"account":account,"amount":amount,"kind":"transfer","batch":account,"after_check":true})).unwrap());
    }
    let d = dash(&b);
    assert_eq!(d["card"], 1050200);
    assert_eq!(d["available"], 1500200);
    assert_eq!(d["daily"], 176938);
    assert_eq!(d["gross"], 0);
}
