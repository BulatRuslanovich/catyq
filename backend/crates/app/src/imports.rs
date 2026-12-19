use super::*;
use std::io::{Read, Write};
pub fn worker() {
    #[cfg(target_os = "linux")]
    unsafe {
        // The parser requires neither network sockets nor new executables.
        let mut filter = vec![libc::sock_filter {
            code: 0x20,
            jt: 0,
            jf: 0,
            k: 0,
        }];
        for syscall in [
            libc::SYS_socket,
            libc::SYS_connect,
            libc::SYS_execve,
            libc::SYS_execveat,
            libc::SYS_io_uring_setup,
            libc::SYS_ptrace,
        ] {
            filter.push(libc::sock_filter {
                code: 0x15,
                jt: 0,
                jf: 1,
                k: syscall as u32,
            });
            filter.push(libc::sock_filter {
                code: 0x06,
                jt: 0,
                jf: 0,
                k: 0x00050001,
            });
        }
        filter.push(libc::sock_filter {
            code: 0x06,
            jt: 0,
            jf: 0,
            k: 0x7fff0000,
        });
        let program = libc::sock_fprog {
            len: filter.len() as u16,
            filter: filter.as_mut_ptr(),
        };
        if libc::prctl(libc::PR_SET_NO_NEW_PRIVS, 1, 0, 0, 0) != 0
            || libc::prctl(libc::PR_SET_SECCOMP, 2, &program) != 0
        {
            std::process::exit(1)
        }
        let limit = libc::rlimit {
            rlim_cur: 768 * 1024 * 1024,
            rlim_max: 768 * 1024 * 1024,
        };
        if libc::setrlimit(libc::RLIMIT_AS, &limit) != 0 {
            std::process::exit(1)
        }
    }
    let mut buf = vec![];
    std::io::stdin().read_to_end(&mut buf).unwrap();
    let i = buf.iter().position(|v| *v == 10).unwrap();
    let p: Profile = serde_json::from_slice(&buf[..i]).unwrap();
    let result = catyq_import::parse(&buf[i + 1..], &p);
    std::io::stdout()
        .write_all(&serde_json::to_vec(&result).unwrap())
        .unwrap();
}
// Candidates are already grouped by account, transaction day and signed amount.
// Consume each one once. A match always needs an explicit decision before apply.
fn match_candidate<'a>(list: &mut Vec<&'a Tx>, r: &Row, pdf: bool) -> Option<&'a Tx> {
    let index = list
        .iter()
        .enumerate()
        .filter_map(|(i, t)| {
            let rank = if t.batch.is_empty() {
                3
            } else if !r.external.is_empty() && !t.external.is_empty() {
                return None;
            } else if r.name == t.name && r.time == t.time {
                0
            } else if pdf
                && r.posted.is_some()
                && r.posted == t.posted
                && (r.time.is_empty() || t.time.is_empty() || r.time == t.time)
            {
                if r.name == t.name { 1 } else { 2 }
            } else {
                return None;
            };
            Some((rank, i))
        })
        .min()?
        .1;
    Some(list.remove(index))
}

#[test]
fn monthly_overlap_requires_review_and_preserves_multiplicity() {
    let date = chrono::NaiveDate::from_ymd_opt(2026, 1, 1).unwrap();
    let tx = Tx {
        date,
        posted: date.succ_opt(),
        batch: "first".into(),
        time: "11:20".into(),
        name: "Store".into(),
        amount: -10,
        ..Tx::default()
    };
    let other = Tx {
        name: "Other".into(),
        ..tx.clone()
    };
    let mut row = Row {
        date,
        posted: tx.posted,
        time: String::new(),
        name: tx.name.clone(),
        amount: -10,
        external: String::new(),
        headers: vec![],
        page: 1,
        line: 1,
    };
    let mut list = vec![&other, &tx];
    assert!(match_candidate(&mut list, &row, false).is_none());
    assert_eq!(match_candidate(&mut list, &row, true), Some(&tx));
    row.time = "11:21".into();
    assert!(match_candidate(&mut list, &row, true).is_none());
    row.time.clear();
    row.posted = Some(date);
    assert!(match_candidate(&mut list, &row, true).is_none());
    row.posted = tx.posted;
    assert_eq!(match_candidate(&mut list, &row, true), Some(&other));
    assert!(match_candidate(&mut list, &row, true).is_none());
}
#[test]
#[ignore = "Two local PDFs with the same account and a fully overlapping monthly period"]
fn check_local_statement_overlap() {
    fn parse_file(key: &str) -> Vec<Row> {
        let pdf = std::fs::read(std::env::var_os(key).expect("PDF path")).unwrap();
        catyq_import::parse(&pdf, &Profile::default()).unwrap()
    }
    let full = parse_file("CATYQ_TEST_CERTIFICATE");
    let monthly = parse_file("CATYQ_TEST_MONTHLY");
    for (old, new) in [(&full, &monthly), (&monthly, &full)] {
        let existing: Vec<Tx> = old
            .iter()
            .map(|r| Tx {
                date: r.date,
                posted: r.posted,
                amount: r.amount,
                time: r.time.clone(),
                name: r.name.clone(),
                batch: "prior".into(),
                ..Tx::default()
            })
            .collect();
        let mut groups = HashMap::new();
        for t in &existing {
            groups
                .entry((t.date, t.amount))
                .or_insert_with(Vec::new)
                .push(t);
        }
        let count = new
            .iter()
            .filter(|r| {
                groups
                    .get_mut(&(r.date, r.amount))
                    .and_then(|list| match_candidate(list, r, true))
                    .is_some()
            })
            .count();
        assert_eq!(count, monthly.len());
    }
}

async fn preview(
    pool: &SqlitePool,
    b: Book,
    q: &HashMap<String, String>,
    body: Bytes,
    version: i64,
) -> R<Value> {
    let account = q.get("account").ok_or("Выберите счёт")?;
    if !b.accounts.iter().any(|a| &a.id == account) {
        return Err("Нет счёта".into());
    }
    let is_pdf = body.starts_with(b"%PDF-");
    let file = hash(&body);
    if let Some(data) = sqlx::query_scalar::<_, Value>(
        "select data from batches where account=$1 and file=$2 and applied",
    )
    .bind(account)
    .bind(&file)
    .fetch_optional(pool)
    .await?
    {
        return Ok(data);
    }
    let p: Profile = serde_json::from_str(q.get("profile").map(String::as_str).unwrap_or("{}"))?;
    let fail = || Error::new(422, "Не удалось разобрать файл. Попробуйте CSV");
    #[cfg(not(windows))]
    let mut cmd = {
        let mut c = tokio::process::Command::new(env::current_exe().map_err(|_| fail())?);
        c.arg("parse");
        c
    };
    #[cfg(windows)]
    let mut cmd = {
        let mut c = tokio::process::Command::new("node.exe");
        let path = env::var_os("CATYQ_READER")
            .map(std::path::PathBuf::from)
            .unwrap_or_else(|| {
                std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR"))
                    .join("../../target/wasm32-wasip1/release/statement-reader.wasm")
            });
        c.args(["--no-warnings", "-e", include_str!("reader.cjs")])
            .arg(path);
        c
    };
    cmd.env_clear();
    // Node on Windows needs SystemRoot to initialize. Keep app secrets and
    // NODE_OPTIONS out of the reader process. The WASI environment stays empty.
    #[cfg(windows)]
    cmd.env("SystemRoot", env::var_os("SystemRoot").ok_or_else(fail)?);
    let mut child = cmd
        .kill_on_drop(true)
        .stdin(std::process::Stdio::piped())
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::null())
        .spawn()
        .map_err(|_| fail())?;
    let mut input = child.stdin.take().unwrap();
    input
        .write_all(&serde_json::to_vec(&p)?)
        .await
        .map_err(|_| fail())?;
    input.write_all(b"\n").await.map_err(|_| fail())?;
    input.write_all(&body).await.map_err(|_| fail())?;
    drop(input);
    let out = tokio::time::timeout(Duration::from_secs(30), child.wait_with_output())
        .await
        .map_err(|_| fail())?
        .map_err(|_| fail())?;
    let parsed: std::result::Result<Vec<Row>, String> =
        serde_json::from_slice(&out.stdout).map_err(|_| fail())?;
    let mut rows = match parsed {
        Ok(r) => r,
        Err(s) => {
            return Ok(json!({"message":s,"code":422,"field":"file"}));
        }
    };
    let signature = if is_pdf {
        String::new()
    } else {
        let headers = std::mem::take(&mut rows.first_mut().ok_or("Нет строк")?.headers);
        hash(serde_json::to_vec(&headers)?)
    };
    let (inc, out) = catyq_import::totals(&rows);
    let batch = id();
    let mut result = vec![];
    let mut seen = HashSet::new();
    let mut candidates = HashMap::new();
    for t in b.tx.iter().filter(|t| &t.account == account) {
        if !t.external.is_empty() {
            seen.insert(t.external.clone());
        }
        candidates
            .entry((t.date, t.amount))
            .or_insert_with(Vec::new)
            .push(t)
    }
    let mut by_amount = HashMap::new();
    for t in b.tx.iter().filter(|t| {
        &t.account != account
            && t.original.is_empty()
            && t.item.is_empty()
            && t.parts.is_empty()
            && t.goal.is_empty()
            && t.peer.is_empty()
            && !b.plans.get(&ym(t.date)).is_some_and(|p| p.closed)
    }) {
        by_amount
            .entry((t.amount, t.date))
            .or_insert_with(Vec::new)
            .push(t);
    }
    let mut scheduled = HashMap::new();
    for (m, plan) in &b.plans {
        if plan.closed {
            continue;
        }
        for item in plan.items.iter().filter(|i| {
            i.account == *account
                && i.date.is_some()
                && !i.merchant.trim().is_empty()
                && !i.inactive()
                && !b.is_final(m, i)
        }) {
            let due = item.amount - b.payment(m, item).0;
            if due > 0 {
                scheduled
                    .entry((
                        item.date.unwrap(),
                        if item.kind == "income" { due } else { -due },
                        item.merchant.trim().to_lowercase(),
                    ))
                    .or_insert_with(Vec::new)
                    .push(json!({"id":item.id,"name":item.name}));
            }
        }
    }
    let mut closed = std::collections::BTreeSet::new();
    let savings: Vec<_> = b
        .accounts
        .iter()
        .filter(|a| a.kind == "saving" && &a.id != account)
        .map(|a| &a.id)
        .collect();
    let card = b
        .accounts
        .iter()
        .any(|a| &a.id == account && a.kind == "card");
    for r in rows {
        let duplicate = !r.external.is_empty() && !seen.insert(r.external.clone());
        let candidate = if duplicate {
            None
        } else {
            candidates
                .get_mut(&(r.date, r.amount))
                .and_then(|list| match_candidate(list, &r, is_pdf))
        };
        let kind = if r.amount > 0 { "unknown" } else { "expense" };
        let rule = b.rule_for(account, kind, &r.name);
        let cat = rule
            .map(|r| r.category.as_str())
            .unwrap_or_else(|| catyq_import::category(&r.name));
        let cat = if b.preferences.archived.iter().any(|c| c == cat) {
            "Без категории"
        } else {
            cat
        };
        let mut t = json!(r);
        for (k, v) in [
            ("id", id()),
            ("kind", kind.into()),
            ("account", account.clone()),
            ("category", cat.into()),
            ("batch", batch.clone()),
        ] {
            t[k] = json!(v)
        }
        t["duplicate"] = json!(duplicate);
        t["candidate"] = json!(candidate.map(|t| &t.id));
        if let Some(existing) = candidate {
            t["existing_name"] = json!(existing.name);
            t["same_import"] = json!(
                !existing.batch.is_empty()
                    && existing.name == r.name
                    && existing.posted.is_some()
                    && existing.posted == r.posted
            );
        }
        if !duplicate {
            if b.plans.get(&ym(r.date)).is_some_and(|plan| plan.closed) {
                closed.insert(ym(r.date));
            } else if t["candidate"].is_null() {
                if let Some(matches) =
                    scheduled.get(&(r.date, r.amount, r.name.trim().to_lowercase()))
                {
                    t["matches"] = json!(matches);
                }
                let transfers: Vec<_> = (-3..=3)
                    .flat_map(|offset| {
                        by_amount
                            .get(&(-r.amount, r.date + chrono::Duration::days(offset)))
                            .into_iter()
                            .flatten()
                    })
                    .take(10)
                    .map(|v| json!({"id":v.id,"account":v.account,"name":v.name,"date":v.date}))
                    .collect();
                // A card-only statement can account for both sides. Prefer linking
                // an actual counter-entry if the other statement is already here.
                if card && r.amount > 0 && !savings.is_empty() {
                    let sources: Vec<_> = savings
                        .iter()
                        .filter(|id| !transfers.iter().any(|t| t["account"] == id.as_str()))
                        .collect();
                    if !sources.is_empty() {
                        t["sources"] = json!(sources);
                    }
                }
                if !transfers.is_empty() {
                    t["transfers"] = json!(transfers)
                }
            }
        }
        result.push(t)
    }
    let mut profile = json!(p);
    profile["signature"] = json!(signature);
    for k in ["total_in", "total_out"] {
        profile.as_object_mut().unwrap().remove(k);
    }
    let data = json!({"period":[result.iter().filter_map(|r|r["date"].as_str()).min(),result.iter().filter_map(|r|r["date"].as_str()).max()],"pdf":is_pdf,"profile":profile,"account":account,"closed":closed,"id":batch,"version":version,"verified":is_pdf || (p.total_in.is_some()&&p.total_out.is_some()),"income":inc,"out":out,"rows":result,"applied":false});
    sqlx::query("insert into batches(id,account,file,data) values($1,$2,$3,$4)")
        .bind(&batch)
        .bind(account)
        .bind(file)
        .bind(&data)
        .execute(pool)
        .await?;
    dashboard::invalidate();
    Ok(data)
}
pub async fn apply(
    db: &mut Db<'_>,
    b: &mut Book,
    batch: &str,
    action: &str,
    options: &Value,
    version: i64,
) -> R<()> {
    let mut data: Value = sqlx::query_scalar(
        "select data from batches where id=$1 and (applied or created>datetime('now','-1 day'))",
    )
    .bind(batch)
    .fetch_optional(&mut **db)
    .await?
    .ok_or("Пакет недоступен")?;
    if action == "apply" && data["applied"] == false {
        if data["version"] != version {
            return Err(CONFLICT);
        }
        for m in data["closed"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(Value::as_str)
        {
            if options["reopen"] != true {
                return Err("Сначала проверьте изменения закрытого месяца".into());
            }
            b.plans.get_mut(m).ok_or(CONFLICT)?.closed = false;
        }
        if !data["pdf"].as_bool().unwrap_or(false) && data["profile"].is_object() {
            let name = value(options, "profile_name").trim();
            if name.chars().count() > 50 {
                return Err("Слишком длинное имя профиля".into());
            }
            let key = format!(
                "{}:{}",
                value(&data, "account"),
                if name.is_empty() {
                    "Основной"
                } else {
                    name
                }
            );
            let key = if b
                .profiles
                .get(&key)
                .is_some_and(|p| p["signature"] != data["profile"]["signature"])
            {
                format!(
                    "{} · {}",
                    key,
                    value(&data["profile"], "signature")
                        .chars()
                        .take(8)
                        .collect::<String>()
                )
            } else {
                key
            };
            b.profiles.insert(key, data["profile"].clone());
        }
        let mut bound = HashSet::new();
        let mut added = vec![];
        let mut merged = vec![];
        for row in data["rows"].as_array().unwrap() {
            if row["duplicate"] == true {
                continue;
            }
            if !row["candidate"].is_null() {
                match options["decisions"][value(row, "id")].as_str() {
                    Some("skip") => {
                        let t =
                            b.tx.iter_mut()
                                .find(|t| t.id == value(row, "candidate"))
                                .ok_or(CONFLICT)?;
                        if t.batch.is_empty() && t.external.is_empty() {
                            let before = t.clone();
                            t.external = value(row, "external").to_string();
                            t.posted = from_value(row["posted"].clone())?;
                            t.time = value(row, "time").to_string();
                            merged.push(json!({"before":before,"after":t}));
                        }
                        continue;
                    }
                    Some("new") => {}
                    _ => return Err("Разберите совпадения".into()),
                }
            }
            let mut t: Tx = from_value(row.clone())?;
            if let Some(flag) = options["after_check"][&t.id].as_bool() {
                t.after_check = Some(flag);
            }
            let choice = value(&options["links"], &t.id);
            if !choice.is_empty() {
                if row["matches"]
                    .as_array()
                    .is_some_and(|list| list.iter().any(|i| i["id"] == choice))
                {
                    if !bound.insert((ym(t.date), choice)) {
                        return Err("Платёж уже выбран".into());
                    }
                    t.item = choice.into();
                    t.final_payment = options["final_payment"][&t.id] == true;
                    if t.amount > 0 {
                        t.kind = "income".into();
                        t.category = "Доход".into()
                    }
                } else if row["transfers"]
                    .as_array()
                    .is_some_and(|list| list.iter().any(|i| i["id"] == choice))
                {
                    let other =
                        b.tx.iter_mut()
                            .find(|x| x.id == choice && x.original.is_empty())
                            .ok_or(CONFLICT)?;
                    let before = other.clone();
                    other.kind = "transfer".into();
                    other.original = t.id.clone();
                    t.original = other.id.clone();
                    t.kind = "transfer".into();
                    merged.push(json!({"before":before,"after":other}));
                } else if let Some(source) = choice.strip_prefix("saving:")
                    && t.amount > 0
                    && row["sources"]
                        .as_array()
                        .is_some_and(|ids| ids.iter().any(|id| id == source))
                    && b.accounts
                        .iter()
                        .any(|a| a.id == source && a.kind == "saving")
                {
                    t.peer = source.to_owned();
                    t.kind = "transfer".into();
                    t.category = "Перевод".into();
                } else {
                    return Err(CONFLICT);
                }
            }
            added.push(t.clone());
            b.tx.push(t);
        }
        // The inverse of an import must include automatic goal allocation.
        b.apply_funding()?;
        let saved: HashMap<_, _> =
            b.tx.iter()
                .filter(|t| t.batch == batch)
                .map(|t| (&t.id, t))
                .collect();
        for t in &mut added {
            if let Some(after) = saved.get(&t.id) {
                *t = (*after).clone()
            }
        }
        data["merged"] = json!(merged);
        data["added"] = json!(added);
        data["applied"] = json!(true)
    } else if action == "undo" && data["applied"] == true {
        if let Some(merged) = data["merged"].as_array() {
            for pair in merged {
                let after: Tx = from_value(pair["after"].clone())?;
                let t = b.tx.iter_mut().find(|t| t.id == after.id).ok_or(CONFLICT)?;
                if *t != after {
                    return Err(CONFLICT);
                }
                *t = from_value(pair["before"].clone())?;
            }
        }
        let added: Vec<Tx> = from_value(data["added"].take())?;
        let keep = options["keep_edited"] == true;
        if !keep && b.tx.iter().filter(|t| t.batch == batch).count() != added.len() {
            return Err(CONFLICT);
        }
        let ids: HashMap<_, _> = added.iter().map(|t| (&t.id, t)).collect();
        if !keep
            && b.tx
                .iter()
                .any(|t| t.batch == batch && ids.get(&t.id).copied() != Some(t))
        {
            return Err(CONFLICT);
        }
        b.tx.retain_mut(|t| {
            if t.batch != batch {
                return true;
            }
            if keep && ids.get(&t.id).copied() != Some(t) {
                t.batch.clear();
                t.manual = true;
                return true;
            }
            false
        });
        data["applied"] = json!(false);
        data["version"] = json!(-1);
    } else {
        return Err(CONFLICT);
    }
    sqlx::query("update batches set applied=$1,data=$2 where id=$3")
        .bind(data["applied"] == true)
        .bind(data)
        .bind(batch)
        .execute(&mut **db)
        .await?;
    Ok(())
}

pub async fn start(
    pool: SqlitePool,
    b: Book,
    q: HashMap<String, String>,
    body: Bytes,
    version: i64,
) -> R<Response> {
    if q.get("async").is_none_or(|v| v != "1") {
        let data = preview(&pool, b, &q, body, version).await?;
        return Ok((
            if data["code"] == 422 {
                StatusCode::UNPROCESSABLE_ENTITY
            } else {
                StatusCode::OK
            },
            Json(data),
        )
            .into_response());
    }
    let job = id();
    sqlx::query("insert into import_jobs(id) values($1)")
        .bind(&job)
        .execute(&pool)
        .await?;
    let ack = json!({"id":job,"status":"processing"});
    tokio::spawn(async move {
        let data = match preview(&pool, b, &q, body, version).await {
            Ok(v) => v,
            Err(e) => json!({"message":e.message}),
        };
        let _ = sqlx::query("update import_jobs set batch=$2,error=$3,finished=true where id=$1")
            .bind(job)
            .bind(data["id"].as_str())
            .bind(data["message"].as_str())
            .execute(&pool)
            .await;
    });
    Ok((StatusCode::ACCEPTED, Json(ack)).into_response())
}
pub async fn status(pool: &SqlitePool, job: &str) -> R<Value> {
    let result=sqlx::query_as::<_,(bool,Option<String>,Option<String>)>("select finished,batch,error from import_jobs where id=$1 and created>datetime('now','-1 day')").bind(job).fetch_optional(pool).await?;
    let id = match result {
        Some((false, _, _)) => return Ok(json!({"id":job,"status":"processing"})),
        Some((true, _, Some(message))) => {
            return Ok(json!({"id":job,"status":"error","message":message}));
        }
        Some((true, Some(batch), _)) => batch,
        _ => job.to_owned(),
    };
    let mut v = sqlx::query_scalar::<_, Value>(
        "select data from batches where id=$1 and (applied or created>datetime('now','-1 day'))",
    )
    .bind(id)
    .fetch_optional(pool)
    .await?
    .ok_or("Предпросмотр недоступен")?;
    v["status"] = json!("ready");
    Ok(v)
}
