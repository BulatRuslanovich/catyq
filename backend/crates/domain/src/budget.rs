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
        self.kind == "income" && matches!(self.id.as_str(), "salary" | "advance")
    }
}

type Entry = (Date, i64, String);
pub(super) struct Flow {
    pub salary: Option<Date>,
    pub days: Option<i64>,
    pub daily: Option<i64>,
    pub balance: Option<i64>,
    pub low: Option<i64>,
    pub next: Option<Date>,
    pub shortage: Option<Value>,
    pub rows: Vec<Value>,
}
impl Book {
    pub fn is_final(&self, month: &str, item: &Item) -> bool {
        self.tx
            .iter()
            .any(|t| t.final_payment && t.item == item.id && ym(t.date) == month)
    }

    pub fn balance(&self, a: &Account, day: Date) -> Option<i64> {
        let check = a.checks.range(..=day).next_back();
        let (start, base) = match check {
            Some((d, c)) => (*d, c.amount),
            None if a.date? <= day => (a.date?, a.opening?),
            _ => return None,
        };
        Some(
            base + self
                .tx
                .iter()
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

    pub(super) fn budget_flow(
        &self,
        day: Date,
        end: Date,
        mut schedule: Vec<Entry>,
        mut salary: Option<Date>,
        mut running: Option<i64>,
        mut cards: HashMap<String, i64>,
    ) -> Result<Flow> {
        // Look through the annual planning horizon, stopping as soon as the next salary is known.
        let mut future = vec![];
        for k in 0..12 {
            if salary.is_some() {
                break;
            }
            let start = end + Days::new(1) + Months::new(k);
            let month = ym(start);
            let plan = self.plan(&month)?;
            for item in plan.items.iter().filter(|i| !i.inactive() && i.amount > 0) {
                let income = item.kind == "income";
                // Only a dated bill in a later month can be placed before the next payday.
                let Some(date) = item.date else {
                    continue;
                };
                if item.salary() {
                    salary = Some(salary.map_or(date, |old| old.min(date)));
                }
                future.push((
                    date,
                    if income { item.amount } else { -item.amount },
                    item.account.clone(),
                ));
            }
        }
        let days = salary.map(|date| (date - day).num_days());
        let until = salary.map(|date| date - Days::new(1)).unwrap_or(end);
        schedule.extend(future.into_iter().filter(|(date, _, _)| *date <= until));
        schedule.sort_by_key(|(date, n, _)| (*date, *n > 0));
        let next = schedule
            .iter()
            .find(|(_, n, _)| *n > 0)
            .map(|(date, _, _)| *date);
        let mut flow = Flow {
            salary,
            days,
            daily: None,
            balance: None,
            low: running,
            next,
            shortage: None,
            rows: vec![],
        };
        let mut entries = schedule.into_iter().peekable();
        for date in day.iter_days().take_while(|d| *d <= end.max(until)) {
            let (mut out, mut income) = (0, 0);
            let mut warnings = vec![];
            while entries.peek().is_some_and(|(d, _, _)| *d == date) {
                let (_, n, id) = entries.next().unwrap();
                if n < 0 {
                    out -= n
                } else {
                    income += n
                }
                if let Some(balance) = cards.get_mut(&id) {
                    *balance += n;
                    if n < 0 && *balance < 0 {
                        warnings.push(json!({"account":id,"missing":-*balance}));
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
                flow.shortage = Some(json!({"date":date,"amount":-n}))
            }
            running = low.map(|n| n + income);
            if date == until
                && let Some(days) = days
                && days > 0
            {
                flow.balance = running;
                flow.daily = running.map(|n| n.max(0) / days);
            }
            flow.rows.push(json!({"date":date,"out":out,"income":income,"low":low,"balance":running,"warnings":warnings}));
        }
        Ok(flow)
    }
}
