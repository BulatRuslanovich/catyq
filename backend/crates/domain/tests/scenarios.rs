use catyq_domain::*;
use chrono::NaiveDate;
use serde_json::{Value, from_value, json};
const M: &str = "2026-12";
fn date(s: &str) -> NaiveDate {
    s.parse().unwrap()
}
fn book() -> Book {
    let mut b:Book=from_value(json!({"accounts":[{"id":"t","name":"Карта","kind":"card","date":"2026-12-01","opening":200000},{"id":"save","name":"Капитал","kind":"saving","date":"2026-12-01","opening":9500000}]})).unwrap();
    b.schedules = Plan::template();
    b
}
fn add(b: &mut Book, n: i64, category: &str, item: &str) {
    b.tx.push(Tx {
        id: b.tx.len().to_string(),
        account: "t".into(),
        amount: n * 100,
        category: category.into(),
        item: item.into(),
        date: date("2026-12-19"),
        kind: if n < 0 { "expense" } else { "income" }.into(),
        ..Default::default()
    })
}
fn dash(b: &Book) -> Value {
    b.validate().unwrap();
    b.dashboard(M, date("2026-12-19"), 12).unwrap()
}
fn check(b: &Book, v: Value) {
    let d = dash(b);
    for (k, v) in v.as_object().unwrap() {
        assert_eq!(d[k], *v, "{k}")
    }
}
fn event(b: &mut Book, n: i64, c: i64) {
    let mut p = b.plan(M).unwrap();
    p.items.push(Item {
        id: "trip".into(),
        name: "Тест".into(),
        category: "Топливо".into(),
        amount: n * 100,
        cover: c * 100,
        kind: "event".into(),
        ..Default::default()
    });
    b.plans.insert(M.into(), p);
}
#[test]
fn b01_g01() {
    let b = book();
    check(
        &b,
        json!({"income":8900000,"actual":0,"pending":3560000,"target":3000000,"variable":1960000,"available":2340000,"free":380000}),
    );
    let d = dash(&b);
    assert_eq!(d["three"][12], 72500000);
    assert_eq!(d["two"][12], 75500000);
}
#[test]
fn b02() {
    let mut b = book();
    b.loan_end = "2026-11".into();
    b.raised = true;
    check(
        &b,
        json!({"pending":560000,"target":6000000,"forecast":6380000,"free":380000}),
    )
}
#[test]
fn b03() {
    let mut b = book();
    add(&mut b, -30000, "", "loan");
    add(&mut b, -12000, "Продукты", "");
    add(&mut b, -1600, "Топливо", "");
    add(&mut b, -2750, "Быт", "");
    check(
        &b,
        json!({"actual":4635000,"pending":560000,"variable":600000,"days":13,"daily":54230,"free":105000}),
    )
}
#[test]
fn b04() {
    let mut b = book();
    for n in [35000, 48000] {
        add(&mut b, n, "", "salary");
        check(&b, json!({"income":8900000}))
    }
}
#[test]
fn b05() {
    let mut b = book();
    let mut p = b.plan(M).unwrap();
    p.limits.clear();
    p.items.retain(|i| i.id == "loan" || i.id == "salary");
    for i in &mut p.items {
        if i.id == "loan" {
            i.date = Some(date("2026-12-20"));
            i.amount = 300000
        } else {
            i.date = Some(date("2026-12-21"))
        }
    }
    b.plans.insert(M.into(), p);
    check(
        &b,
        json!({"shortage":{"date":"2026-12-20","amount":100000}}),
    )
}
#[test]
fn b06() {
    let mut b = book();
    b.schedules = Plan {
        target: 50000,
        ..Default::default()
    };
    let d = b.dashboard("2024-02", date("2024-02-29"), 12).unwrap();
    assert_eq!(d["days"], 1);
    assert_eq!(d["daily"], 0);
    assert_eq!(d["free"], -50000)
}
#[test]
fn e01() {
    for c in [0, 1200, 3000] {
        let mut b = book();
        event(&mut b, 3000, c);
        check(&b, json!({"free":(800+c)*100}))
    }
}
#[test]
fn e02() {
    let mut b = book();
    event(&mut b, 3000, 0);
    for n in [1800, 900] {
        add(&mut b, -n, "Топливо", "trip");
        check(&b, json!({"free":80000}))
    }
    b.plans.get_mut(M).unwrap().items.last_mut().unwrap().status = "closed".into();
    check(&b, json!({"free":110000}))
}
#[test]
fn e03_e04() {
    let mut b = book();
    event(&mut b, 5000, 0);
    check(&b, json!({"free":-120000,"target":3000000}));
    for s in ["draft", "cancelled"] {
        b.plans.get_mut(M).unwrap().items.last_mut().unwrap().status = s.into();
        check(&b, json!({"free":380000}))
    }
}
#[test]
fn m01_m04() {
    for (n, k) in [(3419, 0), (3420, 3), (3800, 3), (3801, 4)] {
        let mut b = book();
        event(&mut b, n, 0);
        check(&b, json!({"mood":k}));
        assert_eq!(b.dashboard(M, date("2026-12-19"), 22).unwrap()["mood"], 6)
    }
}
#[test]
fn g02() {
    let mut b = book();
    b.goals.push(Goal {
        id: "g".into(),
        name: "Цель".into(),
        amount: 2500000,
        allocated: 2500000,
        ..Default::default()
    });
    add(&mut b, -25000, "Техника", "");
    b.tx[0].goal = "g".into();
    b.tx[0].funded = 2500000;
    check(&b, json!({"free":380000,"gross":2500000,"actual":0}));
    assert_eq!(dash(&b)["goals"][0]["balance"], 0)
}
#[test]
fn i03_i04() {
    let mut b = book();
    add(&mut b, 83000, "", "salary");
    add(&mut b, -30000, "", "");
    b.tx[1].kind = "transfer".into();
    b.tx[1].peer = "save".into();
    check(&b, json!({"saved":3000000,"received":8300000,"actual":0}));
    b.tx[1].amount = -9011;
    add(&mut b, -310, "", "");
    b.tx[2].amount = -30989;
    check(&b, json!({"saved":9011,"actual":30989,"cash":8460000}))
}
#[test]
fn i07() {
    let mut b = book();
    add(&mut b, -1000, "Топливо", "");
    b.tx[0].date = date("2026-11-30");
    add(&mut b, 1000, "Топливо", "");
    b.tx[1].kind = "refund".into();
    b.tx[1].original = "0".into();
    check(&b, json!({"actual":-100000,"variable":1960000}));
    b.tx[1].amount += 1;
    assert!(b.validate().is_err())
}
#[test]
fn fuel() {
    let t = Trip {
        km100: 25000,
        liters100: 800,
        price: 6000,
        both: true,
        extra: 60000,
    };
    assert_eq!(t.cost().unwrap(), 300000)
}

#[test]
fn goal_reservation_becomes_funded_purchase() {
    let mut b = book();
    b.goals.push(Goal {
        id: "g".into(),
        name: "Подушка".into(),
        allocated: 300000,
        amount: 300000,
        ..Default::default()
    });
    event(&mut b, 3000, 0);
    let i = b.plans.get_mut(M).unwrap().items.last_mut().unwrap();
    i.goal = "g".into();
    i.funded = 300000;
    check(&b, json!({"free":380000}));
    add(&mut b, -1500, "Топливо", "trip");
    b.apply_funding().unwrap();
    check(&b, json!({"free":380000,"funded":150000,"gross":150000}));
    b.move_remaining(M, "trip", date("2027-01-03"), "later".into())
        .unwrap();
    check(&b, json!({"free":380000}));
    assert_eq!(b.plans["2027-01"].items.last().unwrap().funded, 150000);
}
