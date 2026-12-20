use super::*;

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

impl Book {
    pub fn plan(&self, m: &str) -> Result<Plan> {
        let d = first(m)?;
        if let Some(p) = self.plans.get(m) {
            return Ok(p.clone());
        }
        self.schedule_for(d)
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
}
