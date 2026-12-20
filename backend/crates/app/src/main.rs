use argon2::{
    Argon2, PasswordHasher, PasswordVerifier,
    password_hash::{PasswordHash, SaltString, rand_core::OsRng},
};
use axum::{
    Json, Router,
    body::Bytes,
    extract::{DefaultBodyLimit, Path, Query, State},
    http::{HeaderMap, Method, StatusCode, header},
    response::{IntoResponse, Response},
    routing::any,
};
use catyq_domain::*;
use catyq_import::{Profile, Row};
use chrono::{Timelike, Utc};
use serde_json::{Value, from_value, json};
use sha2::{Digest, Sha256};
use sqlx::{Sqlite, SqlitePool, Transaction};
use std::{
    collections::{HashMap, HashSet},
    env,
    time::Duration,
};
use tokio::io::AsyncWriteExt;
use tower_http::{services::ServeDir, set_header::SetResponseHeaderLayer};
use uuid::Uuid;

type Db<'a> = Transaction<'a, Sqlite>;
type R<T> = std::result::Result<T, Error>;
mod contract;
use contract::{CONFLICT, Error, LOGIN, Receipt, RequestStatus};

fn id() -> String {
    Uuid::new_v4().simple().to_string()
}

fn hash(s: impl AsRef<[u8]>) -> String {
    format!("{:x}", Sha256::digest(s.as_ref()))
}

fn value<'a>(v: &'a Value, k: &str) -> &'a str {
    v[k].as_str().unwrap_or("")
}

fn hdr<'a>(h: &'a HeaderMap, k: &str) -> &'a str {
    h.get(k).and_then(|v| v.to_str().ok()).unwrap_or("")
}

mod auth;
mod balance_history;
mod changes;
mod dashboard;
mod health;
mod history;
mod imports;
mod pdf;
mod persistence;
mod reactions;
mod startup;
mod transactions;
mod undo;

fn main() {
    if env::args().nth(1).as_deref() == Some("parse") {
        imports::worker();
        return;
    }
    tokio::runtime::Builder::new_multi_thread()
        .worker_threads(2)
        .enable_all()
        .build()
        .unwrap()
        .block_on(startup::server())
}
