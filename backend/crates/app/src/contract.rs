//! Wire types for the dashboard's write and retry flow.
use super::{Book, MAX, R, value};
use axum::{
    Json,
    http::{Method, StatusCode, header},
    response::{IntoResponse, Response},
};
use chrono::{Datelike, NaiveDate};
use serde::Serialize;
use serde_json::Value;

#[derive(Serialize)]
pub(crate) struct Receipt {
    pub version: i64,
}

// A null version means the server has no committed write for this key yet.
#[derive(Serialize)]
pub(crate) struct RequestStatus {
    pub version: Option<i64>,
}

#[derive(Serialize)]
pub(crate) struct Error {
    code: u16,
    field: &'static str,
    pub message: &'static str,
}

impl Error {
    pub const fn new(code: u16, message: &'static str) -> Self {
        Self {
            code,
            field: "",
            message,
        }
    }

    pub const fn at(self, field: &'static str) -> Self {
        Self { field, ..self }
    }
}

impl From<&'static str> for Error {
    fn from(s: &'static str) -> Self {
        Self::new(422, s)
    }
}

impl From<sqlx::Error> for Error {
    fn from(_: sqlx::Error) -> Self {
        Self::new(500, "Ошибка базы данных")
    }
}

impl From<serde_json::Error> for Error {
    fn from(_: serde_json::Error) -> Self {
        Self::new(422, "Проверьте поля и формат данных")
    }
}

impl IntoResponse for Error {
    fn into_response(self) -> Response {
        (StatusCode::from_u16(self.code).unwrap(), Json(self)).into_response()
    }
}

pub const LOGIN: Error = Error::new(401, "Войдите в Catyq");
pub const CONFLICT: Error = Error::new(
    409,
    "Данные изменились. Обновите страницу и проверьте изменения",
);

pub fn method_error(parts: &[&str], method: &Method) -> Option<Response> {
    let allow = match parts {
        ["dashboard"]
        | ["history", "balances"]
        | ["reports", "comparison" | "monthly.pdf"]
        | ["requests", _]
        | ["imports", _]
            if *method != Method::GET =>
        {
            "GET"
        }
        ["transactions"] if !matches!(*method, Method::GET | Method::POST) => "GET, POST",
        ["transactions", _] if !matches!(*method, Method::PATCH | Method::DELETE) => {
            "PATCH, DELETE"
        }
        ["undo"]
        | ["loan-payment" | "reserve-expense"]
        | ["loan-payment" | "reserve-expense", "preview"]
        | ["setup"]
        | ["setup", "preview"]
        | ["reconcile"]
        | ["reconcile", "preview"]
        | ["budget", "preview"]
        | ["imports"]
        | ["imports", _, "apply" | "undo" | "preview"]
        | ["plans", _, "close" | "reopen"]
            if *method != Method::POST =>
        {
            "POST"
        }
        _ => return None,
    };
    Some(
        (
            [(header::ALLOW, allow)],
            Error::new(405, "Метод недоступен"),
        )
            .into_response(),
    )
}

// Reject missing fields before serde defaults can turn them into a different transaction.
// Book::validate still enforces the full set of cross-record invariants before commit.
pub fn transaction_fields(data: &Value, book: &Book) -> R<()> {
    let invalid = |field, message| Error::new(422, message).at(field);
    let account = value(data, "account");
    if !book.accounts.iter().any(|a| a.id == account) {
        return Err(invalid("data.account", "Выберите существующий счёт"));
    }
    let raw = value(data, "date");
    if !raw
        .parse::<NaiveDate>()
        .is_ok_and(|d| (1900..=2200).contains(&d.year()) && d.to_string() == raw)
    {
        return Err(invalid("data.date", "Проверьте дату операции"));
    }
    let kind = value(data, "kind");
    if !matches!(
        kind,
        "expense" | "income" | "transfer" | "refund" | "unknown"
    ) {
        return Err(invalid("data.kind", "Выберите вид операции"));
    }
    let valid = data["amount"].as_i64().is_some_and(|n| {
        n != 0
            && n.unsigned_abs() <= MAX as u64
            && match kind {
                "expense" => n < 0,
                "transfer" => true,
                _ => n > 0,
            }
    });
    if !valid {
        return Err(invalid("data.amount", "Проверьте сумму и вид операции"));
    }
    Ok(())
}
