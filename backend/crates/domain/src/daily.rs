use super::*;

#[derive(Serialize)]
pub(super) struct DayBudget {
    days: i64,
    pub end: Date,
    after_reserve: i64,
    pending: i64,
    pub available: i64,
    expected: i64,
    balance: i64,
    opening: i64,
    pub guide: i64,
    pub limit: i64,
    #[serde(skip)]
    pub following: i64,
    spent: i64,
    pub remaining: i64,
    pub over: i64,
    pub usage: i64,
    without_income: i64,
    tomorrow: Option<i64>,
    projected: i64,
    pub transfer: i64,
    pub risk: Option<Value>,
    events: Vec<Entry>,
    late: Vec<Entry>,
}

impl DayBudget {
    pub fn new(
        after_reserve: i64,
        events: Vec<Entry>,
        late: Vec<Entry>,
        spent: i64,
        lows: &[(Date, i64)],
        reserve: i64,
    ) -> Self {
        // lows are balances above the reserve, after bills but before that day's receipts.
        let days = lows.len() as i64;
        let end = lows.last().expect("the period includes today").0;
        let pending = events.iter().map(|e| (-e.amount).max(0)).sum::<i64>();
        let expected = events.iter().map(|e| e.amount.max(0)).sum::<i64>();
        let available = after_reserve - pending;
        let balance = available + expected;
        let opening = balance + spent;
        let guide = opening.max(0) / days;
        let without_income = (available + spent).max(0) / days;
        let mut limit = guide;
        let mut risk = None;
        let mut tomorrow = (days > 1).then(|| balance.max(0) / (days - 1));
        for (index, (date, low)) in lows.iter().enumerate() {
            let elapsed = index as i64;
            // Each prefix must fund the same allowance. Adding back today's purchases
            // here too keeps the cap stable, including after a reconciliation.
            limit = limit.min((low + spent).max(0) / (elapsed + 1));
            // An overspend changes tomorrow's allowance. Do not flag it twice as
            // an end-of-period shortage unless actual bills are at risk.
            let missing = ((elapsed + 1) * guide - spent).max(0) - low;
            if missing > 0 && risk.is_none() {
                risk = Some(json!({"date":date,"amount":missing}))
            }
            if elapsed > 0 {
                tomorrow = tomorrow.map(|n| n.min((*low).max(0) / elapsed))
            }
        }
        let remaining = (limit - spent).max(0);
        let over = (spent - limit).max(0);
        let usage = if limit == 0 {
            100 * i64::from(spent > 0)
        } else {
            (spent.min(limit) * 100 + limit / 2) / limit
        };
        let following = if over > 0 {
            tomorrow.unwrap_or(0)
        } else {
            limit
        };
        let projected = reserve + balance - remaining - (days - 1) * following;
        Self {
            days,
            end,
            after_reserve,
            pending,
            available,
            expected,
            balance,
            opening,
            guide,
            limit,
            following,
            spent,
            remaining,
            over,
            usage,
            without_income,
            tomorrow,
            projected,
            transfer: 0,
            risk,
            events,
            late,
        }
    }
}

impl Book {
    pub(super) fn spent_today(&self, day: Date, plan: &Plan, until: Date) -> i64 {
        let refunds = self.refunds_through(day);
        let mut bills = HashMap::<_, (i64, i64)>::new();
        let mut spent = 0;
        let month = day.with_day(1).unwrap();
        for t in self
            .tx
            .iter()
            .filter(|t| t.kind == "expense" && !t.from_reserve && t.date >= month && t.date <= day)
        {
            let counted = t.date == day && self.in_day(t);
            let returned = refunds.get(t.id.as_str()).copied().unwrap_or_default();
            for part in t.net_parts(returned) {
                let net = part.amount - part.funded;
                if part.item.is_empty() {
                    if counted {
                        spent += net
                    }
                } else {
                    let bill = bills.entry(part.item).or_default();
                    if counted {
                        bill.1 += net;
                        bill.0 += part.funded
                    } else {
                        bill.0 += part.amount
                    }
                }
            }
        }
        for item in &plan.items {
            if let Some((prior, now)) = bills.get(&item.id) {
                let reserved = if item.date.is_none_or(|date| date <= until)
                    && !matches!(item.status.as_str(), "cancelled" | "draft" | "included")
                {
                    (item.amount - prior).max(0)
                } else {
                    0
                };
                spent += (now - reserved).max(0);
            }
        }
        spent
    }

    // Inclusion in a later checkpoint changes the bank balance cut-off, never the
    // original classification. A statement on the opening day defaults to history.
    pub(super) fn in_day(&self, t: &Tx) -> bool {
        let Some(a) = self.accounts.iter().find(|a| a.id == t.account) else {
            return false;
        };
        if t.date < self.start || Some(t.date) < a.date {
            return false;
        }
        if a.checks.contains_key(&t.date)
            && (t.date == self.start
                || Some(t.date) == a.date
                || (a.opening.is_none() && a.checks.keys().next() == Some(&t.date)))
        {
            return t.after_check.unwrap_or(t.batch.is_empty());
        }
        true
    }
}
