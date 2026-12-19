"""Run integration checks with disposable PostgreSQL 17 containers and synthetic data."""
import argparse
from contextlib import contextmanager
import os
from pathlib import Path
import secrets
import socket
import subprocess as sp
import sys
import tempfile
import time

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / "backend/target/debug/catyq-app"
FONT = next((Path(p) for p in [
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    "/usr/share/fonts/TTF/DejaVuSans.ttf",
] if Path(p).exists()), None)


def run(*cmd, **kwargs):
    return sp.run(cmd, check=True, **kwargs)


def output(*cmd, **kwargs):
    return sp.check_output(cmd, text=True, **kwargs).strip()


@contextmanager
def database():
    password = secrets.token_hex(24)
    container = output("docker", "run", "--rm", "-d", "--tmpfs", "/var/lib/postgresql/data",
                       "-p", "127.0.0.1::5432", "-e", "POSTGRES_PASSWORD",
                       "postgres:17-alpine", env=dict(os.environ, POSTGRES_PASSWORD=password))
    try:
        address = output("docker", "port", container, "5432/tcp")
        for _ in range(100):
            if sp.run(["docker", "exec", container, "pg_isready", "-q", "-h", "127.0.0.1",
                       "-U", "postgres"]).returncode == 0:
                break
            time.sleep(0.25)
        else:
            raise TimeoutError("Temporary PostgreSQL did not start")
        yield container, f"postgres://postgres:{password}@{address}/"
    finally:
        run("docker", "stop", "-t", "5", container, stdout=sp.DEVNULL)


def sql(container, db, query):
    return output("docker", "exec", container, "psql", "-XAt", "-U", "postgres",
                  "-d", db, "-v", "ON_ERROR_STOP=1", "-c", query)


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
    for name, flags in [("certificate", []), ("mismatch", ["--mismatch"]),
                        ("monthly", ["--monthly"]), ("monthly-bad", ["--monthly", "--mismatch"])]:
        path = folder / (name + ".pdf")
        run(sys.executable, "tests/statement.py", path, font, *flags)
        pdfs.append(path)
    table, bench = folder / "table.xlsx", folder / "bench.pdf"
    run(sys.executable, "tests/statement_table.py", table)
    run(sys.executable, "tests/synthetic_pdf.py", bench)
    run(sys.executable, "tests/parse.py", APP, table, bench)
    run(sys.executable, "tests/limits.py", APP)
    return pdfs, bench


def restore_check(env, container, base, folder):
    # Verify both the automatic first copy and a later one containing history.
    first, = (folder / "copies").glob("*.enc")
    sql(container, "postgres", "create database initial_restore")
    run(APP, "restore", first, env=dict(env, DATABASE_URL=base + "initial_restore"))
    assert sql(container, "initial_restore", "select jsonb_array_length(data->'accounts') from owner") == "2"
    assert sql(container, "postgres", "select count(*) from closed_months") != "0"
    assert sql(container, "postgres", "select count(*) from batches") != "0"
    run(APP, "backup", env=env)
    latest = folder / "copies" / sql(container, "postgres", "select filename from backup_status")
    wrong = folder / "wrong.key"
    wrong.write_bytes(secrets.token_bytes(32))
    failed = sp.run([APP, "verify-backup"], env=dict(env, BACKUP_KEY_FILE=str(wrong)), stderr=sp.PIPE)
    assert failed.returncode != 0
    assert sql(container, "postgres", "select verified_at is null from backup_status") == "t"
    run(APP, "verify-backup", env=env)
    assert sql(container, "postgres", "select verified_at is not null from backup_status") == "t"
    sql(container, "postgres", "create database restored")
    run(APP, "restore", latest, env=dict(env, DATABASE_URL=base + "restored"))
    for table in ["owner", "entries", "audit", "batches", "reactions", "closed_months", "revisions"]:
        query = f"select to_jsonb(t) from {table} t order by to_jsonb(t)::text"
        if sql(container, "postgres", query) != sql(container, "restored", query):
            raise AssertionError(f"Restore mismatch: {table}")
    print("PASS first backup, wrong key rejection, verification, full restore including closed month")


def suite(name, args=()):
    print(f"Running {name}", flush=True)
    with tempfile.TemporaryDirectory() as tmp, database() as (container, base):
        folder = Path(tmp)
        key = folder / "test.key"
        key.write_bytes(secrets.token_bytes(32))
        env = dict(os.environ, DATABASE_URL=base + "postgres", BACKUP_KEY_FILE=str(key),
                   BACKUP_DIR=str(folder / "copies"), PASSWORD_FILE=str(folder / "owner.hash"))
        if name == "db":
            run("cargo", "test", "--locked", "-p", "catyq-app", "--", "--ignored",
                "--skip", "check_local_statement_overlap", env=env, cwd=ROOT / "backend")
            return
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        address = f"127.0.0.1:{port}"
        password = secrets.token_hex(24)
        with open(env["PASSWORD_FILE"], "wb") as target:
            run(APP, "hash", input=password.encode(), stdout=target)
        env.update(BIND=address, CATYQ_LOCAL="1", WEB_DIR=str(ROOT / "frontend/out-v2"))
        with server(env, port):
            assert not list((folder / "copies").glob("*.enc"))
            script = "frontend/expense.mjs" if name == "expense" else f"tests/{name}.mjs"
            run("node", script, *args, env=dict(os.environ,
                CATYQ_TEST_API=f"http://{address}/api/v1/", CATYQ_TEST_PASSWORD=password))
            for _ in range(100):
                if list((folder / "copies").glob("*.enc")):
                    break
                time.sleep(0.1)
            else:
                raise AssertionError("No automatic backup after setup")
        if name == "advanced":
            restore_check(env, container, base, folder)


if __name__ == "__main__":
    os.chdir(ROOT)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("suite", choices=["db", "smoke", "benchmark", "expense"])
    mode = parser.parse_args().suite
    if not __debug__:
        raise SystemExit("Test assertions are required")
    if mode == "expense" and not (ROOT / "frontend/out-v2/index.html").is_file():
        raise SystemExit("Run make web-check first")
    if mode != "db":
        run("cargo", "build", "--locked", "-p", "catyq-app", cwd="backend")
    if mode in ("db", "expense"):
        suite(mode)
    else:
        with tempfile.TemporaryDirectory() as tmp:
            pdfs, bench = fixtures(Path(tmp))
            if mode == "smoke":
                suite("smoke")
                suite("advanced", pdfs)
            else:
                suite("benchmark", [bench])
