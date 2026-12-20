use super::*;

pub(super) fn is_preview(path: &str) -> bool {
    path.starts_with("imports/") && path.ends_with("/preview")
        || matches!(
            path,
            "setup/preview"
                | "reconcile/preview"
                | "loan-payment/preview"
                | "reserve-expense/preview"
                | "budget/preview"
                | "scenarios/preview"
                | "routes/preview"
                | "rules/preview"
        )
}

// A retry must recover the committed receipt even if the budget has since changed.
pub(super) async fn replay(
    db: &mut Db<'_>,
    path: &str,
    key: &str,
    digest: &str,
) -> R<Option<Receipt>> {
    if key.is_empty()
        && (matches!(
            path,
            "undo" | "transactions" | "loan-payment" | "reserve-expense"
        ) || path.ends_with("/apply"))
    {
        return Err(Error::new(422, "Нужен ключ операции").at("Idempotency-Key"));
    }
    if !key.is_empty()
        && let Some((prev, n)) =
            sqlx::query_as::<_, (String, i64)>("select digest,version from audit where key=$1")
                .bind(key)
                .fetch_optional(&mut **db)
                .await?
    {
        if prev != digest {
            return Err(CONFLICT.at("Idempotency-Key"));
        }
        return Ok(Some(Receipt { version: n }));
    }
    Ok(None)
}

pub(super) async fn validate(
    db: &mut Db<'_>,
    parts: &[&str],
    method: &Method,
    m: &str,
    v: &Value,
    version: i64,
) -> R<()> {
    if v["version"].as_i64().is_none_or(|n| n < 0) {
        return Err(Error::new(422, "Укажите версию данных").at("version"));
    }
    if matches!(
        parts,
        ["setup"]
            | ["undo"]
            | ["setup", "preview"]
            | ["budget", "preview"]
            | ["reconcile"]
            | ["reconcile", "preview"]
            | ["loan-payment" | "reserve-expense"]
            | ["loan-payment" | "reserve-expense", "preview"]
            | ["transactions"]
            | ["transactions", _]
            | ["imports", _, "apply" | "undo" | "preview"]
            | ["plans", _, "close" | "reopen"]
    ) && !v["data"].is_object()
    {
        return Err(Error::new(422, "Проверьте данные операции").at("data"));
    }
    if v["version"] != version
        && !(method == Method::PATCH
            && history::matches(db, parts, m, v["version"].as_i64().unwrap_or(-1), version).await?)
    {
        return Err(CONFLICT.at("version"));
    }
    Ok(())
}
