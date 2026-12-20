use super::*;

fn valid_amount(amount: i64) -> bool {
    (0..=MAX).contains(&amount)
}

impl Book {
    pub fn validate(&self) -> Result<()> {
        self.validate_extra()?;
        // Bounded cardinalities keep all sums below i64 and the JSON safe integer limit.
        if !valid_amount(self.reserve) {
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
        if !self.reserve_account.is_empty()
            && !self
                .accounts
                .iter()
                .any(|a| a.id == self.reserve_account && a.kind == "saving")
        {
            return Err("Для резерва выберите накопительный счёт");
        }
        if !self.loan_end.is_empty() {
            first(&self.loan_end)?;
        }
        if self.last_payment.is_some_and(|v| !valid_amount(v))
            || self.debt.is_some_and(|v| !valid_amount(v))
        {
            return Err("Проверьте кредит");
        }

        self.validate_plans(&accounts)?;
        let used = self.validate_transactions(&accounts)?;
        self.validate_allocations(used)
    }

    fn validate_plans(&self, accounts: &HashSet<&String>) -> Result<()> {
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
                || !valid_amount(p.target)
                || p.limits.values().any(|v| !valid_amount(*v))
                || p.limits_since.is_some_and(|d| ym(d) != m)
                || p.save_date.is_some_and(|d| ym(d) != m)
            {
                return Err("Проверьте лимиты и цель");
            }
            for i in &p.items {
                if i.id.is_empty()
                    || !ids.insert(&i.id)
                    || i.name.trim().is_empty()
                    || !valid_amount(i.amount)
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

        Ok(())
    }

    fn validate_transactions(&self, accounts: &HashSet<&String>) -> Result<HashMap<String, i64>> {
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
            if t.from_reserve
                && (t.kind != "expense"
                    || !t.item.is_empty()
                    || !t.parts.is_empty()
                    || t.funded != if t.goal.is_empty() { 0 } else { -t.amount })
            {
                return Err("Расход из резерва нельзя делить или связывать с платежом по плану");
            }
            if t.kind != "expense" && (!t.parts.is_empty() || t.funded != 0) {
                return Err("Разбивка доступна только для расходов");
            }
            let mut total = 0;
            for a in t.splits() {
                if !valid_amount(a.amount) || !(0..=a.amount).contains(&a.funded) {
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

        Ok(used)
    }

    fn validate_allocations(&self, mut used: HashMap<String, i64>) -> Result<()> {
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
            if !valid_amount(g.amount)
                || !valid_amount(g.allocated)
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
}
