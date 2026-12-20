"""Run integration checks with temporary SQLite files and synthetic data."""

import argparse
import os
import secrets
import socket
import sqlite3
import subprocess as sp
import sys
import tempfile
import time
from contextlib import closing, contextmanager
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / "backend/target/debug/catyq-app"
if os.name == "nt":
    APP = APP.with_suffix(".exe")
FONT = next(
    (
        Path(p)
        for p in [
            "C:/Windows/Fonts/arial.ttf",
            "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
            "/usr/share/fonts/TTF/DejaVuSans.ttf",
        ]
        if Path(p).exists()
    ),
    None,
)


def run(*cmd, **kwargs):
    return sp.run(cmd, check=True, **kwargs)


def output(*cmd, **kwargs):
    return sp.check_output(cmd, text=True, **kwargs).strip()


@contextmanager
def server(env, port):
    proc = sp.Popen([APP], env=env)
    try:
        for _ in range(150):
            if proc.poll() is not None:
                raise RuntimeError("Temporary server exited")
            try:
                with socket.create_connection(("127.0.0.1", port), timeout=1):
                    break
            except OSError:
                time.sleep(0.1)
        else:
            raise TimeoutError("Temporary server did not start")
        yield
    finally:
        proc.terminate()
        proc.wait(timeout=10)


def fixtures(folder):
    font = os.getenv("CATYQ_TEST_FONT") or FONT
    if not font:
        raise SystemExit("Install DejaVu Sans or set CATYQ_TEST_FONT")
    pdfs = []
    for name, flags in [
        ("certificate", []),
        ("mismatch", ["--mismatch"]),
        ("monthly", ["--monthly"]),
        ("monthly-bad", ["--monthly", "--mismatch"]),
    ]:
        path = folder / (name + ".pdf")
        run(sys.executable, "tests/statement.py", path, font, *flags)
        pdfs.append(path)
    table, bench = folder / "table.xlsx", folder / "bench.pdf"
    run(sys.executable, "tests/statement_table.py", table)
    run(sys.executable, "tests/synthetic_pdf.py", bench)
    run(sys.executable, "tests/parse.py", APP, table, bench)
    run(sys.executable, "tests/limits.py", APP)
    return pdfs, bench


def suite(name, args=()):
    print(f"Running {name}", flush=True)
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / "catyq.sqlite"
        env = dict(os.environ, CATYQ_DB=str(path))
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        address = f"127.0.0.1:{port}"
        password = secrets.token_hex(24)
        env.update(
            BIND=address,
            CATYQ_LOCAL="1",
            WEB_DIR=str(ROOT / "frontend/out"),
            OWNER_HASH=output(APP, "hash", input=password),
        )
        script = {"expense": "frontend/expense.mjs", "browser": "frontend/balances.mjs"}.get(
            name, f"tests/{name}.mjs"
        )
        client = dict(
            os.environ, CATYQ_TEST_API=f"http://{address}/api/v1/", CATYQ_TEST_PASSWORD=password
        )
        with server(env, port):
            run(APP, "healthcheck", env=env)
            run("node", script, *args, env=client)

        if name == "balances":
            with server(env, port):
                run("node", script, "restart", env=client)

        if name == "advanced":
            with closing(sqlite3.connect(path)) as db:
                for table in ("closed_months", "batches", "revisions"):
                    assert db.execute(f"select count(*) from {table}").fetchone()[0] > 0
                assert db.execute("pragma integrity_check").fetchone() == ("ok",)


if __name__ == "__main__":
    os.chdir(ROOT)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("suite", choices=["smoke", "benchmark", "expense"])
    mode = parser.parse_args().suite
    if not __debug__:
        raise SystemExit("Test assertions are required")
    if mode == "expense" and not (ROOT / "frontend/out/index.html").is_file():
        raise SystemExit("Run make web-check first")
    run("cargo", "build", "--locked", "-p", "catyq-app", cwd="backend")
    if mode == "expense":
        suite(mode)
        suite("browser")
    else:
        with tempfile.TemporaryDirectory() as tmp:
            pdfs, bench = fixtures(Path(tmp))
            if mode == "smoke":
                suite("smoke")
                suite("balances")
                suite("advanced", pdfs)
            else:
                suite("benchmark", [bench])
