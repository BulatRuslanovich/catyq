use super::*;

/// A bank observation is independent of the ledger. Keep older observations for past reports.
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq)]
pub struct Checkpoint {
    pub amount: i64,
    pub difference: Option<i64>,
    pub included: Map<String, bool>,
}

impl Tx {
    fn change(&self, id: &str) -> i64 {
        if self.account == id {
            self.amount
        } else if self.kind == "transfer" && self.peer == id {
            -self.amount
        } else {
            0
        }
    }

    // A later bank reconciliation must not reset the category allowance chosen at setup.
    pub(super) fn before_limit(&self, since: Option<Date>) -> bool {
        since.is_some_and(|date| {
            self.date < date
                || (self.date == date && !self.after_check.unwrap_or(self.batch.is_empty()))
        })
    }

    fn included(&self, check: &Checkpoint) -> bool {
        // Later statement rows usually describe earlier purchases. Manual entries are new by default.
        check
            .included
            .get(&self.id)
            .copied()
            .unwrap_or_else(|| !self.after_check.unwrap_or(self.batch.is_empty()))
    }
}

impl Item {
    pub fn inactive(&self) -> bool {
        matches!(
            self.status.as_str(),
            "cancelled" | "closed" | "draft" | "included"
        )
    }

    pub(super) fn salary(&self) -> bool {
        self.kind == "income" && is_salary(&self.id)
    }
}

#[derive(Serialize, Clone)]
pub(super) struct Entry {
    pub date: Date,
    pub amount: i64,
    pub id: String,
    pub name: String,
    #[serde(skip)]
    pub account: String,
}

impl Entry {
    pub fn planned(i: &Item, date: Date, left: i64) -> Self {
        Self {
            date,
            amount: if i.kind == "income" { left } else { -left },
            id: i.id.clone(),
            name: i.name.clone(),
            account: i.account.clone(),
        }
    }

    pub fn recorded(t: &Tx) -> Self {
        Self {
            date: t.date,
            amount: t.amount,
            id: t.id.clone(),
            name: t.name.clone(),
            account: t.account.clone(),
        }
    }
}

pub(super) struct Schedule {
    pub entries: Vec<Entry>,
    pub late: Vec<Entry>,
    pub salary: Option<Date>,
    pub cards: HashMap<String, i64>,
    pub funds: Option<i64>,
    pub card: Option<i64>,
    pub capital: i64,
}

#[derive(Serialize)]
pub(super) struct Shortage {
    pub date: Date,
    amount: i64,
}

pub(super) struct Flow {
    pub salary: Option<Date>,
    pub days: Option<i64>,
    pub daily: Option<i64>,
    pub balance: Option<i64>,
    pub low: Option<i64>,
    pub next: Option<Date>,
    pub shortage: Option<Shortage>,
    pub rows: Vec<Value>,
    pub budget: Option<DayBudget>,
}

impl Book {
    pub fn is_final(&self, month: &str, item: &Item) -> bool {
        self.tx
            .iter()
            .any(|t| t.final_payment && t.item == item.id && ym(t.date) == month)
    }

    pub fn balance(&self, a: &Account, day: Date) -> Option<i64> {
        Self::balance_from(a, day, self.tx.iter())
    }

    pub fn balance_from<'a>(
        a: &Account,
        day: Date,
        rows: impl Iterator<Item = &'a Tx>,
    ) -> Option<i64> {
        let check = a.checks.range(..=day).next_back();
        let (start, base) = match check {
            Some((d, c)) => (*d, c.amount),
            None if a.date? <= day => (a.date?, a.opening?),
            _ => return None,
        };
        Some(
            base + rows
                .filter(|t| {
                    t.date >= start
                        && t.date <= day
                        && !(t.date == start && check.is_some_and(|(_, c)| t.included(c)))
                })
                .map(|t| t.change(&a.id))
                .sum::<i64>(),
        )
    }

    pub fn reconcile(
        &mut self,
        id: &str,
        date: Date,
        amount: i64,
        choices: &Map<String, bool>,
    ) -> Result<Value> {
        let a = self
            .accounts
            .iter()
            .find(|a| a.id == id)
            .ok_or("Нет такого счёта")?;
        if Some(date) < a.date
            || a.checked.is_some_and(|last| last > date)
            || amount.unsigned_abs() > MAX as u64
        {
            return Err("Проверьте сумму и дату последней сверки");
        }
        let mut calculated = self.balance(a, date);
        let mut included = Map::new();
        let mut rows = vec![];
        for t in self
            .tx
            .iter()
            .filter(|t| t.date == date && t.change(id) != 0)
        {
            let selected = choices.get(&t.id).copied().unwrap_or(true);
            calculated = calculated.map(|n| n + t.change(id) * (i64::from(selected) - 1));
            included.insert(t.id.clone(), selected);
            rows.push(json!({"id":t.id,"name":t.name,"amount":t.change(id),"included":selected}));
        }
        if choices.keys().any(|k| !included.contains_key(k)) {
            return Err("Проверьте операции дня сверки");
        }
        let difference = calculated.map(|sum| amount - sum);
        let a = self.accounts.iter_mut().find(|a| a.id == id).unwrap();
        a.checks.insert(
            date,
            Checkpoint {
                amount,
                difference,
                included,
            },
        );
        a.checked = Some(date);
        a.bank_balance = Some(amount);
        Ok(json!({"id":id,"calculated":calculated,"difference":difference,"rows":rows}))
    }

    // Keep the entire reserve intact even if it has no designated account.
    // The period cap already excludes the reserve and unpaid bills.
    pub(super) fn transferable_savings(&self, capital: i64, available: i64) -> i64 {
        (capital - self.reserve).min(available).max(0)
    }

    // Collect unpaid obligations and find the next payday before simulating the daily flow.
    fn extend_schedule(&self, day: Date, end: Date, mut schedule: Schedule) -> Result<Schedule> {
        // Index linked payments once. Scanning the whole ledger per historical
        // bill would make the cost of opening home grow quadratically.
        let refunds = self.refunds_through(Date::MAX);
        let mut linked = HashMap::<String, HashMap<String, (i64, bool)>>::new();
        for t in self
            .tx
            .iter()
            .filter(|t| !t.item.is_empty() || !t.parts.is_empty())
        {
            let month = linked.entry(ym(t.date)).or_default();
            for part in t.net_parts(refunds.get(t.id.as_str()).copied().unwrap_or_default()) {
                if !part.item.is_empty() {
                    let state = month.entry(part.item).or_default();
                    state.0 += part.amount;
                    state.1 |= t.final_payment;
                }
            }
        }
        let unpaid = |month: &str, i: &Item| {
            let (paid, closed) = linked
                .get(month)
                .and_then(|items| items.get(&i.id))
                .copied()
                .unwrap_or_default();
            if closed { 0 } else { (i.amount - paid).max(0) }
        };
        let first_month = ym(self.start);
        // Only explicitly opened months can have outstanding debts carried forward.
        for (m, p) in self
            .plans
            .range(..ym(day))
            .rev()
            .filter(|(m, p)| !p.closed && **m >= first_month)
        {
            for i in p
                .items
                .iter()
                .filter(|i| !i.inactive() && i.amount > 0 && (i.kind != "income" || i.salary()))
            {
                let left = unpaid(m, i);
                if left <= 0 {
                    continue;
                }
                if i.salary() {
                    if let Some(date) = i.date
                        && date >= self.start
                        && (day - date).num_days() <= 31
                    {
                        schedule.late.push(Entry::planned(i, date, left))
                    }
                } else {
                    schedule
                        .entries
                        .push(Entry::planned(i, i.date.unwrap_or(first(m)?), left))
                }
            }
        }
        for k in 0..12 {
            if schedule.salary.is_some() {
                break;
            }
            let start = end + Days::new(1) + Months::new(k);
            let month = ym(start);
            let next_plan = self.plan(&month)?;
            for t in self.tx.iter().filter(|t| {
                t.date >= start && t.date < start + Months::new(1) && t.kind != "transfer"
            }) {
                if t.kind == "income" && is_salary(&t.item) {
                    schedule.salary = Some(schedule.salary.map_or(t.date, |d| d.min(t.date)))
                }
                schedule.entries.push(Entry::recorded(t));
            }
            for i in next_plan
                .items
                .iter()
                .filter(|i| !i.inactive() && i.amount > 0)
            {
                let Some(date) = i.date else { continue };
                let left = unpaid(&month, i);
                if left <= 0 {
                    continue;
                }
                if i.salary() {
                    schedule.salary = Some(schedule.salary.map_or(date, |d| d.min(date)))
                }
                schedule.entries.push(Entry::planned(i, date, left));
            }
        }

        Ok(schedule)
    }

    pub(super) fn budget_flow(
        &self,
        day: Date,
        end: Date,
        plan: &Plan,
        input: Schedule,
    ) -> Result<Flow> {
        let Schedule {
            mut entries,
            late,
            salary,
            mut cards,
            funds,
            card,
            capital,
        } = self.extend_schedule(day, end, input)?;
        let days = salary.map(|date| (date - day).num_days());
        let until = salary.map(|date| date - Days::new(1)).unwrap_or(end);
        entries.retain(|e| e.date <= end.max(until));
        entries.sort_by_key(|e| (e.date, e.amount > 0));
        let next = entries.iter().find(|e| e.amount > 0).map(|e| e.date);
        let mut running = funds;
        let mut flow = Flow {
            salary,
            days,
            daily: None,
            balance: None,
            low: running,
            next,
            shortage: None,
            rows: vec![],
            budget: None,
        };
        let mut queue = entries.iter().peekable();
        let mut lows = vec![];
        for date in day.iter_days().take_while(|d| *d <= end.max(until)) {
            let (mut out, mut income) = (0, 0);
            let mut warnings = vec![];
            while queue.peek().is_some_and(|e| e.date <= date) {
                let e = queue.next().unwrap();
                let n = e.amount;
                if n < 0 {
                    out -= n
                } else {
                    income += n
                }
                if let Some(balance) = cards.get_mut(&e.account) {
                    *balance += n;
                    if n < 0 && *balance < 0 {
                        warnings.push(json!({"account":e.account,"missing":-*balance}));
                    }
                }
            }
            let low = running.map(|n| n - out);
            if next.is_none_or(|d| date <= d) {
                flow.low = flow.low.min(low)
            }
            if flow.shortage.is_none()
                && let Some(n) = low
                && n < 0
            {
                flow.shortage = Some(Shortage { date, amount: -n })
            }
            if date <= until
                && let Some(n) = low
            {
                lows.push((date, n))
            }
            running = low.map(|n| n + income);
            if date == until && salary.is_some() {
                flow.balance = running
            }
            flow.rows.push(json!({"date":date,"out":out,"income":income,"low":low,"balance":running,"warnings":warnings}));
        }
        if let Some(after_reserve) = funds {
            entries.retain(|e| e.date <= until);
            let spent = self.spent_today(day, plan, until);
            let mut q = DayBudget::new(after_reserve, entries, late, spent, &lows, self.reserve);
            q.transfer = card.map_or(0, |n| {
                (q.remaining - n.max(0))
                    .max(0)
                    .min(self.transferable_savings(capital, q.available))
            });
            if salary.is_some() {
                flow.daily = Some(q.guide)
            }
            for (index, row) in flow.rows.iter_mut().take(lows.len()).enumerate() {
                let cost = q.remaining + index as i64 * q.following;
                row["spending"] = json!(if index == 0 { q.remaining } else { q.following });
                row["projected_low"] = json!(lows[index].1 - cost);
                row["projected_balance"] = json!(row["balance"].as_i64().unwrap() - cost);
            }
            flow.budget = Some(q);
        }
        Ok(flow)
    }
}

pub fn is_salary(id: &str) -> bool {
    matches!(id.split('@').next(), Some("salary" | "advance"))
}
