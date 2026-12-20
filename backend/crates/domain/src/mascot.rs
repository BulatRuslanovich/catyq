use super::*;

impl Book {
    /// Use the same remaining goal balances as the dashboard's loan reserve.
    pub fn loan_hint(&self, dashboard: &Value) -> Option<Value> {
        if self.partial || dashboard["stale"] == true {
            return None;
        }
        let mut saved = 0i64;
        let mut target = 0i64;
        let mut found = false;
        for goal in dashboard["goals"].as_array()? {
            if goal["name"].as_str()?.trim().to_lowercase() == "на кредит" {
                found = true;
                saved += goal["balance"].as_i64()?;
                target += goal["amount"].as_i64()?;
            }
        }
        if !found {
            return None;
        }

        // A reserve allocation can exist before a target has been set.
        // Round down so even the last kopeck matters for completion.
        let percent = (target > 0).then(|| saved.min(target) * 100 / target);
        Some(json!({"saved":saved,"target":target,"percent":percent}))
    }

    /// A positive top-up means today's remaining allowance exceeds the cards.
    /// The mascot shows the full transferable amount, not just today's gap.
    pub fn card_hint(&self, dashboard: &Value) -> Option<Value> {
        let budget = &dashboard["day_budget"];
        if self.partial
            || dashboard["stale"] == true
            || dashboard["unknown_accounts"] != 0
            || budget["transfer"].as_i64()? <= 0
        {
            return None;
        }
        let card = dashboard["card"].as_i64()?;
        let available = self.transferable_savings(
            dashboard["capital"].as_i64()?,
            budget["available"].as_i64()?,
        );
        (available > 0).then(|| json!({"card":card,"available":available}))
    }

    /// Project only discretionary spending. The day budget already includes
    /// planned payments and receipts up to, but excluding, the next payday.
    pub fn payday_hint(&self, today: Date, dashboard: &Value) -> Option<Value> {
        const DAYS: i64 = 7;
        let start = today - Days::new(DAYS as u64);
        if self.partial
            || self.start > start
            || dashboard["unknown_accounts"] != 0
            || dashboard["salary"].is_null()
            || dashboard["stale"] == true
        {
            return None;
        }
        let budget = &dashboard["day_budget"];
        let days = budget["days"].as_i64()?;
        let balance = budget["balance"].as_i64()?;
        let spent = budget["spent"].as_i64()?;
        let refunds = self.refunds_through(today);
        let mut total = 0;
        for t in self.tx.iter().filter(|t| {
            t.date >= start
                && t.date < today
                && t.kind == "expense"
                && !t.from_reserve
                && self.in_day(t)
        }) {
            let returned = refunds.get(t.id.as_str()).copied().unwrap_or_default();
            for part in t.net_parts(returned) {
                if part.item.is_empty() {
                    total += part.amount - part.funded;
                }
            }
        }
        let average = (total + DAYS / 2) / DAYS;
        if average == 0 {
            return None;
        }

        // Today's purchases have already reduced the current balance.
        let remaining = balance - (average - spent).max(0) - average * (days - 1);
        // Long horizons can exceed JavaScript's safe integer range.
        (remaining.unsigned_abs() < (1 << 53))
            .then(|| json!({"days":DAYS, "average":average, "remaining":remaining}))
    }

    /// Compare the same calendar days across up to three prior tracked months.
    pub fn category_hint(&self, today: Date, frozen: &HashMap<String, Value>) -> Option<Value> {
        let start = today.with_day(1)?;
        if self.partial || self.start > start {
            return None;
        }
        let mut periods = vec![];
        let mut days = today.day();
        for offset in 1..=3 {
            let month = start - Months::new(offset);
            if month < self.start {
                break;
            }
            let key = ym(month);
            let archived: Option<Vec<Tx>> = if self.plans.get(&key).is_some_and(|p| p.closed) {
                let snapshot = frozen.get(&key)?;
                if snapshot["partial_month"] == true {
                    continue;
                }
                Some(Vec::deserialize(&snapshot["rows"]).ok()?)
            } else {
                None
            };
            let end = month + Months::new(1) - Days::new(1);
            days = days.min(end.day());
            periods.push((month, archived));
        }
        let spending = |month: Date, tx: &[Tx]| {
            let end = month + Days::new(u64::from(days - 1));
            let rows: Vec<_> = tx
                .iter()
                .filter(|t| t.date >= month && t.date <= end)
                .collect();
            self.totals(&rows, end, None)
        };
        let mut sum = Map::<String, i64>::new();
        let mut months = 0;
        for (month, archived) in periods {
            let totals = spending(month, archived.as_deref().unwrap_or(&self.tx));
            if totals.count == 0 {
                continue;
            }
            months += 1;
            for (name, amount) in totals.spent {
                *sum.entry(name).or_default() += amount;
            }
        }
        if months == 0 {
            return None;
        }

        // Rank by the difference in money so small purchases with large
        // percentage changes don't crowd out the most useful comparison.
        let (category, amount, average, percent) = spending(start, &self.tx)
            .spent
            .into_iter()
            .filter_map(|(name, amount)| {
                let average = (sum.get(&name)? + months / 2) / months;
                if amount <= 0 || average <= 0 || name.trim().is_empty() || name == "Без категории"
                {
                    return None;
                }
                let delta = i128::from(amount - average);
                let base = i128::from(average);
                let percent = delta.signum() * ((delta.abs() * 100 + base / 2) / base);
                (percent != 0).then_some((name, amount, average, i64::try_from(percent).ok()?))
            })
            .max_by_key(|(_, amount, average, _)| amount.abs_diff(*average))?;
        Some(
            json!({ "category": category, "days": days, "months": months,
            "amount": amount, "average": average, "percent": percent }),
        )
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn expense(date: &str, amount: i64) -> Tx {
        Tx {
            id: date.into(),
            date: date.parse().unwrap(),
            kind: "expense".into(),
            amount: -amount,
            category: "Продукты".into(),
            ..Default::default()
        }
    }

    fn card_budget() -> Book {
        serde_json::from_value(json!({
            "start":"2026-12-01", "reserve":5000000, "reserve_account":"save",
            "accounts":[
                {"id":"card","kind":"card","date":"2026-12-01","opening":35000},
                {"id":"save","kind":"saving","date":"2026-12-01","opening":6200000}
            ]
        }))
        .unwrap()
    }

    fn current(b: &Book) -> Value {
        b.dashboard("2026-12", "2026-12-19".parse().unwrap(), 12)
            .unwrap()
    }

    #[test]
    fn loan_progress_uses_remaining_funds_after_a_payment() {
        let mut b = card_budget();
        b.accounts[1].opening = Some(15000000);
        b.reserve = 8500000;
        b.debt = Some(90000000);
        b.goals = serde_json::from_value(json!([
            {"id":"loan","name":" На КРЕДИТ ","allocated":9500000,"amount":10000000},
            {"id":"other","name":"Подушка","allocated":1000000,"amount":3000000}
        ]))
        .unwrap();
        b.tx.push(Tx {
            account: "save".into(),
            goal: "loan".into(),
            funded: 2000000,
            from_reserve: true,
            ..expense("2026-12-17", 2000000)
        });
        let expected: Value =
            serde_json::from_str(include_str!("../../../../fixtures/api/loan-hint.json")).unwrap();
        assert_eq!(b.loan_hint(&current(&b)).unwrap(), expected);
        b.tx.clear();
        b.reserve += 2000000;
        assert_eq!(b.loan_hint(&current(&b)).unwrap()["percent"], 95);
    }

    #[test]
    fn loan_progress_distinguishes_missing_targets_and_completed_goals() {
        let mut b = card_budget();
        assert!(b.loan_hint(&current(&b)).is_none());
        b.goals.push(Goal {
            id: "loan".into(),
            name: "На кредит".into(),
            allocated: 7500,
            ..Default::default()
        });
        assert_eq!(
            b.loan_hint(&current(&b)).unwrap(),
            json!({"saved":7500,"target":0,"percent":null})
        );
        b.goals[0].amount = 10000;
        for (saved, percent) in [(0, 0), (9999, 99), (10000, 100), (12000, 100)] {
            b.goals[0].allocated = saved;
            let hint = b.loan_hint(&current(&b)).unwrap();
            assert_eq!(hint["percent"], percent);
            assert_eq!(hint["saved"], saved);
        }
        b.goals.push(Goal {
            id: "second".into(),
            name: "на кредит".into(),
            allocated: 3000,
            amount: 10000,
            ..Default::default()
        });
        assert_eq!(b.loan_hint(&current(&b)).unwrap()["percent"], 75);
        b.partial = true;
        assert!(b.loan_hint(&current(&b)).is_none());
    }

    #[test]
    fn card_hint_distinguishes_savings_capacity_from_daily_top_up() {
        let mut b = card_budget();
        let d = current(&b);
        let expected: Value =
            serde_json::from_str(include_str!("../../../../fixtures/api/card-hint.json")).unwrap();
        assert_eq!(b.card_hint(&d).unwrap(), expected);
        assert_eq!(d["day_budget"]["transfer"], 60000);
        b.reserve_account.clear();
        assert_eq!(b.card_hint(&current(&b)).unwrap(), expected);
        b.accounts.push(
            serde_json::from_value(json!({
                "id":"wallet","kind":"cash","date":"2026-12-01","opening":5000000
            }))
            .unwrap(),
        );
        assert_eq!(b.card_hint(&current(&b)).unwrap(), expected);
        b.accounts[1].opening = Some(b.reserve);
        let d = current(&b);
        assert!(b.card_hint(&d).is_none());
        assert_eq!(d["day_budget"]["transfer"], 0);
    }

    #[test]
    fn card_hint_caps_savings_at_current_funds_after_bills() {
        let mut b = card_budget();
        b.schedules = serde_json::from_value(json!({"items":[
            {"id":"rent","kind":"bill","amount":500000,"date":"2026-12-23"},
            {"id":"bonus","kind":"income","amount":400000,"date":"2026-12-25"}
        ]}))
        .unwrap();
        let d = current(&b);
        assert_eq!(d["day_budget"]["balance"], 1135000);
        assert_eq!(b.card_hint(&d).unwrap()["available"], 735000);
        b.accounts[0].opening = Some(0);
        assert_eq!(b.card_hint(&current(&b)).unwrap()["card"], 0);
    }

    #[test]
    fn card_hint_requires_a_shortfall_and_known_current_balances() {
        let mut b = card_budget();
        b.accounts[1].opening = Some(5420000);
        let d = current(&b);
        assert_eq!(d["day_budget"]["remaining"], 35000);
        assert!(b.card_hint(&d).is_none());
        b.accounts[0].opening = Some(34999);
        b.accounts[1].opening = Some(5420001);
        assert!(b.card_hint(&current(&b)).is_some());
        b.partial = true;
        assert!(b.card_hint(&current(&b)).is_none());
        b.partial = false;
        b.accounts[0].checked = Some(b.start);
        assert!(b.card_hint(&current(&b)).is_none());
        b.accounts[0].checked = None;
        b.accounts.push(
            serde_json::from_value(json!({
                "id":"second","kind":"card","date":"2026-12-01"
            }))
            .unwrap(),
        );
        assert!(b.card_hint(&current(&b)).is_none());
        b.accounts[2].opening = Some(10000);
        assert!(b.card_hint(&current(&b)).is_none());
        b.accounts.retain(|a| a.kind == "saving");
        assert!(b.card_hint(&current(&b)).is_none());
    }

    #[test]
    fn payday_uses_a_full_week_of_net_discretionary_spending() {
        let today = "2027-01-03".parse().unwrap();
        let mut b: Book = serde_json::from_value(json!({
            "start":"2026-12-01", "reserve":200000,
            "accounts":[{"id":"a", "kind":"card", "date":"2026-12-01", "opening":1680000},
                        {"id":"b","kind":"saving","date":"2026-12-01","opening":0}],
            "plans":{"2027-01":{"items":[
                {"id":"salary","kind":"income","amount":4500000,"date":"2027-01-06"},
                {"id":"rent","kind":"bill","amount":100000,"date":"2027-01-04"},
                {"id":"bonus","kind":"income","amount":42000,"date":"2027-01-05"}
            ]}}
        }))
        .unwrap();
        b.tx = vec![
            expense("2026-12-26", 10000),
            expense("2026-12-27", 600000),
            Tx {
                kind: "refund".into(),
                original: "2026-12-27".into(),
                ..expense("2026-12-30", -50000)
            },
            Tx {
                parts: vec![
                    Part {
                        amount: 200000,
                        funded: 50000,
                        ..Default::default()
                    },
                    Part {
                        amount: 100000,
                        item: "rent".into(),
                        ..Default::default()
                    },
                ],
                ..expense("2026-12-29", 300000)
            },
            Tx {
                from_reserve: true,
                ..expense("2027-01-01", 40000)
            },
            Tx {
                kind: "transfer".into(),
                peer: "b".into(),
                ..expense("2027-01-02", 20000)
            },
            Tx {
                kind: "income".into(),
                ..expense("2026-12-28", -120000)
            },
            expense("2027-01-03", 40000),
        ];
        for t in &mut b.tx {
            t.account = "a".into();
        }
        let d = b.dashboard("2027-01", today, 10).unwrap();
        assert_eq!(d["day_budget"]["days"], 3);
        assert_eq!(d["day_budget"]["spent"], 40000);
        assert_eq!(d["day_budget"]["balance"], 602000);
        let expected: Value =
            serde_json::from_str(include_str!("../../../../fixtures/api/payday-hint.json"))
                .unwrap();
        assert_eq!(b.payday_hint(today, &d).unwrap(), expected);
    }

    #[test]
    fn payday_covers_shortfalls_and_skips_missing_data() {
        let today = "2026-12-19".parse().unwrap();
        let mut b: Book = serde_json::from_value(json!({
            "start":"2026-12-12","accounts":[{"id":"a","date":"2026-12-01"}]
        }))
        .unwrap();
        let mut d = json!({"unknown_accounts":0, "salary":"2026-12-20",
            "day_budget":{"days":1,"spent":2000,"balance":0}});
        assert!(b.payday_hint(today, &d).is_none());
        b.tx.push(Tx {
            account: "a".into(),
            ..expense("2026-12-12", 7000)
        });
        let remaining = |d: &Value| {
            b.payday_hint(today, d).unwrap()["remaining"]
                .as_i64()
                .unwrap()
        };
        assert_eq!(remaining(&d), 0);
        d["day_budget"]["spent"] = json!(200);
        assert_eq!(remaining(&d), -800);
        for (field, value) in [
            ("unknown_accounts", json!(1)),
            ("stale", json!(true)),
            ("salary", Value::Null),
            ("day_budget", Value::Null),
        ] {
            let mut missing = d.clone();
            missing[field] = value;
            assert!(b.payday_hint(today, &missing).is_none());
        }
        b.partial = true;
        assert!(b.payday_hint(today, &d).is_none());
        b.partial = false;
        b.start = b.start.succ_opt().unwrap();
        assert!(b.payday_hint(today, &d).is_none());
    }

    #[test]
    fn compares_matching_days_with_refunds_and_split_purchases() {
        let mut b = Book {
            start: first("2026-08").unwrap(),
            ..Default::default()
        };
        b.tx = vec![
            expense("2026-08-01", 100),
            expense("2026-09-01", 900000),
            expense("2026-10-19", 1000000),
            expense("2026-11-02", 1100000),
            expense("2026-11-20", 500000),
            expense("2026-12-20", 999999),
            Tx {
                parts: vec![
                    Part {
                        category: "Продукты".into(),
                        amount: 1200000,
                        ..Default::default()
                    },
                    Part {
                        category: "Такси".into(),
                        amount: 10000,
                        ..Default::default()
                    },
                ],
                ..expense("2026-12-14", 1210000)
            },
            Tx {
                original: "2026-12-14".into(),
                kind: "refund".into(),
                ..expense("2026-12-15", -20000)
            },
            Tx {
                kind: "transfer".into(),
                ..expense("2026-12-16", 2000000)
            },
            Tx {
                kind: "income".into(),
                ..expense("2026-12-17", -500000)
            },
        ];
        let hint = b
            .category_hint("2026-12-19".parse().unwrap(), &HashMap::new())
            .unwrap();
        let expected: Value =
            serde_json::from_str(include_str!("../../../../fixtures/api/category-hint.json"))
                .unwrap();
        assert_eq!(hint, expected);
    }

    #[test]
    fn short_month_uses_frozen_purchases_and_excludes_late_days() {
        let mut b = Book {
            start: first("2026-02").unwrap(),
            ..Default::default()
        };
        b.plans.entry("2026-02".into()).or_default().closed = true;
        b.tx = vec![
            expense("2026-02-01", 100),
            expense("2026-03-28", 150),
            expense("2026-03-30", 300),
        ];
        let frozen = HashMap::from([(
            "2026-02".into(),
            json!({"rows":[expense("2026-02-28",200)]}),
        )]);
        let today = "2026-03-31".parse().unwrap();
        let hint = b.category_hint(today, &frozen).unwrap();
        assert_eq!(hint["days"], 28);
        assert_eq!(hint["months"], 1);
        assert_eq!(hint["percent"], -25);
        assert_eq!(hint["amount"], 150);
        assert!(b.category_hint(today, &HashMap::new()).is_none());
    }

    #[test]
    fn skips_incomplete_or_uninformative_comparisons() {
        let today = "2027-01-03".parse().unwrap();
        let mut b = Book {
            start: first("2026-12").unwrap(),
            ..Default::default()
        };
        let hint = |b: &Book| b.category_hint(today, &HashMap::new());
        b.tx = vec![expense("2027-01-03", 1000)];
        assert!(hint(&b).is_none());
        b.tx.push(expense("2026-12-01", 1001));
        assert!(hint(&b).is_none());
        b.tx[1].amount = -500;
        assert_eq!(hint(&b).unwrap()["percent"], 100);
        b.partial = true;
        assert!(hint(&b).is_none());
        b.partial = false;
        b.start = b.start.succ_opt().unwrap();
        assert!(hint(&b).is_none());
    }
}
