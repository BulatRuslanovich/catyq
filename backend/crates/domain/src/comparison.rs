use super::*;

// Dashboard totals and comparisons use the same receipt and refund allocation.
pub(super) struct Totals {
    pub paid: HashMap<String, i64>,
    pub counted: Map<String, i64>,
    pub spent: Map<String, i64>,
    pub received: i64,
    pub gross: i64,
    pub funded: i64,
    pub saved: i64,
    pub expenses: i64,
    pub count: i64,
}

impl Book {
    pub(super) fn totals(&self, rows: &[&Tx], day: Date, limits_since: Option<Date>) -> Totals {
        let mut refunds = HashMap::new();
        for t in rows.iter().filter(|t| t.kind == "refund") {
            *refunds.entry(t.original.as_str()).or_insert(0i64) += t.amount;
        }
        let mut paid = HashMap::new();
        let mut spent = Map::new();
        let mut counted = Map::new();
        let (mut received, mut gross, mut funded, mut saved, mut expenses, mut count) =
            (0, 0, 0, 0, 0, 0);
        let saving = |id: &str| {
            self.accounts
                .iter()
                .any(|a| a.id == id && a.kind == "saving")
        };
        let originals: HashSet<_> = rows
            .iter()
            .filter(|t| t.kind == "expense")
            .map(|t| &t.id)
            .collect();
        for t in rows {
            match t.kind.as_str() {
                "transfer" => {
                    saved += t.amount * (saving(&t.account) as i64 - saving(&t.peer) as i64)
                }
                "income" => {
                    if t.date <= day {
                        received += t.amount;
                    }
                    *paid.entry(t.item.clone()).or_insert(0) += t.amount
                }
                "expense" => {
                    gross -= t.amount;
                    expenses -= t.amount;
                    count += 1;
                    for a in t.net_parts(refunds.get(t.id.as_str()).copied().unwrap_or_default()) {
                        funded += a.funded;
                        *spent.entry(a.category.clone()).or_insert(0) += a.amount;
                        if a.item.is_empty() {
                            if t.before_limit(limits_since) {
                                continue;
                            }
                            *counted.entry(a.category).or_insert(0) += a.amount - a.funded
                        } else {
                            *paid.entry(a.item).or_insert(0) += a.amount
                        }
                    }
                }
                "refund" => {
                    gross -= t.amount;
                    if !originals.contains(&t.original) {
                        *spent.entry(t.category.clone()).or_insert(0) -= t.amount;
                    }
                }
                _ => {}
            }
        }
        Totals {
            paid,
            counted,
            spent,
            received,
            gross,
            funded,
            saved,
            expenses,
            count,
        }
    }

    pub fn comparison(
        &self,
        month: &str,
        compare: &str,
        today: Date,
        snapshots: [Option<&Value>; 2],
    ) -> Result<Value> {
        let a = first(month)?;
        let b = first(compare)?;
        let length = |date: Date| (date + Months::new(1) - date).num_days() as usize;
        let current = today.with_day(1).unwrap();
        let cutoff = if a == current || b == current {
            (today.day() as usize).min(length(a)).min(length(b))
        } else {
            31
        };
        let period = |start: Date, snapshot: Option<&Value>| -> Result<Value> {
            let days = length(start).min(cutoff);
            let end = start + Days::new(days as u64 - 1);
            let frozen: Vec<Tx>;
            let source = if let Some(d) = snapshot {
                frozen = serde_json::from_value(d["rows"].clone())
                    .map_err(|_| "Не удалось прочитать закрытый месяц")?;
                &frozen
            } else {
                &self.tx
            };
            let rows: Vec<_> = source
                .iter()
                .filter(|t| t.date >= start && t.date <= end)
                .collect();
            let totals = self.totals(&rows, today.min(end), None);
            let mut daily = vec![0i64; days];
            let mut activity = false;
            for t in rows {
                if matches!(t.kind.as_str(), "expense" | "refund") {
                    daily[t.date.day0() as usize] -= t.amount;
                    activity = true;
                }
            }
            let mut result = json!({
                "month": ym(start), "daily": daily, "activity": activity,
                "partial": self.partial || self.start > start,
                "gross": totals.gross, "received": totals.received,
                "result": totals.received - totals.gross, "saved": totals.saved,
                "average": totals.expenses / totals.count.max(1), "spent": totals.spent,
            });
            if let Some(d) = snapshot {
                if let Some(partial) = d["partial_month"].as_bool() {
                    result["partial"] = json!(partial);
                }
                if days == length(start) {
                    for key in ["received", "result", "saved", "average", "spent"] {
                        if !d[key].is_null() {
                            result[key] = d[key].clone();
                        }
                    }
                }
            }
            Ok(result)
        };
        Ok(json!({"selected":period(a,snapshots[0])?, "comparison":period(b,snapshots[1])?}))
    }
}
