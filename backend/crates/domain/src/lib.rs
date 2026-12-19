#![recursion_limit = "256"]
use chrono::{Datelike, Days, Months, NaiveDate as Date};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::collections::{BTreeMap as Map, HashMap, HashSet};

mod budget;
mod daily;
use daily::DayBudget;
mod features;
pub use budget::*;
pub use features::*;
pub type Result<T> = std::result::Result<T, &'static str>;
pub const MAX: i64 = 10_000_000_000;
pub fn first(month: &str) -> Result<Date> {
    let date =
        Date::parse_from_str(&format!("{month}-01"), "%Y-%m-%d").map_err(|_| "Неверный месяц")?;
    if !(1900..=2200).contains(&date.year()) || month != ym(date) {
        return Err("Проверьте месяц");
    }
    Ok(date)
}
pub fn ym(d: Date) -> String {
    d.format("%Y-%m").to_string()
}
#[derive(Serialize, Deserialize, Default, Debug, Clone, PartialEq)]
#[serde(default)]
pub struct Account {
    pub id: String,
    pub name: String,
    pub kind: String,
    pub date: Option<Date>,
    pub opening: Option<i64>,
    pub checked: Option<Date>,
    pub bank_balance: Option<i64>,
    pub checks: Map<Date, Checkpoint>,
}
#[derive(Serialize, Deserialize, Default, Debug, Clone, PartialEq)]
#[serde(default)]
pub struct Part {
    pub amount: i64,
    pub category: String,
    pub item: String,
    pub goal: String,
    pub funded: i64,
}
#[derive(Serialize, Deserialize, Default, Debug, Clone, PartialEq)]
#[serde(default)]
pub struct Tx {
    pub id: String,
    pub date: Date,
    pub posted: Option<Date>,
    pub time: String,
    pub amount: i64,
    pub account: String,
    pub kind: String,
    pub name: String,
    pub category: String,
    pub item: String,
    pub peer: String,
    pub original: String,
    pub parts: Vec<Part>,
    pub batch: String,
    pub external: String,
    pub manual: bool,
    pub final_payment: bool,
    pub after_check: Option<bool>,
    pub note: String,
    pub goal: String,
    pub funded: i64,
}
impl Tx {
    // A refund is allocated in receipt order. In each part, restore free
    // spending before returning any remainder to the funded goal.
    fn net_parts(&self, mut returned: i64) -> Vec<Part> {
        let mut parts = self.splits();
        for part in &mut parts {
            let refund = part.amount.min(returned);
            part.amount -= refund;
            part.funded = part.funded.min(part.amount);
            returned -= refund;
        }
        parts
    }
    pub fn splits(&self) -> Vec<Part> {
        if !self.parts.is_empty() {
            return self.parts.clone();
        }
        vec![Part {
            amount: self.amount.abs(),
            category: self.category.clone(),
            item: self.item.clone(),
            goal: self.goal.clone(),
            funded: self.funded,
        }]
    }
}
#[derive(Serialize, Deserialize, Default, Debug, Clone, PartialEq)]
#[serde(default)]
pub struct Item {
    pub id: String,
    pub name: String,
    pub kind: String,
    pub amount: i64,
    pub date: Option<Date>,
    pub category: String,
    pub cover: i64,
    pub goal: String,
    pub funded: i64,
    pub account: String,
    pub status: String,
    pub trip: Option<Trip>,
    pub start: String,
    pub end: String,
    pub interval: u32,
    pub frequency: String,
    pub dates: Vec<Date>,
    pub route: String,
    pub merchant: String,
}
#[derive(Serialize, Deserialize, Default, Debug, Clone, PartialEq)]
#[serde(default)]
pub struct Trip {
    pub km100: i64,
    pub liters100: i64,
    pub price: i64,
    pub both: bool,
    pub extra: i64,
}
impl Trip {
    pub fn cost(&self) -> Result<i64> {
        if [self.km100, self.liters100, self.price]
            .iter()
            .any(|v| !(1..=MAX).contains(v))
            || !(0..=MAX).contains(&self.extra)
        {
            return Err("Проверьте параметры поездки");
        }
        let n = self.km100 as i128
            * self.liters100 as i128
            * self.price as i128
            * if self.both { 2 } else { 1 };
        i64::try_from((n + 500000) / 1000000 + self.extra as i128)
            .ok()
            .filter(|v| *v <= MAX)
            .ok_or("Слишком большая сумма")
    }
}
#[derive(Serialize, Deserialize, Default, Debug, Clone, PartialEq)]
#[serde(default)]
pub struct Plan {
    pub items: Vec<Item>,
    pub limits: Map<String, i64>,
    pub target: i64,
    pub baseline: i64,
    pub closed: bool,
    pub save_date: Option<Date>,
    pub limits_since: Option<Date>,
}
impl Plan {
    pub fn template(month: Date) -> Self {
        let mut p = Plan {
            limits: ["Продукты", "Топливо", "Парковки"]
                .into_iter()
                .map(|k| (k.into(), 0))
                .collect(),
            ..Default::default()
        };
        for (id, name, kind, day) in [
            ("salary", "Зарплата · первая часть", "income", 4),
            ("advance", "Зарплата · вторая часть", "income", 18),
            ("study", "Стипендия", "income", 0),
            ("loan", "Автокредит", "bill", 0),
            ("home", "Квартплата", "bill", 0),
            ("net", "Интернет и связь", "bill", 13),
        ] {
            p.items.push(Item {
                id: id.into(),
                name: name.into(),
                kind: kind.into(),
                date: month.with_day(day),
                ..Default::default()
            })
        }
        p
    }
    pub fn instantiate(&self, date: Date) -> Self {
        let mut p = self.clone();
        p.items = self.items.iter().flat_map(|i| i.instances(date)).collect();
        p.baseline = p
            .items
            .iter()
            .map(|i| {
                if i.kind == "income" {
                    i.amount
                } else {
                    -i.amount
                }
            })
            .sum::<i64>()
            - p.target
            - p.limits.values().sum::<i64>();
        p
    }
}
#[derive(Serialize, Deserialize, Default, Debug, Clone, PartialEq)]
#[serde(default)]
pub struct Goal {
    pub id: String,
    pub name: String,
    pub amount: i64,
    pub allocated: i64,
    pub deadline: Option<Date>,
    pub priority: i32,
    pub account: String,
    pub start: String,
}
#[derive(Serialize, Deserialize, Default, Debug, Clone, PartialEq)]
#[serde(default)]
pub struct Rule {
    pub priority: i32,
    pub disabled: bool,
    pub exact: bool,
    pub id: String,
    pub name: String,
    pub category: String,
    pub account: String,
    pub kind: String,
}
#[derive(Serialize, Deserialize, Default, Debug, Clone, PartialEq)]
#[serde(default)]
pub struct Book {
    pub preferences: Preferences,
    pub loan_payments: Vec<LoanPayment>,
    pub profiles: Map<String, Value>,
    pub accounts: Vec<Account>,
    pub plans: Map<String, Plan>,
    pub schedules: Plan,
    pub goals: Vec<Goal>,
    pub rules: Vec<Rule>,
    pub zone: String,
    pub partial: bool,
    pub reserve: i64,
    pub start: Date,
    pub loan_end: String,
    pub raised: bool,
    pub debt: Option<i64>,
    pub last_payment: Option<i64>,
    #[serde(skip)]
    pub tx: Vec<Tx>,
}
impl Book {
    pub fn plan(&self, m: &str) -> Result<Plan> {
        let d = first(m)?;
        if let Some(p) = self.plans.get(m) {
            return Ok(p.clone());
        }
        self.schedule_for(d)
    }
    pub fn validate(&self) -> Result<()> {
        self.validate_extra()?;
        // Bounded cardinalities keep all sums below i64 and the JSON safe integer limit.
        let ok = |v: i64| (0..=MAX).contains(&v);
        if !ok(self.reserve) {
            return Err("Проверьте сумму резерва");
        }
        if self.tx.len() > 500000
            || self.accounts.len() > 100
            || self.goals.len() > 1000
            || self.accounts.is_empty()
        {
            return Err("Проверьте число счетов или операций");
        }
        let mut accounts = HashSet::new();
        for a in &self.accounts {
            if a.name.trim().is_empty()
                || a.id.is_empty()
                || !accounts.insert(&a.id)
                || a.opening.is_some_and(|x| x.unsigned_abs() > MAX as u64)
                || a.bank_balance
                    .is_some_and(|x| x.unsigned_abs() > MAX as u64)
                || a.date.is_none()
                || a.checks
                    .iter()
                    .any(|(d, c)| Some(*d) < a.date || c.amount.unsigned_abs() > MAX as u64)
            {
                return Err("Проверьте счёт и начальный остаток");
            }
        }
        if !self.loan_end.is_empty() {
            first(&self.loan_end)?;
        }
        if self.last_payment.is_some_and(|v| !ok(v)) || self.debt.is_some_and(|v| !ok(v)) {
            return Err("Проверьте кредит");
        }
        for (m, p) in self
            .plans
            .iter()
            .map(|(k, v)| (k.as_str(), v))
            .chain([("", &self.schedules)])
        {
            let mut ids = HashSet::new();
            if !m.is_empty() {
                first(m)?;
            }
            if p.items.len() > 1000
                || p.limits.len() > 1000
                || !ok(p.target)
                || p.limits.values().any(|v| !ok(*v))
                || p.limits_since.is_some_and(|d| ym(d) != m)
                || p.save_date.is_some_and(|d| ym(d) != m)
            {
                return Err("Проверьте лимиты и цель");
            }
            for i in &p.items {
                if i.id.is_empty()
                    || !ids.insert(&i.id)
                    || i.name.trim().is_empty()
                    || !ok(i.amount)
                    || !(0..=i.amount).contains(&i.cover)
                    || !(0..=i.amount - i.cover).contains(&i.funded)
                    || (i.funded > 0 && (m.is_empty() || i.goal.is_empty() || i.kind == "income"))
                    || (!m.is_empty() && i.date.is_some_and(|d| ym(d) != m))
                    || (!i.account.is_empty() && !accounts.contains(&i.account))
                    || !matches!(i.kind.as_str(), "income" | "bill" | "event")
                {
                    return Err("Проверьте дату, сумму и покрытие плана");
                }
            }
        }

        let mut ids = HashMap::new();
        let mut refunds = HashMap::new();
        let mut used = HashMap::new();
        for t in &self.tx {
            if t.id.is_empty()
                || ids.insert(&t.id, t).is_some()
                || !accounts.contains(&t.account)
                || t.amount == 0
                || t.amount.unsigned_abs() > MAX as u64
                || (t.final_payment && (t.item.is_empty() || !t.parts.is_empty()))
                || t.parts.len() > 100
                || !(1900..=2200).contains(&t.date.year())
            {
                return Err("Проверьте счёт, дату и сумму");
            }
            match t.kind.as_str() {
                "expense" if t.amount < 0 => {}
                "income" | "refund" | "unknown" if t.amount > 0 => {}
                "transfer"
                    if t.peer.is_empty() || (accounts.contains(&t.peer) && t.peer != t.account) => {
                }
                _ => return Err("Вид операции не соответствует сумме"),
            }
            if t.kind != "expense" && (!t.parts.is_empty() || t.funded != 0) {
                return Err("Разбивка доступна только для расходов");
            }
            let mut total = 0;
            for a in t.splits() {
                if !ok(a.amount) || !(0..=a.amount).contains(&a.funded) {
                    return Err("Проверьте части покупки");
                }
                total += a.amount;
                if !a.item.is_empty() {
                    let p = self.plan(&ym(t.date))?;
                    if !p.items.iter().any(|i| {
                        i.id == a.item
                            && ((i.kind == "income" && t.kind == "income")
                                || (i.kind != "income" && t.kind == "expense"))
                            && (i.account.is_empty() || i.account == t.account)
                    }) {
                        return Err("Нет подходящей строки плана для этой операции");
                    }
                }
                if a.funded > 0 {
                    *used.entry(a.goal).or_insert(0i64) += a.funded
                }
            }
            if total != t.amount.abs() {
                return Err("Сумма частей отличается от покупки");
            }
        }
        for t in self
            .tx
            .iter()
            .filter(|t| t.kind == "transfer" && !t.original.is_empty())
        {
            let peer = ids
                .get(&t.original)
                .ok_or("Нельзя удалить одну сторону перевода")?;
            if peer.kind != "transfer"
                || peer.original != t.id
                || peer.amount != -t.amount
                || peer.account == t.account
                || !t.peer.is_empty()
            {
                return Err("Проверьте обе стороны перевода");
            }
        }
        for t in self.tx.iter().filter(|t| t.kind == "refund") {
            let o = ids.get(&t.original).ok_or("Выберите исходную покупку")?;
            let sum = refunds.entry(&o.id).or_insert(0i64);
            *sum += t.amount;
            if o.kind != "expense"
                || o.date > t.date
                || *sum > -o.amount
                || t.category != o.category
            {
                return Err("Проверьте сумму и категорию возврата");
            }
        }
        for (id, returned) in refunds {
            let original = ids[id];
            for (part, net) in original.splits().iter().zip(original.net_parts(returned)) {
                if part.funded > net.funded {
                    *used.entry(net.goal).or_default() -= part.funded - net.funded;
                }
            }
        }
        let mut reservations = HashMap::<String, i64>::new();
        for (month, plan) in &self.plans {
            for item in plan
                .items
                .iter()
                .filter(|i| i.funded > 0 && !i.inactive() && !self.is_final(month, i))
            {
                let (paid, covered) = self.payment(month, item);
                let reserve = (item.amount - paid)
                    .max(0)
                    .min((item.funded - covered).max(0));
                let n = reservations.entry(item.goal.clone()).or_default();
                *n = n.checked_add(reserve).ok_or("Слишком большая сумма")?;
            }
        }
        for (key, v) in reservations {
            let n = used.entry(key).or_default();
            *n = n.checked_add(v).ok_or("Слишком большая сумма")?;
        }
        let mut allocated = 0;
        for g in &self.goals {
            if !ok(g.amount)
                || !ok(g.allocated)
                || g.name.trim().is_empty()
                || used.remove(&g.id).unwrap_or(0) > g.allocated
            {
                return Err("Недостаточно средств цели или неверная сумма");
            }
            allocated += g.allocated - self.spent_goal(&g.id)
        }
        if !used.is_empty()
            || allocated
                > self
                    .accounts
                    .iter()
                    .filter_map(|a| self.balance(a, Date::MAX))
                    .sum::<i64>()
                    .max(0)
        {
            return Err("Распределение превышает капитал");
        }
        Ok(())
    }
    fn refunds_through(&self, end: Date) -> HashMap<&str, i64> {
        let mut refunds = HashMap::new();
        for r in self
            .tx
            .iter()
            .filter(|t| t.kind == "refund" && t.date <= end)
        {
            *refunds.entry(r.original.as_str()).or_default() += r.amount
        }
        refunds
    }
    pub fn payment(&self, month: &str, item: &Item) -> (i64, i64) {
        let refunds = self.refunds_through(Date::MAX);
        self.tx
            .iter()
            .filter(|t| ym(t.date) == month)
            .flat_map(|t| t.net_parts(refunds.get(t.id.as_str()).copied().unwrap_or_default()))
            .filter(|a| a.item == item.id)
            .fold((0, 0), |(sum, paid), a| {
                (
                    sum + a.amount,
                    paid + if a.goal == item.goal { a.funded } else { 0 },
                )
            })
    }
    // Allocate only the unspent part of a plan's funding to newly matched purchases.
    pub fn apply_funding(&mut self) -> Result<()> {
        self.validate()?;
        for (month, plan) in &self.plans {
            for item in plan.items.iter().filter(|i| i.funded > 0) {
                let mut remaining = item.funded - self.payment(month, item).1;
                if remaining <= 0 {
                    continue;
                }
                for t in self
                    .tx
                    .iter_mut()
                    .filter(|t| t.kind == "expense" && ym(t.date) == *month)
                {
                    if t.parts.is_empty() {
                        if t.item == item.id && t.funded == 0 {
                            t.goal = item.goal.clone();
                            t.funded = remaining.min(-t.amount);
                            remaining -= t.funded;
                        }
                    } else {
                        for a in &mut t.parts {
                            if a.item == item.id && a.funded == 0 && remaining > 0 {
                                a.goal = item.goal.clone();
                                a.funded = remaining.min(a.amount);
                                remaining -= a.funded
                            }
                        }
                    }
                    if remaining == 0 {
                        break;
                    }
                }
            }
        }
        self.validate()
    }
    pub fn move_remaining(
        &mut self,
        month: &str,
        id: &str,
        date: Date,
        new_id: String,
    ) -> Result<()> {
        let target = ym(date);
        if month == target {
            return Err("Выберите другой месяц");
        }
        let mut source = self.plan(month)?;
        let mut dest = self.plan(&target)?;
        if source.closed || dest.closed {
            return Err("Сначала откройте оба месяца");
        }
        let item = source
            .items
            .iter_mut()
            .find(|i| i.id == id)
            .ok_or("Нет строки плана")?;
        if item.inactive() || self.is_final(month, item) {
            return Err("Платёж уже закрыт");
        }
        let (paid, covered) = self.payment(month, item);
        let mut next = item.clone();
        next.id = if item.salary() {
            format!("salary@{new_id}")
        } else {
            new_id
        };
        next.date = Some(date);
        next.amount = (item.amount - paid).max(0);
        if next.amount == 0 {
            return Err("Платёж уже исполнен");
        }
        next.cover = (item.cover - paid).max(0).min(next.amount);
        next.funded = (item.funded - covered).max(0).min(next.amount - next.cover);
        next.trip = None;
        item.status = "closed".into();
        dest.items.push(next);
        self.plans.insert(month.into(), source);
        self.plans.insert(target, dest);
        Ok(())
    }
    pub fn spent_goal(&self, id: &str) -> i64 {
        let refunds = self.refunds_through(Date::MAX);
        self.tx
            .iter()
            .flat_map(|t| t.net_parts(refunds.get(t.id.as_str()).copied().unwrap_or_default()))
            .filter(|a| a.goal == id)
            .map(|a| a.funded)
            .sum()
    }
    fn capital(&self, d: Date) -> i64 {
        self.accounts
            .iter()
            .filter(|a| a.kind == "saving")
            .filter_map(|a| self.balance(a, d))
            .sum()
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
        let refunds = self.refunds_through(end);
        let originals: HashSet<_> = rows
            .iter()
            .filter(|t| t.kind == "expense")
            .map(|t| &t.id)
            .collect();
        for t in &rows {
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
                            if t.before_limit(plan.limits_since) {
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
        let mut expected = 0;
        let mut pending = 0;
        let mut items = vec![];
        let partial_month = self.partial || self.start > start;
        let mut incomplete = partial_month;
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
        items.sort_by_key(|i| i["date"].as_str().unwrap_or("9999").to_string());
        let mut variable = 0;
        let mut cats = vec![];
        for (name, limit) in &plan.limits {
            let used = (*counted.get(name).unwrap_or(&0)).max(0);
            let left = (limit - used).max(0);
            variable += left;
            cats.push(json!({"name":name,"limit":limit,"used":used,"left":left,"spent":spent.get(name).unwrap_or(&0),"over":(used-limit).max(0)}))
        }
        cats.sort_by_key(|c| -c["limit"].as_i64().unwrap());
        for item in &mut items {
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
        let income = received + expected;
        let actual = gross - funded;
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
            let difference = if let Some((_, check)) = a.checks.range(..=day).next_back() {
                check.difference
            } else {
                a.checked
                    .and_then(|d| self.balance(a, d))
                    .zip(a.bank_balance)
                    .map(|(x, y)| y - x)
            };
            balances.push(json!({"id":a.id,"balance":balance,"difference":difference}))
        }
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
        let mut projection_values = vec![capital];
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
            timeline.push(json!({"month":pm,"deposit":if k==0{(n-saved).max(0)}else{n},"purchases":purchases,"final_loan":pm==self.loan_end}));
            projection_values.push(
                projection_values.last().unwrap() + if k == 0 { (n - saved).max(0) } else { n }
                    - purchases,
            )
        }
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
            .budget
            .as_ref()
            .is_some_and(|q| q.over > 0 || q.risk.is_some())
        {
            4
        } else if flow
            .budget
            .as_ref()
            .is_some_and(|q| q.usage >= 85 || q.limit == 0)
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
            "allocated": self.reserve-unassigned,
            "partial_month": partial_month,
            "unknown_accounts": self.accounts.len()-known,
            "day_budget":flow.budget,
            "salary": flow.salary,
            "salary_days": flow.days,
            "salary_daily": flow.daily,
            "salary_balance": flow.balance,
            "result": received-gross,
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
            "average": expenses/count.max(1),
            "rows": rows
        }))
    }
}
