use super::*;

pub async fn list_or_create(
    State(pool): State<SqlitePool>,
    Query(q): Query<HashMap<String, String>>,
    method: Method,
    h: HeaderMap,
    body: Bytes,
) -> R<Response> {
    if let Some(response) = contract::method_error(&["transactions"], &method) {
        return Ok(response);
    }
    if method == Method::GET {
        auth::require(&pool, &h).await?;
        return Ok(Json(persistence::page(&pool, &q).await?).into_response());
    }
    changes::execute(pool, "transactions".into(), q, method, h, body).await
}

pub async fn edit(
    State(pool): State<SqlitePool>,
    Path(id): Path<String>,
    Query(q): Query<HashMap<String, String>>,
    method: Method,
    h: HeaderMap,
    body: Bytes,
) -> R<Response> {
    if id.contains('/') {
        return Err(Error::new(422, "Неверный идентификатор"));
    }
    changes::execute(pool, format!("transactions/{id}"), q, method, h, body).await
}

pub fn apply(b: &mut Book, method: Method, parts: &[&str], mut data: Value) -> R<()> {
    if method == Method::DELETE {
        if parts.get(1).copied() != Some(value(&data, "id")) {
            return Err(CONFLICT);
        }
        b.tx.retain(|t| t.id != value(&data, "id"))
    } else {
        contract::transaction_fields(&data, b)?;
        data["name"] = json!(catyq_import::clean(value(&data, "name")));
        data["manual"] = json!(true);
        data["note"] = json!(catyq_import::clean(value(&data, "note")));
        if data["kind"] == "refund"
            && let Some(o) = b.tx.iter().find(|t| t.id == value(&data, "original"))
        {
            data["category"] = json!(o.category)
        }
        if let Some(t) = b.tx.iter().find(|t| t.id == value(&data, "id")) {
            data["batch"] = json!(t.batch);
            data["external"] = json!(t.external)
        } else {
            data["batch"] = json!("")
        }

        let record: Tx = from_value(data)?;
        if method == Method::PATCH && parts.get(1).copied() != Some(record.id.as_str()) {
            return Err(CONFLICT);
        }
        match b.tx.iter_mut().find(|t| t.id == record.id) {
            Some(_) if method == Method::POST => return Err(CONFLICT),
            Some(t) => *t = record,
            None if method == Method::PATCH => return Err("Запись не найдена".into()),
            None => b.tx.push(record),
        }
    }
    Ok(())
}
