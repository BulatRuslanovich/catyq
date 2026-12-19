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
                            if t.from_reserve || t.before_limit(limits_since) {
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
        let period = |start: Date, snapshot: Option<&Value>, selected: bool| -> Result<Value> {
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
            for t in &rows {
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
            if selected {
                result["merchants"] = self.merchants(&rows);
            }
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
        Ok(
            json!({"selected":period(a,snapshots[0],true)?, "comparison":period(b,snapshots[1],false)?}),
        )
    }
}

impl Book {
    fn merchants(&self, rows: &[&Tx]) -> Value {
        let mut originals: HashMap<_, _> = rows
            .iter()
            .filter(|t| t.kind == "expense")
            .map(|t| (t.id.as_str(), t.name.as_str()))
            .collect();
        if rows
            .iter()
            .any(|t| t.kind == "refund" && !originals.contains_key(t.original.as_str()))
        {
            for t in self.tx.iter().filter(|t| t.kind == "expense") {
                originals.entry(&t.id).or_insert(&t.name);
            }
        }
        let mut groups = Map::<String, (String, i64, usize)>::new();
        for t in rows {
            let name = match t.kind.as_str() {
                "expense" => t.name.as_str(),
                "refund" => originals
                    .get(t.original.as_str())
                    .copied()
                    .unwrap_or(&t.name),
                _ => continue,
            };
            let name = name.split_whitespace().collect::<Vec<_>>().join(" ");
            if name.is_empty() {
                continue;
            }
            let entry = groups.entry(name.to_lowercase()).or_insert((name, 0, 0));
            entry.1 -= t.amount;
            entry.2 += usize::from(t.kind == "expense");
        }
        let mut top: Vec<_> = groups.into_values().filter(|(_, v, _)| *v > 0).collect();
        top.sort_by_key(|(_, amount, _)| std::cmp::Reverse(*amount));
        Value::Array(
            top.into_iter()
                .take(10)
                .map(|(name, amount, count)| json!({"name":name,"amount":amount,"count":count}))
                .collect(),
        )
    }

    // One point per actual month. Group both sides of transfers before evaluating checkpoints.
    pub fn capital_history(
        &self,
        month: &str,
        today: Date,
        frozen: &HashMap<String, Value>,
    ) -> Result<Vec<Value>> {
        let end = first(month)?.min(today.with_day(1).unwrap());
        let mut ledgers: HashMap<&str, Vec<&Tx>> = HashMap::new();
        for t in &self.tx {
            ledgers.entry(&t.account).or_default().push(t);
            if t.kind == "transfer" && t.peer != t.account {
                ledgers.entry(&t.peer).or_default().push(t);
            }
        }
        let mut history = Vec::new();
        for k in (0..12).rev() {
            let start = end - Months::new(k);
            let day = (start + Months::new(1) - Days::new(1)).min(today);
            let m = ym(start);
            if let Some(point) = frozen.get(&m) {
                if point["total"].is_number() && point["known"] != false {
                    let closed = point["date"]
                        .as_str()
                        .and_then(|s| s.parse::<Date>().ok())
                        .unwrap_or(day);
                    history.push(json!({
                        "month":m, "date":closed.clamp(start,day), "total":point["total"],
                        "capital":point["capital"].as_i64().unwrap_or_default(),
                        "partial":point["partial"]==true || !point["capital"].is_number()
                    }));
                }
                continue;
            }
            if day < self.start || self.plans.get(&m).is_some_and(|p| p.closed) {
                continue;
            }
            let (mut total, mut capital, mut known, mut partial) = (0, 0, false, self.partial);
            for a in self
                .accounts
                .iter()
                .filter(|a| a.date.is_some_and(|d| d <= day))
            {
                let rows = ledgers.get(a.id.as_str()).into_iter().flatten().copied();
                if let Some(v) = Self::balance_from(a, day, rows) {
                    known = true;
                    total += v;
                    if a.kind == "saving" {
                        capital += v;
                    }
                } else {
                    partial = true;
                }
            }
            if known {
                history.push(
                    json!({"month":m,"date":day,"total":total,"capital":capital,"partial":partial}),
                );
            }
        }
        Ok(history)
    }

    // Reminders follow the owner's clock even while looking at a different month.
    pub fn upcoming(&self, today: Date) -> Result<Vec<Value>> {
        let until = today + Days::new(30);
        let mut start = today.with_day(1).unwrap();
        let mut events = vec![];
        while start <= until && start.year() <= 2200 {
            let next = start + Months::new(1);
            let plan = self.plan(&ym(start))?;
            if !plan.closed && next > self.start {
                let rows: Vec<_> = self
                    .tx
                    .iter()
                    .filter(|t| t.date >= start && t.date < next)
                    .collect();
                let paid = self.totals(&rows, today, None).paid;
                let finals: HashSet<_> = rows
                    .iter()
                    .filter(|t| t.final_payment)
                    .map(|t| &t.item)
                    .collect();
                for i in plan.items {
                    let Some(date) = i.date else { continue };
                    if date < today.max(self.start)
                        || date > until
                        || i.kind == "income"
                        || i.inactive()
                        || finals.contains(&i.id)
                    {
                        continue;
                    }
                    let left = i.amount - paid.get(&i.id).copied().unwrap_or(0);
                    if left > 0 {
                        events.push(json!({"id":i.id,"date":date,"name":i.name,"left":left,"days":(date-today).num_days()}));
                    }
                }
            }
            start = next;
        }
        events.sort_by_key(|i| i["days"].as_i64());
        Ok(events)
    }
}
