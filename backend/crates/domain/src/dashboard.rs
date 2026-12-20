use super::*;

struct Obligations {
    expected: i64,
    pending: i64,
    items: Vec<Value>,
    incomplete: bool,
    salary: Option<Date>,
    schedule: Vec<Entry>,
    late: Vec<Entry>,
}

fn obligations(
    rows: &[&Tx],
    plan: &Plan,
    paid: &HashMap<String, i64>,
    counted: &mut Map<String, i64>,
    day: Date,
    today: Date,
) -> Obligations {
    let mut expected = 0;
    let mut pending = 0;
    let mut items = vec![];
    let mut incomplete = false;
    let finals: HashSet<_> = rows
        .iter()
        .filter(|t| t.final_payment)
        .map(|t| &t.item)
        .collect();
    let mut salary = None;
    let mut schedule = vec![];
    let mut late = vec![];
    // A dated entry after the cut-off has not reached the current balance yet.
    // Its linked plan line is already reduced by the entry, so schedule the entry itself once.
    for t in rows.iter().filter(|t| t.date > day && t.kind != "transfer") {
        if t.amount > 0 {
            expected += t.amount;
            if t.kind == "income" && is_salary(&t.item) {
                salary = Some(salary.map_or(t.date, |d: Date| d.min(t.date)));
            }
        } else {
            pending -= t.amount;
        }
        schedule.push(Entry::recorded(t));
    }
    for i in &plan.items {
        let fact = *paid.get(&i.id).unwrap_or(&0);
        let overdue = i
            .date
            .is_some_and(|d| d < today || (i.salary() && d == day && day == today));
        let income = i.kind == "income";
        let done = i.inactive() || finals.contains(&i.id);
        let left = if done || (income && (overdue || i.date.is_none())) {
            0
        } else {
            (i.amount - fact).max(0)
        };
        if !done && i.date.is_none() && i.amount > fact {
            incomplete = true;
        }
        if income {
            if !done
                && overdue
                && fact < i.amount
                && let Some(date) = i.date
            {
                late.push(Entry::planned(i, date, i.amount - fact));
            }
            expected += left;
            // In a future month a first-day salary is a forecast receipt.
            // Only a later payday can end the period that starts on that day.
            if left > 0 && i.salary() && i.date.is_some_and(|date| date > day) {
                salary = salary.into_iter().chain(i.date).min();
            }
        } else {
            pending += left;
            *counted.entry(i.category.clone()).or_insert(0) += i.cover.min(fact + left)
        }
        if left > 0 {
            schedule.push(Entry::planned(i, i.date.unwrap_or(day), left));
        }
        let mut v = json!(i);
        v["left"] = json!(left);
        v["fact"] = json!(fact);
        v["overdue"] = json!(!done && overdue && fact < i.amount);
        if finals.contains(&i.id) {
            v["estimate"] = json!(i.amount);
            v["amount"] = json!(fact);
        }
        items.push(v)
    }
    items.sort_by(|a, b| {
        a["date"]
            .as_str()
            .unwrap_or("9999")
            .cmp(b["date"].as_str().unwrap_or("9999"))
    });

    Obligations {
        expected,
        pending,
        items,
        incomplete,
        salary,
        schedule,
        late,
    }
}

fn categories(
    plan: &Plan,
    counted: &Map<String, i64>,
    spent: &Map<String, i64>,
    items: &mut [Value],
) -> (i64, Vec<Value>) {
    let mut variable = 0;
    let mut cats = vec![];
    for (name, limit) in &plan.limits {
        let used = (*counted.get(name).unwrap_or(&0)).max(0);
        let left = (limit - used).max(0);
        variable += left;
        cats.push(json!({"name":name,"limit":limit,"used":used,"left":left,"spent":spent.get(name).unwrap_or(&0),"over":(used-limit).max(0)}))
    }
    cats.sort_by_key(|c| -c["limit"].as_i64().unwrap());
    for item in items {
        let Some(category) = item["category"].as_str() else {
            continue;
        };
        let left = cats
            .iter()
            .find(|c| c["name"] == category)
            .and_then(|c| c["left"].as_i64())
            .unwrap_or_default();
        let assigned = item["cover"].as_i64().unwrap_or_default();
        item["suggested"] = json!(
            item["amount"]
                .as_i64()
                .unwrap_or_default()
                .min(left + assigned)
        );
    }

    (variable, cats)
}

struct Balances {
    balances: Vec<Value>,
    cards: HashMap<String, i64>,
    total: i64,
    cash: Option<i64>,
    card: Option<i64>,
    known: usize,
    incomplete: bool,
}

impl Book {
    fn capital(&self, d: Date) -> i64 {
        self.accounts
            .iter()
            .filter(|a| a.kind == "saving")
            .filter_map(|a| self.balance(a, d))
            .sum()
    }

    fn account_balances(&self, day: Date) -> Balances {
        let mut incomplete = false;
        let mut balances = vec![];
        let mut cards = HashMap::new();
        let mut total = 0;
        let mut cash = Some(0);
        let mut card = None;
        let mut known = 0;
        for a in &self.accounts {
            let balance = self.balance(a, day);
            if let Some(n) = balance {
                total += n;
                known += 1;
                cards.insert(a.id.clone(), n);
            }
            if a.kind != "saving" {
                cash = cash.zip(balance).map(|(x, y)| x + y);
                if a.kind != "cash"
                    && let Some(n) = balance
                {
                    card = Some(card.unwrap_or(0) + n)
                }
            }
            incomplete |= balance.is_none()
                || a.checked
                    .is_none_or(|d| d < day - Days::new(self.freshness()));
            let (checked, difference) =
                if let Some((date, check)) = a.checks.range(..=day).next_back() {
                    (Some(*date), check.difference)
                } else {
                    let date = a.checked.filter(|d| *d <= day && a.bank_balance.is_some());
                    let difference = date
                        .and_then(|d| self.balance(a, d))
                        .zip(a.bank_balance)
                        .map(|(x, y)| y - x);
                    (date, difference)
                };
            let mut row = json!({"id":a.id,"balance":balance,"difference":difference});
            if let Some(date) = checked {
                row["checked"] = json!(date);
            }
            balances.push(row)
        }

        Balances {
            balances,
            cards,
            total,
            cash,
            card,
            known,
            incomplete,
        }
    }

    fn forecast_capital(
        &self,
        start: Date,
        capital: i64,
        saved: i64,
    ) -> Result<(Vec<i64>, Vec<Value>)> {
        let mut projection_values = vec![capital];
        let mut projected = capital;
        let mut timeline = vec![];
        for k in 0..12 {
            let pm = ym(start + Months::new(k));
            let p = self.plan(&pm)?;
            let n = p.target;
            let purchases = p
                .items
                .iter()
                .filter(|i| i.funded > 0 && !i.inactive() && !self.is_final(&pm, i))
                .map(|i| {
                    let (paid, covered) = self.payment(&pm, i);
                    (i.amount - paid).max(0).min((i.funded - covered).max(0))
                })
                .sum::<i64>();
            let deposit = if k == 0 && n > 0 {
                (n - saved).max(0)
            } else {
                n
            };
            timeline.push(json!({
             "month":pm, "deposit":deposit,
             "purchases":purchases, "final_loan":pm==self.loan_end
            }));
            projected = projected + deposit - purchases;
            projection_values.push(projected);
        }

        Ok((projection_values, timeline))
    }

    pub fn dashboard(&self, m: &str, today: Date, hour: u32) -> Result<Value> {
        let start = first(m)?;
        let end = start + Months::new(1) - Days::new(1);
        let day = today.clamp(start, end);
        let days = (end - day).num_days() + 1;
        let plan = self.plan(m)?;
        let rows: Vec<_> = self
            .tx
            .iter()
            .filter(|t| t.date >= start && t.date <= end)
            .collect();
        let comparison::Totals {
            paid,
            mut counted,
            spent,
            received,
            gross,
            funded,
            saved,
            expenses,
            count,
        } = self.totals(&rows, day, plan.limits_since);
        let partial_month = self.partial || self.start > start;

        let Obligations {
            expected,
            pending,
            mut items,
            incomplete: missing_dates,
            salary,
            schedule,
            late,
        } = obligations(&rows, &plan, &paid, &mut counted, day, today);
        let (variable, cats) = categories(&plan, &counted, &spent, &mut items);
        let income = received + expected;
        let actual = gross - funded;

        let Balances {
            balances,
            cards,
            total,
            cash,
            card,
            known,
            incomplete: missing_balances,
        } = self.account_balances(day);
        let incomplete = partial_month || missing_dates || missing_balances;
        let available = total - self.reserve - pending;
        let forecast = available + expected;
        let free = forecast - variable;
        let daily = forecast.max(0) / days;
        let capital = self.capital(day);
        let flow = self.budget_flow(
            day,
            end,
            &plan,
            Schedule {
                entries: schedule,
                late,
                salary,
                funds: (known > 0).then_some(total - self.reserve),
                cards,
                card,
                capital,
            },
        )?;
        let mut unassigned = self.reserve;
        let mut goals = vec![];
        for g in &self.goals {
            let mut v = json!(g);
            let n = g.allocated - self.spent_goal(&g.id);
            unassigned -= n;
            v["balance"] = json!(n);
            goals.push(v)
        }
        goals.sort_by_key(|g| g["priority"].as_i64());
        let projection = |n: i64| -> Vec<i64> {
            (0i64..=12)
                .map(|k| capital + 3000000 * k.min(n) + 6000000 * (k - n).max(0))
                .collect()
        };

        let (projection_values, timeline) = self.forecast_capital(start, capital, saved)?;
        let previous_capital = self.capital(start - Days::new(1))
            + self
                .accounts
                .iter()
                .filter(|a| a.kind == "saving" && a.date.is_some_and(|d| d >= start && d <= day))
                .filter_map(|a| a.opening)
                .sum::<i64>();
        let stale = self.accounts.iter().any(|a| {
            a.checked
                .is_some_and(|x| x < today - Days::new(self.freshness()))
        });
        let mood = if !(6..22).contains(&hour) {
            6
        } else if flow
            .shortage
            .as_ref()
            .zip(flow.budget.as_ref())
            .is_some_and(|(gap, q)| gap.date <= q.end)
        {
            4
        } else if flow
            .budget
            .as_ref()
            .is_some_and(|q| q.usage >= 85 || q.limit == 0 || q.risk.is_some())
            || free <= plan.baseline.max(0) / 10
        {
            3
        } else {
            0
        };
        Ok(json!({
            "previous_capital": previous_capital,
            "timeline": timeline,
            "stale": stale,
            "month": m,
            "today": today,
            "hour": hour,
            "days": days,
            "income": income,
            "expected": expected,
            "received": received,
            "actual": actual,
            "gross": gross,
            "funded": funded,
            "pending": pending,
            "target": plan.target,
            "variable": variable,
            "available": available,
            "daily": daily,
            "free": free,
            "forecast": forecast,
            "total": total,
            "card": card,
            "reserve": self.reserve,
            "allocated": self.reserve - unassigned,
            "partial_month": partial_month,
            "unknown_accounts": self.accounts.len() - known,
            "day_budget": flow.budget,
            "salary": flow.salary,
            "salary_days": flow.days,
            "salary_daily": flow.daily,
            "salary_balance": flow.balance,
            "result": received - gross,
            "saved": saved,
            "cash": cash,
            "low": flow.low,
            "next": flow.next,
            "shortage": flow.shortage,
            "incomplete": incomplete,
            "flow": flow.rows,
            "items": items,
            "categories": cats,
            "balances": balances,
            "capital": capital,
            "goals": goals,
            "unassigned": unassigned,
            "projection": projection_values,
            "two": projection(2),
            "three": projection(3),
            "mood": mood,
            "plan": plan,
            "spent": spent,
            "count": count,
            "average": expenses / count.max(1),
            "rows": rows
        }))
    }
}
