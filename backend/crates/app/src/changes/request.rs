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

pub(super) async fn read(pool: SqlitePool, path: &str, q: &HashMap<String, String>) -> R<Response> {
    if let Some(job) = path.strip_prefix("imports/") {
        return Ok(Json(imports::status(&pool, job).await?).into_response());
    }
    if let Some(key) = path.strip_prefix("requests/") {
        let version: Option<i64> = sqlx::query_scalar("select version from audit where key=$1")
            .bind(key)
            .fetch_optional(&pool)
            .await?;
        return Ok(Json(RequestStatus { version }).into_response());
    }
    if path == "history/balances" {
        return Ok(Json(balance_history::list(&pool, q).await?).into_response());
    }
    if path == "history" {
        return Ok(Json(history::list(&pool, q).await?).into_response());
    }

    dashboard::read(pool, path, q).await
}

pub(super) fn digest(path: &str, month: Option<&String>, body: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(path.as_bytes());
    hasher.update(month.map_or("", String::as_str).as_bytes());
    hasher.update(body);
    format!("{:x}", hasher.finalize())
}

pub(super) struct Update<'a> {
    pub method: &'a Method,
    pub id: Option<&'a str>,
    pub preview: bool,
}

impl Update<'_> {
    pub fn upsert<T>(&self, records: &mut Vec<T>, record: T, id: fn(&T) -> &str) -> R<()> {
        if self.method == Method::PATCH && self.id != Some(id(&record)) {
            return Err(CONFLICT);
        }
        let existing = records.iter_mut().find(|row| id(row) == id(&record));
        match existing {
            Some(_) if self.method == Method::POST && !self.preview => return Err(CONFLICT),
            Some(row) => *row = record,
            None if self.method == Method::PATCH => return Err("Запись не найдена".into()),
            None => records.push(record),
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn patch_requires_the_requested_record_and_an_existing_id() {
        let mut records = vec![("a", 1)];
        let patch = Update {
            method: &Method::PATCH,
            id: Some("a"),
            preview: false,
        };
        let missing = Update {
            id: Some("b"),
            ..patch
        };

        assert!(
            patch
                .upsert(&mut records, ("b", 2), |entry| entry.0)
                .is_err()
        );
        assert!(
            missing
                .upsert(&mut records, ("b", 2), |entry| entry.0)
                .is_err()
        );
        assert_eq!(records, [("a", 1)]);
        assert!(
            patch
                .upsert(&mut records, ("a", 2), |entry| entry.0)
                .is_ok()
        );
        assert_eq!(records, [("a", 2)]);
    }

    #[test]
    fn post_cannot_overwrite_a_record_outside_preview() {
        let mut records = Vec::new();
        let create = Update {
            method: &Method::POST,
            id: None,
            preview: false,
        };
        let preview = Update {
            preview: true,
            ..create
        };

        assert!(
            create
                .upsert(&mut records, ("a", 1), |entry| entry.0)
                .is_ok()
        );
        assert!(
            create
                .upsert(&mut records, ("a", 2), |entry| entry.0)
                .is_err()
        );
        assert_eq!(records, [("a", 1)]);
        assert!(
            preview
                .upsert(&mut records, ("a", 2), |entry| entry.0)
                .is_ok()
        );
        assert_eq!(records, [("a", 2)]);
    }
}
