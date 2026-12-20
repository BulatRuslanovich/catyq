"""Fresh local start, password reset and restart on a disposable volume."""

import json
import os
import secrets
import shutil
import subprocess as sp
import sys
import tempfile
import urllib.request
from pathlib import Path
from urllib.error import HTTPError

ROOT = Path(__file__).resolve().parents[1]


def exercise(folder, tag):
    for name in ("catyq.sh", "compose.yaml", "compose.lan.yaml", "deploy/lan.conf.template"):
        (folder / name).parent.mkdir(exist_ok=True)
        shutil.copy(ROOT / name, folder / name)
        if os.name == "nt" and name.endswith(".sh"):
            (folder / name).write_bytes((ROOT / name).read_bytes().replace(b"\r\n", b"\n"))
    password = secrets.token_hex(24)
    env = dict(
        os.environ,
        COMPOSE_PROJECT_NAME="catyq-test-" + secrets.token_hex(6),
        APP_PORT="0",
        CATYQ_TAG=tag,
        COMPOSE_PROFILES="",
    )
    for key in ("OWNER_HASH", "COMPOSE_FILE"):
        env.pop(key, None)

    def dc(*args, **kw):
        return sp.check_output(
            ["docker", "compose", *args], env=env, cwd=folder, text=True, **kw
        ).strip()

    def api(path, body=None, token=""):
        req = urllib.request.Request(
            base + path,
            json.dumps(body).encode() if body else None,
            {
                "X-Catyq": "1",
                "Authorization": "Bearer " + token,
                "Idempotency-Key": secrets.token_hex(16),
            },
        )
        with urllib.request.urlopen(req, timeout=10) as response:
            return json.load(response)

    def login():
        return api("auth/login", {"mobile": True, "password": password})["access"]

    def exercise_lan():
        # Exercise the extra Nginx listener inside the container. Never publish a test
        # budget on a physical LAN, even when running this check on a home server.
        env["LAN_HTTP_HOST"] = "127.0.0.1"
        files = ("-f", "compose.yaml", "-f", "compose.lan.yaml")
        probe = ("exec", "-T", "frontend", "wget", "-O-", "http://127.0.0.1:8081/health/ready")
        env["LAN_HTTP_CIDR"] = "127.0.0.1/32"
        dc(*files, "up", "--no-build", "-d", "--wait")
        assert json.loads(dc(*files, *probe, stderr=sp.PIPE))["ready"]
        env["LAN_HTTP_CIDR"] = "192.168.1.0/24"
        dc(*files, "up", "--no-build", "-d", "--wait")
        try:
            dc(*files, *probe, stderr=sp.PIPE)
        except sp.CalledProcessError as error:
            assert "403" in error.stderr
        else:
            raise AssertionError("Nginx accepted a client outside the configured subnet")
        print("PASS LAN proxy and subnet restriction")

    try:
        sp.run(
            [shutil.which("bash") or "bash", "./catyq.sh"],
            input=password + "\n",
            cwd=folder,
            text=True,
            env=env,
            check=True,
        )
        assert sorted(dc("ps", "--services").splitlines()) == ["backend", "frontend"]
        address = dc("port", "frontend", "8080")
        assert address.startswith("127.0.0.1:")
        base = f"http://{address}/api/v1/"
        with urllib.request.urlopen(f"http://{address}/", timeout=10) as page:
            assert b"/_next/static/" in page.read()
        with urllib.request.urlopen(f"http://{address}/health/ready", timeout=10) as check:
            assert json.load(check)["ready"]
        token = login()
        report = api("dashboard?month=2026-12", token=token)
        assert report["setup"]
        setup = {
            "zone": "Europe/Moscow",
            "start": "2026-12-01",
            "schedules": report["plan"],
            "accounts": [{"id": "t", "name": "Test", "date": "2026-12-01", "opening": 100000}],
        }
        receipt = api("setup", {"version": report["version"], "data": setup}, token)
        expense = json.loads((ROOT / "fixtures/api/expense.json").read_text())
        expense["version"] = receipt["version"]
        receipt = api("transactions", expense, token)
        api("plans/2026-12/close", {"version": receipt["version"], "data": {}}, token)
        password = secrets.token_hex(24)
        dc("exec", "-T", "backend", "catyq", "reset-password", input=password)
        try:
            api("dashboard", token=token)
            raise AssertionError("Session survived password reset")
        except HTTPError as error:
            assert error.code == 401
        dc("down")
        dc("up", "--no-build", "-d", "--wait")
        base = "http://" + dc("port", "frontend", "8080") + "/api/v1/"
        report = api("dashboard?month=2026-12", token=login())
        assert report["plan"]["closed"] and report["gross"] == 3542
        assert len(report["rows"]) == 1 and report["rows"][0]["amount"] == -3542
        print("PASS local startup, reset, session revocation, restart, expense and closed month")
        exercise_lan()
    except Exception:
        if (folder / ".env").exists():
            print(dc("logs", "--tail", "30"))
        raise
    finally:
        if (folder / ".env").exists():
            dc("down", "-v")


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as tmp:
        exercise(Path(tmp), sys.argv[1])
