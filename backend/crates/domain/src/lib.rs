#![recursion_limit = "256"]
use chrono::{Datelike, Days, Months, NaiveDate as Date};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::collections::{BTreeMap as Map, HashMap, HashSet};

mod budget;
mod comparison;
mod daily;
mod dashboard;
mod features;
mod ledger;
mod mascot;
mod planning;
mod validation;

use daily::DayBudget;

pub use budget::*;
pub use features::*;
pub use ledger::*;
pub use planning::*;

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
