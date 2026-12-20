use super::*;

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
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub from_reserve: bool,
    pub after_check: Option<bool>,
    pub note: String,
    pub goal: String,
    pub funded: i64,
}

impl Tx {
    // A refund is allocated in receipt order. In each part, restore free
    // spending before returning any remainder to the funded goal.
    pub(super) fn net_parts(&self, mut returned: i64) -> Vec<Part> {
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
    #[serde(skip_serializing_if = "Option::is_none")]
    pub loan_monthly: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub loan_rate_bps: Option<u32>,
    pub profiles: Map<String, Value>,
    pub accounts: Vec<Account>,
    pub plans: Map<String, Plan>,
    pub schedules: Plan,
    pub goals: Vec<Goal>,
    pub rules: Vec<Rule>,
    pub zone: String,
    pub partial: bool,
    pub reserve: i64,
    #[serde(skip_serializing_if = "String::is_empty")]
    pub reserve_account: String,
    pub start: Date,
    pub loan_end: String,
    pub raised: bool,
    pub debt: Option<i64>,
    pub last_payment: Option<i64>,
    #[serde(skip)]
    pub tx: Vec<Tx>,
}

impl Book {
    pub(super) fn refunds_through(&self, end: Date) -> HashMap<&str, i64> {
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

    pub fn spent_goal(&self, id: &str) -> i64 {
        let refunds = self.refunds_through(Date::MAX);
        self.tx
            .iter()
            .flat_map(|t| t.net_parts(refunds.get(t.id.as_str()).copied().unwrap_or_default()))
            .filter(|a| a.goal == id)
            .map(|a| a.funded)
            .sum()
    }
}
