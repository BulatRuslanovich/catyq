use super::*;

impl Book {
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
