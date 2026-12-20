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
fn last_check_is_as_of_the_report_date() {
    let mut b = december();
    b.reconcile("t", day("2026-12-20"), 50400, &Default::default())
        .unwrap();
    let first = dash(&b);
    assert_eq!(first["balances"][0]["checked"], "2026-12-19");
    assert!(first["balances"][0]["difference"].is_null());
    assert!(first["balances"][1].get("checked").is_none());
    let next = b.dashboard("2026-12", day("2026-12-20"), 12).unwrap();
    assert_eq!(next["balances"][0]["checked"], "2026-12-20");
    assert_eq!(next["balances"][0]["difference"], 200);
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
    assert_eq!(after["timeline"][0]["deposit"], 4000000);
    b.plans.get_mut("2026-12").unwrap().target = 0;
    let no_goal = dash(&b);
    assert_eq!(no_goal["saved"], -1000000);
    assert_eq!(no_goal["timeline"][0]["deposit"], 0);
    assert_eq!(no_goal["projection"][1], no_goal["projection"][0]);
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

fn control() -> Book {
    let mut b = december();
    b.accounts[2].opening = Some(9567900);
    b.accounts.push(
        from_value(json!({"id":"cash","name":"Наличные","kind":"cash","opening":0,"date":b.start}))
            .unwrap(),
    );
    b.reconcile("t", b.start, 32300, &Default::default())
        .unwrap();
    b.plans.get_mut("2026-12").unwrap().items.push(
        from_value(
            json!({"id":"loan","name":"Кредит","kind":"bill","amount":3000000,"status":"included"}),
        )
        .unwrap(),
    );
    b
}

fn purchase(b: &mut Book, n: i64) {
    b.tx.push(Tx {
        id: format!("t{}", b.tx.len()),
        date: b.start,
        account: "t".into(),
        amount: -n,
        kind: "expense".into(),
        ..Default::default()
    })
}

fn today(b: &Book) -> Value {
    dash(b)["day_budget"].take()
}

#[test]
fn transfer_suggestion_excludes_the_protected_part_of_savings() {
    let mut b = control();
    b.reserve_account = "save".into();
    let savings = b.accounts.iter_mut().find(|a| a.id == "save").unwrap();
    savings.opening = Some(b.reserve + 12345);
    let mut cash = savings.clone();
    cash.id = "wallet".into();
    cash.kind = "cash".into();
    cash.opening = Some(2_000_000);
    b.accounts.push(cash);
    assert_eq!(today(&b)["transfer"], 12345);
    b.reserve += 12345;
    assert_eq!(today(&b)["transfer"], 0);
    b.reserve_account = "t".into();
    assert!(b.validate().is_err());
}

#[test]
fn payday_and_every_kopeck() {
    let mut b = control();
    let d = dash(&b);
    for (key, n) in [
        ("total", 9600200),
        ("reserve", 8000000),
        ("salary_balance", 1800200),
        ("salary_days", 16),
        ("daily", 138476),
    ] {
        assert_eq!(d[key], n, "{key}")
    }
    assert_eq!(d["salary"], "2027-01-04");
    let q = today(&b);
    for (key, n) in [
        ("after_reserve", 1600200),
        ("available", 1000200),
        ("pending", 600000),
        ("expected", 800000),
        ("without_income", 62512),
        ("transfer", 80212),
        ("projected", 8000008),
    ] {
        assert_eq!(q[key], n, "{key}")
    }
    for (price, spent, left, over, usage) in [
        (0, 0, 112512, 0, 0),
        (15000, 15000, 97512, 0, 13),
        (50000, 65000, 47512, 0, 58),
        (60000, 125000, 0, 12488, 100),
    ] {
        if price > 0 {
            purchase(&mut b, price)
        }
        let q = today(&b);
        for (key, n) in [
            ("opening", 1800200),
            ("limit", 112512),
            ("spent", spent),
            ("remaining", left),
            ("over", over),
            ("usage", usage),
        ] {
            assert_eq!(q[key], n, "{key}")
        }
    }
    b.tx.pop();
    b.tx[1].amount = -30000;
    assert_eq!(today(&b)["remaining"], 67512);
    b.tx.push(from_value(json!({"id":"refund","date":b.start,"account":"t","kind":"refund","amount":15000,"original":"t0"})).unwrap());
    assert_eq!(today(&b)["remaining"], 82512);
    b.reserve += 160000;
    assert_eq!(today(&b)["limit"], 102512);
}

#[test]
fn daily_mood_distinguishes_redistribution_from_a_shortage() {
    let mut b = control();
    b.plans.get_mut("2026-12").unwrap().limits.clear();
    assert_eq!(dash(&b)["mood"], 0);
    purchase(&mut b, 150000);
    let d = dash(&b);
    assert_eq!(d["day_budget"]["over"], 37488);
    assert_eq!(d["day_budget"]["tomorrow"], 110013);
    assert_eq!(d["mood"], 3);

    // The full guide would run out before the scholarship, but the capped limit fits.
    b.tx.clear();
    b.reserve = 9550000;
    let d = dash(&b);
    assert!(d["day_budget"]["risk"].is_object());
    assert!(d["shortage"].is_null());
    assert_eq!(d["mood"], 3);

    // The scholarship still leaves a positive total, but it arrives too late.
    purchase(&mut b, 60000);
    let d = dash(&b);
    assert!(d["day_budget"]["balance"].as_i64().unwrap() > 0);
    assert_eq!(d["shortage"]["amount"], 9800);
    assert_eq!(d["mood"], 4);
}

#[test]
fn rollover_and_reconciliation() {
    for (price, next) in [(65000, 115680), (150000, 110013)] {
        let mut b = control();
        purchase(&mut b, price);
        let before = today(&b);
        b.reconcile("t", b.start, 32300 - price, &Default::default())
            .unwrap();
        assert_eq!(today(&b), before);
        assert_eq!(before["tomorrow"], next);
        let d = b.dashboard("2026-12", day("2026-12-20"), 12).unwrap();
        assert_eq!(d["day_budget"]["remaining"], next);
        assert_eq!(d["day_budget"]["spent"], 0);
        let late = b.dashboard("2026-12", day("2026-12-24"), 12).unwrap();
        assert_eq!(late["day_budget"]["expected"], 0);
        assert_eq!(late["day_budget"]["limit"], (1000200 - price) / 11);
    }
}

#[test]
fn bills_and_protected_parts() {
    for (price, final_payment, pending, spent, opening) in [
        (600000, false, 0, 0, 1800200),
        (570000, true, 0, 0, 1830200),
        (300000, false, 300000, 0, 1800200),
        (650000, true, 0, 50000, 1800200),
    ] {
        let mut b = control();
        purchase(&mut b, price);
        b.tx[0].item = "home".into();
        b.tx[0].final_payment = final_payment;
        let q = today(&b);
        assert_eq!(q["pending"], pending);
        assert_eq!(q["spent"], spent);
        assert_eq!(q["opening"], opening);
        b.tx.clear();
        assert_eq!(today(&b)["pending"], 600000);
    }
    let mut b = control();
    b.goals.push(Goal {
        id: "g".into(),
        name: "Test".into(),
        amount: 90000,
        allocated: 90000,
        ..Default::default()
    });
    purchase(&mut b, 90000);
    b.tx[0].goal = "g".into();
    b.tx[0].funded = 90000;
    assert_eq!(today(&b)["spent"], 0);
    b.tx[0].funded = 40000;
    assert_eq!(today(&b)["spent"], 50000);
}

#[test]
fn risk_and_payday_confirmation() {
    let mut b = control();
    b.reserve = 9550000;
    let q = today(&b);
    assert_eq!(q["limit"], 10040);
    assert_eq!(q["risk"]["date"], "2026-12-22");
    b.reserve = 9700000;
    assert_eq!(today(&b)["remaining"], 0);
    let mut b = control();
    let d = b.dashboard("2027-01", day("2027-01-04"), 12).unwrap();
    assert_eq!(d["salary"], "2027-01-18");
    assert_eq!(d["day_budget"]["expected"], 0);
    assert_eq!(d["day_budget"]["late"][0]["id"], "salary");
    b.tx.push(from_value(json!({"id":"early","account":"t","date":"2027-01-03","item":"salary","amount":4500000,"kind":"income"})).unwrap());
    let d = b.dashboard("2027-01", day("2027-01-03"), 12).unwrap();
    assert_eq!(d["salary"], "2027-01-18");
    assert_eq!(d["day_budget"]["late"], json!([]));
}

#[test]
fn shared_payday_fixture() {
    let mut b = control();
    for a in &mut b.accounts {
        a.checked = Some(b.start)
    }
    purchase(&mut b, 15000);
    purchase(&mut b, 50000);
    b.tx[0].name = "Кофе".into();
    b.tx[1].name = "Заправка".into();
    b.tx.push(from_value(json!({"id":"move","account":"save","peer":"t","date":b.start,"kind":"transfer","amount":-80212,"name":"Между счетами"})).unwrap());
    let mut d = dash(&b);
    d["version"] = json!(3);
    d["book"] = json!(b);
    d["server_date"] = json!(b.start);
    d["alerts"] = json!([]);
    d["imports"] = json!([]);
    d["category_names"] = json!(b.rule_categories());
    d["freshness"] = json!(b.freshness());
    let fixture: Value =
        serde_json::from_str(include_str!("../../../../fixtures/api/payday.json")).unwrap();
    assert_eq!(d, fixture);
}

#[test]
fn refunded_parts_and_import_boundaries() {
    let mut b = control();
    purchase(&mut b, 650000);
    b.tx[0].item = "home".into();
    b.tx.push(from_value(json!({"id":"refund","date":b.start,"account":"t","kind":"refund","amount":70000,"original":"t0"})).unwrap());
    let q = today(&b);
    assert_eq!(q["spent"], 0);
    assert_eq!(q["pending"], 20000);
    assert_eq!(q["balance"], 1800200);
    b.tx.clear();
    for price in [15000, 50000, 30000] {
        purchase(&mut b, price);
        b.tx.last_mut().unwrap().batch = "csv".into()
    }
    assert_eq!(today(&b)["spent"], 0);
    for t in &mut b.tx[..2] {
        t.after_check = Some(true)
    }
    assert_eq!(today(&b)["remaining"], 47512);
    let mut b = control();
    b.schedules.items.clear();
    let q = today(&b);
    assert_eq!(q["days"], 13);
    assert_eq!(q["limit"], 138476);
    b.accounts.clear();
    b.accounts.push(Account {
        id: "t".into(),
        name: "T".into(),
        date: Some(b.start),
        ..Default::default()
    });
    assert!(today(&b).is_null());
}

#[test]
fn moved_across_months_preserves_payday_identity() {
    let mut b = control();
    b.move_remaining("2027-01", "salary", day("2026-12-31"), "holiday".into())
        .unwrap();
    assert_eq!(dash(&b)["salary"], "2026-12-31");
    assert_eq!(today(&b)["days"], 12);
    assert_eq!(today(&b)["expected"], 800000);
}

#[test]
fn same_day_plan_changes_and_credit_do_not_create_spending() {
    let mut b = control();
    purchase(&mut b, 15000);
    let before = today(&b);
    b.tx.push(from_value(json!({"id":"deposit","date":b.start,"account":"t","item":"study","amount":800000,"kind":"income"})).unwrap());
    let q = today(&b);
    assert_eq!(q["expected"], 0);
    assert_eq!(q["remaining"], before["remaining"]);
    b.tx.push(from_value(json!({"id":"save","date":b.start,"account":"t","peer":"save","amount":-600000,"kind":"transfer"})).unwrap());
    assert_eq!(today(&b)["remaining"], before["remaining"]);
    b.plans.get_mut("2026-12").unwrap().limits.clear();
    assert_eq!(today(&b)["limit"], before["limit"]);
    b.tx.pop();
    b.tx.remove(0);
    assert_eq!(today(&b)["remaining"], 112512);
}

#[test]
fn future_month_starting_on_payday_has_a_nonempty_budget() {
    let mut b = december();
    b.schedules.items[0].date = Some(day("2026-12-01"));
    // December still ends its spending period before the January salary.
    assert_eq!(dash(&b)["salary"], "2027-01-01");
    let january = b.dashboard("2027-01", b.start, 12).unwrap();
    assert_eq!(january["salary"], "2027-01-18");
    assert_eq!(january["day_budget"]["days"], 17);
    assert_eq!(january["day_budget"]["expected"], 4500000);
    assert_eq!(january["day_budget"]["late"], json!([]));
    // On the actual payday the owner must still confirm the deposit.
    let actual = b.dashboard("2027-01", day("2027-01-01"), 12).unwrap();
    assert_eq!(actual["day_budget"]["expected"], 0);
    assert_eq!(actual["day_budget"]["late"][0]["id"], "salary");
}

#[test]
fn zero_and_one_day_budgets_are_defined() {
    let mut b = control();
    b.schedules.items.clear();
    let d = b.dashboard("2026-12", day("2026-12-31"), 12).unwrap();
    assert_eq!(d["day_budget"]["days"], 1);
    assert!(d["day_budget"]["tomorrow"].is_null());
    b.reserve = 9600200;
    assert_eq!(today(&b)["usage"], 0);
    purchase(&mut b, 500);
    let d = today(&b);
    assert_eq!(d["usage"], 100);
    assert_eq!(d["remaining"], 0);
    assert_eq!(d["over"], 500);
}

#[test]
fn comparison_aligns_days_and_applies_refunds_once() {
    let mut b = december();
    b.tx = from_value(json!([
        {"id":"a","kind":"expense","date":"2026-12-01","amount":-3000,"category":"Еда","parts":[{"amount":1000,"category":"Еда"},{"amount":2000,"category":"Быт"}]},
        {"id":"b","kind":"refund","date":"2026-12-03","amount":1200,"original":"a","category":"Еда"},
        {"kind":"transfer","date":"2026-12-04","amount":-8000,"peer":"save"},
        {"kind":"income","date":"2026-12-05","amount":18000},
        {"kind":"expense","date":"2026-12-20","amount":-2500},
        {"kind":"expense","date":"2026-11-20","amount":-3000}
    ])).unwrap();
    let result = b
        .comparison("2026-12", "2026-11", b.start, [None, None])
        .unwrap();
    let p = &result["selected"];
    assert_eq!(p["daily"].as_array().unwrap().len(), 19);
    assert_eq!(p["daily"][0], 3000);
    assert_eq!(p["daily"][2], -1200);
    assert_eq!(p["gross"], 1800);
    assert_eq!(p["result"], 16200);
    assert_eq!(p["saved"], 8000);
    assert_eq!(p["spent"]["Быт"], 1800);
    assert_eq!(result["comparison"]["activity"], false);
    let leap = b
        .comparison("2024-03", "2024-02", day("2024-03-31"), [None, None])
        .unwrap();
    assert_eq!(leap["selected"]["daily"].as_array().unwrap().len(), 29);
    let full = b
        .comparison("2024-03", "2024-02", b.start, [None, None])
        .unwrap();
    assert_eq!(full["selected"]["daily"].as_array().unwrap().len(), 31);
    assert_eq!(full["comparison"]["daily"].as_array().unwrap().len(), 29);
}

#[test]
fn comparison_uses_frozen_rows_even_when_old_totals_are_missing() {
    let b = december();
    let snapshot = json!({
        "rows": [{"kind":"expense","date":"2024-01-03","amount":-600,"category":"Быт"}],
        "saved": 2500
    });
    let result = b
        .comparison("2024-01", "2024-02", b.start, [Some(&snapshot), None])
        .unwrap();
    let p = &result["selected"];
    assert_eq!(p["daily"][2], 600);
    assert_eq!(p["spent"]["Быт"], 600);
    assert_eq!(p["average"], 600);
    assert_eq!(p["saved"], 2500);
    assert_eq!(p["partial"], true);
}

#[test]
fn reminders_include_partial_bills_across_months_and_skip_paid_items() {
    let mut b = december();
    b.tx=from_value(json!([{"id":"a","kind":"expense","date":"2026-12-29","amount":-400000,"item":"home","account":"t"}])).unwrap();
    let due = b.upcoming(day("2026-12-30")).unwrap();
    assert_eq!(due[0]["days"], 0);
    assert_eq!(due[0]["left"], 200000);
    assert_eq!(due[1]["date"], "2027-01-13");
    assert_eq!(due.len(), 2);
    b.tx[0].final_payment = true;
    assert_eq!(b.upcoming(day("2026-12-30")).unwrap().len(), 1);
    b.tx[0].final_payment = false;
    b.tx[0].amount = -600000;
    assert_eq!(b.upcoming(day("2026-12-30")).unwrap().len(), 1);
}

#[test]
fn capital_and_merchants_use_actual_balances_and_net_purchases() {
    let mut b = december();
    b.tx=from_value(json!([
        {"id":"a","kind":"expense","date":"2026-12-20","amount":-3500,"name":"Shop   One","account":"t"},
        {"id":"b","kind":"expense","date":"2026-12-21","amount":-2200,"name":" shop one ","account":"t"},
        {"id":"c","kind":"refund","date":"2026-12-22","amount":500,"name":"Return","original":"a","account":"t"},
        {"id":"d","kind":"transfer","date":"2026-12-23","amount":-10000,"account":"t","peer":"save"}
    ])).unwrap();
    let report = b
        .comparison("2026-12", "2026-11", day("2026-12-23"), [None, None])
        .unwrap();
    assert_eq!(
        report["selected"]["merchants"],
        json!([{"name":"Shop One","count":2,"amount":5200}])
    );
    let history = b
        .capital_history("2026-12", day("2026-12-23"), &Default::default())
        .unwrap();
    assert_eq!(history.len(), 1);
    assert_eq!(history[0]["total"], 10095000);
    assert_eq!(history[0]["capital"], 10060000);
}

#[test]
fn loan_goal_is_already_in_the_reserve() {
    let mut b: Book = from_value(json!({
        "start": "2026-12-01",
        "accounts": [
            {"id":"card","kind":"card","name":"Карта","opening":200000,"date":"2026-12-01"},
            {"id":"save","kind":"saving","name":"Накопительный","opening":8000000,"date":"2026-12-01"}
        ],
        "reserve": 5000000,
        "plans": {"2026-12":{"items":[
            {"id":"salary","kind":"income","name":"Зарплата","date":"2026-12-15","amount":6500000},
            {"id":"home","kind":"bill","name":"Квартплата","date":"2026-12-10","amount":1200000}
        ]}}
    })).unwrap();
    let before = today(&b);
    b.goals.push(Goal {
        id: "loan".into(),
        name: "На кредит".into(),
        allocated: 5_000_000,
        ..Default::default()
    });
    let d = dash(&b);
    assert_eq!(d["goals"][0]["balance"], 5_000_000);
    assert_eq!(d["day_budget"], before);
    assert_eq!(before["days"], 14);
    assert_eq!(before["balance"], 2_000_000);
    assert_eq!(before["remaining"], 142_857);
}
