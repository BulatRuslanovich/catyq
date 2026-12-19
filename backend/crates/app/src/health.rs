use super::*;
use std::sync::atomic::{AtomicBool, Ordering};
use tokio::io::AsyncReadExt;

pub static MAINTENANCE_FAILED: AtomicBool = AtomicBool::new(false);

pub async fn ready(State(pool): State<SqlitePool>) -> Response {
    let db_ok = sqlx::query_scalar::<_, bool>("select exists(select 1 from owner where id=1)")
        .fetch_one(&pool)
        .await
        .unwrap_or(false);
    let status = if db_ok {
        StatusCode::OK
    } else {
        StatusCode::SERVICE_UNAVAILABLE
    };
    (
        status,
        Json(json!({
            "ready":db_ok,
            "version":env!("CARGO_PKG_VERSION"),
            "maintenance_failed":MAINTENANCE_FAILED.load(Ordering::Relaxed)
        })),
    )
        .into_response()
}

// Probe the running server over HTTP.
pub async fn probe() {
    let mut addr: std::net::SocketAddr = env::var("BIND")
        .unwrap_or_else(|_| "127.0.0.1:8787".into())
        .parse()
        .expect("BIND");
    if addr.ip().is_unspecified() {
        addr.set_ip(std::net::Ipv4Addr::LOCALHOST.into());
    }
    let mut socket = tokio::net::TcpStream::connect(addr).await.expect("connect");
    socket
        .write_all(b"GET /health/ready HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n")
        .await
        .unwrap();
    let mut response = String::new();
    socket
        .take(8192)
        .read_to_string(&mut response)
        .await
        .unwrap();
    println!(
        "{}",
        response.split_once("\r\n\r\n").map_or("", |(_, body)| body)
    );
    if !response.starts_with("HTTP/1.1 200 ") {
        std::process::exit(1);
    }
}
