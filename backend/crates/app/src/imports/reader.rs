use super::*;
use std::io::Read;

pub(crate) fn worker() {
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

    if parse_input().is_err() {
        std::process::exit(1);
    }
}

fn parse_input() -> std::io::Result<()> {
    let mut buf = vec![];
    std::io::stdin().read_to_end(&mut buf)?;
    let i = buf
        .iter()
        .position(|v| *v == b'\n')
        .ok_or(std::io::ErrorKind::InvalidData)?;
    let profile: Profile = serde_json::from_slice(&buf[..i])?;
    let result = catyq_import::parse(&buf[i + 1..], &profile);
    serde_json::to_writer(std::io::stdout(), &result)?;
    Ok(())
}

pub(super) async fn parse(body: Bytes, p: &Profile) -> R<std::result::Result<Vec<Row>, String>> {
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
        c.args(["--no-warnings", "-e", include_str!("../reader.cjs")])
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
    let mut input = child.stdin.take().ok_or_else(fail)?;
    input
        .write_all(&serde_json::to_vec(p)?)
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
    Ok(parsed)
}
