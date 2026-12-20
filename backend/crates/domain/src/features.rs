use super::*;
use std::collections::BTreeSet;

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Preferences {
    pub freshness: u32,
    pub warn: Vec<String>,
    pub archived: Vec<String>,
    pub favorite: String,
    pub categories: Vec<String>,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct LoanPayment {
    pub date: Date,
    pub amount: i64,
}

impl Item {
    pub fn instances(&self, month: Date) -> Vec<Item> {
        let last = month + Months::new(1) - Days::new(1);
        let start = self.date.unwrap_or(month);
        if !self.start.is_empty() && self.start > ym(month)
            || !self.end.is_empty() && self.end < ym(month)
        {
            return vec![];
        }
        if !self.dates.is_empty() {
            return self
                .dates
                .iter()
                .filter(|d| **d >= month && **d <= last)
                .map(|d| self.on_day(*d))
                .collect();
        }
        let n = self.interval.clamp(1, 365) as i64;
        if self.frequency == "weekly" || self.frequency == "daily" {
            let period = if self.frequency == "weekly" { 7 * n } else { n };
            let offset = (month - start).num_days().max(0);
            let mut date = start + Days::new(((offset + period - 1) / period * period) as u64);
            let mut result = vec![];
            while date <= last {
                result.push(self.on_day(date));
                let Some(next) = date.checked_add_days(Days::new(period as u64)) else {
                    break;
                };
                date = next
            }
            return result;
        }
        let anchor = first(&self.start).unwrap_or(start);
        let delta =
            (month.year() - anchor.year()) * 12 + month.month() as i32 - anchor.month() as i32;
        if n > 1 && (delta < 0 || delta as i64 % n != 0) {
            return vec![];
        }
        let mut item = self.clone();
        item.date = self.date.map(|d| month.with_day(d.day()).unwrap_or(last));
        vec![item]
    }

    fn on_day(&self, date: Date) -> Item {
        let mut item = self.clone();
        item.id = format!("{}@{}", self.id, date);
        item.date = Some(date);
        item
    }
}

impl Book {
    /// Only linked expenses count. Passing a due date does not settle a loan.
    pub fn loan_paid(&self, today: Date) -> i64 {
        let refunds = self.refunds_through(today);
        let mut paid = HashMap::new();
        for t in self
            .tx
            .iter()
            .filter(|t| t.kind == "expense" && t.date <= today)
        {
            for part in t.net_parts(refunds.get(t.id.as_str()).copied().unwrap_or_default()) {
                if part.item == "loan" || part.item.starts_with("loan@") {
                    *paid.entry((ym(t.date), part.item)).or_insert(0i64) += part.amount;
                }
            }
        }
        let mut months = HashSet::new();
        self.loan_payments
            .iter()
            .map(|p| {
                let m = ym(p.date);
                let id = if months.insert(m.clone()) {
                    "loan".into()
                } else {
                    format!("loan@{}", p.date)
                };
                p.amount
                    .min(paid.get(&(m, id)).copied().unwrap_or_default())
            })
            .sum()
    }

    pub fn freshness(&self) -> u64 {
        if self.preferences.freshness == 0 {
            7
        } else {
            self.preferences.freshness as u64
        }
    }

    pub fn validate_extra(&self) -> Result<()> {
        if self.preferences.freshness > 365 || self.loan_payments.len() > 1200 {
            return Err("Проверьте срок актуальности и график");
        }
        let mut dates = BTreeSet::new();
        if self.loan_rate_bps.is_some_and(|rate| rate > 100_000) {
            return Err("Проверьте годовую ставку");
        }
        if let Some(monthly) = self.loan_monthly {
            let mut left = self.debt.unwrap_or_default();
            let start = self
                .loan_payments
                .first()
                .ok_or("Укажите первый взнос")?
                .date;
            if !(1..=MAX).contains(&monthly) || !(1..=MAX).contains(&left) {
                return Err("Укажите остаток с процентами и ежемесячный платёж");
            }
            for (index, p) in self.loan_payments.iter().enumerate() {
                if p.amount != monthly.min(left)
                    || start.checked_add_months(Months::new(index as u32)) != Some(p.date)
                {
                    return Err("Проверьте расчёт ежемесячных взносов");
                }
                left -= p.amount;
            }
            if left != 0 {
                return Err("Сумма взносов не совпадает с остатком долга");
            }
        }
        for p in &self.loan_payments {
            if !(1..=MAX).contains(&p.amount)
                || !(1900..=2199).contains(&p.date.year())
                || !dates.insert(p.date)
            {
                return Err("Проверьте даты и суммы взносов");
            }
        }
        for i in &self.schedules.items {
            if !matches!(i.frequency.as_str(), "" | "monthly" | "weekly" | "daily")
                || i.interval > 365
                || i.dates.len() > 1200
                || (!i.start.is_empty() && first(&i.start).is_err())
                || (!i.end.is_empty() && (first(&i.end).is_err() || i.end < i.start))
                || i.dates.iter().collect::<BTreeSet<_>>().len() != i.dates.len()
                || ((i.interval > 1 || matches!(i.frequency.as_str(), "weekly" | "daily"))
                    && i.date.is_none())
            {
                return Err("Для повторения укажите первую дату и уникальные даты экземпляров");
            }
        }
        if self
            .rules
            .iter()
            .any(|r| r.name.trim().is_empty() || r.category.trim().is_empty())
        {
            return Err("Заполните условие правила и категорию");
        }
        Ok(())
    }

    pub fn schedule_for(&self, d: Date) -> Result<Plan> {
        let m = ym(d);
        let mut p = self.schedules.instantiate(d);
        if !self.loan_payments.is_empty() {
            p.items.retain(|i| i.id != "loan");
            for (n, entry) in self
                .loan_payments
                .iter()
                .filter(|v| ym(v.date) == m)
                .enumerate()
            {
                let mut i = self
                    .schedules
                    .items
                    .iter()
                    .find(|i| i.id == "loan")
                    .cloned()
                    .unwrap_or_else(|| Item {
                        kind: "bill".into(),
                        name: "Автокредит".into(),
                        ..Default::default()
                    });
                i.id = if n == 0 {
                    "loan".into()
                } else {
                    format!("loan@{}", entry.date)
                };
                i.amount = entry.amount;
                i.date = Some(entry.date);
                i.status.clear();
                p.items.push(i)
            }
        }
        if !self.loan_end.is_empty() {
            if m > self.loan_end {
                p.items
                    .retain(|i| i.id != "loan" && !i.id.starts_with("loan@"));
                if self.raised {
                    p.target = 6000000
                }
            } else if m == self.loan_end
                && self.loan_payments.is_empty()
                && let Some(last) = self.last_payment
                && let Some(i) = p.items.iter_mut().find(|i| i.id == "loan")
            {
                i.amount = last
            }
        }
        if p.items.len() > 1000 {
            return Err("Слишком много платежей за месяц");
        }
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
        Ok(p)
    }

    pub fn rule_for(&self, account: &str, kind: &str, name: &str) -> Option<&Rule> {
        let name = name.to_lowercase();
        self.rules
            .iter()
            .filter(|r| {
                !r.disabled
                    && (r.account.is_empty() || r.account == account)
                    && (r.kind.is_empty() || r.kind == kind)
                    && !self.preferences.archived.contains(&r.category)
                    && if r.exact {
                        name == r.name.to_lowercase()
                    } else {
                        name.contains(&r.name.to_lowercase())
                    }
            })
            .min_by_key(|r| r.priority)
    }

    pub fn recategorize(&self) -> Vec<Value> {
        self.tx
            .iter()
            .filter(|tx| {
                !tx.manual
                    && !tx.batch.is_empty()
                    && tx.parts.is_empty()
                    && tx.kind == "expense"
                    && !self.plans.get(&ym(tx.date)).is_some_and(|plan| plan.closed)
            })
            .filter_map(|tx| {
                let rule = self.rule_for(&tx.account, &tx.kind, &tx.name)?;
                (rule.category != tx.category).then(|| {
                    json!({
                        "id": tx.id, "date": tx.date, "name": tx.name,
                        "before": tx.category, "category": rule.category, "amount": tx.amount
                    })
                })
            })
            .collect()
    }

    pub fn alerts(&self, m: &str, today: Date, d: &Value) -> Vec<String> {
        let mut a = vec![];
        if d["incomplete"] == true {
            a.push("Проверьте даты платежей и сверку счетов".into())
        }
        if d["free"].as_i64().is_some_and(|v| v < 0)
            && d["forecast"].as_i64().is_some_and(|v| v >= 0)
        {
            a.push("На лимиты категорий не хватает денег".into())
        }
        if d["unassigned"].as_i64().is_some_and(|n| n != 0) {
            a.push("Сверьте резерв и суммы, распределённые по целям".into())
        }
        if d["partial_month"] == true {
            a.push("Неполный месяц · учтены только записанные операции".into())
        }
        if !d["shortage"].is_null() {
            a.push("В прогнозе есть день с нехваткой средств".into())
        }
        for i in d["items"]
            .as_array()
            .into_iter()
            .flatten()
            .filter(|i| i["kind"] == "income" && i["overdue"] == true)
        {
            a.push(format!(
                "Поступление исключено до подтверждения · {}",
                i["name"].as_str().unwrap_or("")
            ));
        }
        for i in d["items"]
            .as_array()
            .into_iter()
            .flatten()
            .filter(|i| i["left"].as_i64().unwrap_or(0) > 0)
        {
            let name = i["name"].as_str().unwrap_or("");
            if i["kind"] == "income" && i["date"] == json!(today + Days::new(1)) {
                a.push(format!("Завтра · {name}"))
            }
            if i["overdue"] == true {
                a.push(format!("Проверьте оплату · {name}"))
            }
        }
        for c in d["categories"].as_array().into_iter().flatten() {
            if c["over"].as_i64().unwrap_or(0) > 0 {
                a.push(format!(
                    "Превышен лимит · {}",
                    c["name"].as_str().unwrap_or("")
                ))
            }
        }
        for c in &self.preferences.warn {
            if d["spent"][c].as_i64().unwrap_or(0) > 0 {
                a.push(format!("В этом месяце была покупка · {c}"))
            }
        }
        if m == ym(today) {
            for account in &self.accounts {
                if account
                    .checked
                    .is_none_or(|date| date < today - Days::new(self.freshness()))
                {
                    a.push(format!("Обновите данные · {}", account.name))
                }
            }
        }
        a
    }

    pub fn route(&mut self, mut lines: Vec<Item>, route: &str) -> Result<()> {
        if lines.is_empty() || lines.len() > 100 {
            return Err("Добавьте от одной до ста строк");
        }
        let mut months = BTreeSet::new();
        for item in &mut lines {
            let date = item.date.ok_or("Укажите дату каждой строки")?;
            item.route = route.into();
            item.kind = "event".into();
            if let Some(t) = &item.trip {
                item.amount = t.cost()?
            }
            let m = ym(date);
            let mut p = self.plan(&m)?;
            if p.closed {
                return Err("Месяц закрыт");
            }
            if p.items.iter().any(|x| x.id == item.id) {
                return Err("Повтор строки");
            }
            p.items.push(item.clone());
            months.insert(m.clone());
            self.plans.insert(m, p);
        }
        self.validate()
    }

    pub fn rule_categories(&self) -> BTreeSet<String> {
        let mut all: BTreeSet<_> = [
            "Продукты",
            "Топливо",
            "Парковки",
            "Быт",
            "Одежда",
            "Лекарства",
            "Машина",
            "Развлечения",
            "Табак",
            "Фастфуд и доставка",
            "Штрафы",
            "Прочее",
        ]
        .into_iter()
        .map(String::from)
        .collect();
        all.extend(self.preferences.categories.iter().cloned());
        all.extend(self.schedules.limits.keys().cloned());
        all.extend(self.rules.iter().map(|r| r.category.clone()));
        all.extend(
            self.tx
                .iter()
                .filter(|t| t.kind == "expense")
                .flat_map(Tx::splits)
                .map(|a| a.category)
                .filter(|c| !c.is_empty()),
        );
        all
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn repeat_dates() {
        let month = first("2026-12").unwrap();
        let mut i = Item {
            id: "rent".into(),
            date: Some(month),
            interval: 2,
            frequency: "weekly".into(),
            ..Default::default()
        };
        let dates = |m| {
            i.instances(m)
                .into_iter()
                .map(|r| r.date.unwrap().day())
                .collect::<Vec<_>>()
        };
        assert_eq!(dates(month), vec![1, 15, 29]);
        assert_eq!(dates(first("2027-01").unwrap()), vec![12, 26]);
        i.dates = vec![month + Days::new(3), month + Days::new(38)];
        assert_eq!(i.instances(month).len(), 1);
        i.dates.clear();
        i.interval = 1;
        i.date = Some(month + Days::new(30));
        i.frequency = "monthly".into();
        assert_eq!(
            i.instances(first("2027-02").unwrap())[0]
                .date
                .unwrap()
                .day(),
            28
        );
    }
}
