use super::*;

fn cookie(token: &str) -> String {
    format!(
        "catyq={token}; HttpOnly; SameSite=Strict; Path=/; Max-Age={}{}",
        if token.is_empty() { 0 } else { 86400 },
        if env::var("CATYQ_LOCAL").as_deref() == Ok("1") {
            ""
        } else {
            "; Secure"
        }
    )
}

async fn session(db: &SqlitePool, mobile: bool) -> R<Response> {
    let token = id();
    let refresh = id();
    sqlx::query("insert into sessions(token,refresh,expires) values($1,$2,unixepoch()+$3)")
        .bind(hash(&token))
        .bind(if mobile { Some(hash(&refresh)) } else { None })
        .bind(if mobile { 900i32 } else { 86400 })
        .execute(db)
        .await?;
    if mobile {
        Ok(Json(json!({"access":token,"refresh":refresh})).into_response())
    } else {
        Ok((
            [(header::SET_COOKIE, cookie(&token))],
            Json(json!({"ok":true})),
        )
            .into_response())
    }
}

pub async fn login(State(pool): State<SqlitePool>, h: HeaderMap, body: Bytes) -> R<Response> {
    check_header(&h)?;
    let v: Value = serde_json::from_slice(&body)?;
    let attempts: i64 = sqlx::query_scalar(
        "insert into attempts(bucket) values(unixepoch()/60)
         on conflict(bucket) do update set n=attempts.n+1 returning n",
    )
    .fetch_one(&pool)
    .await?;
    if attempts > 10 {
        return Err(Error::new(429, "Повторите вход через минуту"));
    }
    let pw = value(&v, "password").to_owned();
    let stored: String = sqlx::query_scalar("select password from owner")
        .fetch_one(&pool)
        .await?;
    if !tokio::task::spawn_blocking(move || {
        PasswordHash::new(&stored)
            .is_ok_and(|s| Argon2::default().verify_password(pw.as_bytes(), &s).is_ok())
    })
    .await
    .unwrap_or(false)
    {
        return Err(Error::new(401, "Неверный пароль"));
    }
    session(&pool, v["mobile"] == true).await
}

pub async fn refresh(State(pool): State<SqlitePool>, h: HeaderMap, body: Bytes) -> R<Response> {
    check_header(&h)?;
    let v: Value = serde_json::from_slice(&body)?;
    if sqlx::query("delete from sessions where refresh=$1 and created>unixepoch()-2592000")
        .bind(hash(value(&v, "refresh")))
        .execute(&pool)
        .await?
        .rows_affected()
        == 0
    {
        return Err(LOGIN);
    }
    session(&pool, true).await
}

pub fn check_header(h: &HeaderMap) -> R<()> {
    if hdr(h, "x-catyq") != "1" {
        return Err(Error::new(403, "Неверный запрос").at("X-Catyq"));
    }
    Ok(())
}

pub async fn require(pool: &SqlitePool, h: &HeaderMap) -> R<String> {
    let token = hash(
        hdr(h, "authorization")
            .strip_prefix("Bearer ")
            .or_else(|| {
                hdr(h, "cookie")
                    .split(';')
                    .find_map(|s| s.trim().strip_prefix("catyq="))
            })
            .unwrap_or(""),
    );
    if !sqlx::query_scalar::<_, bool>(
        "select exists(select 1 from sessions where token=$1 and expires>unixepoch())",
    )
    .bind(&token)
    .fetch_one(pool)
    .await?
    {
        return Err(LOGIN);
    }

    Ok(token)
}

pub async fn logout(pool: &SqlitePool, token: String, all: bool) -> R<Response> {
    sqlx::query("delete from sessions where token=$1 or $2")
        .bind(token)
        .bind(all)
        .execute(pool)
        .await?;
    Ok(([(header::SET_COOKIE, cookie(""))], Json(json!({}))).into_response())
}
