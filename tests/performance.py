"""Measure the release images on a fresh SQLite volume behind local HTTPS."""

import os
import secrets
import subprocess as sp
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
os.chdir(ROOT)


def benchmark(folder, tag):
    password = secrets.token_hex(24)
    hash_value = sp.check_output(
        ["docker", "run", "--rm", "-i", "--network", "none", f"catyq-backend:{tag}", "hash"],
        input=password,
        text=True,
    )
    env = dict(
        os.environ,
        DOMAIN="localhost",
        CATYQ_TAG=tag,
        OWNER_HASH=hash_value.strip(),
        COMPOSE_PROFILES="https",
        CATYQ_LOCAL="0",
    )
    overlay = folder / "limits.yaml"
    overlay.write_text("""services:
  frontend:
    ports: !reset []
    cpus: 0.4
    mem_limit: 256m
  backend:
    cpus: 1.2
    mem_limit: 3328m
    environment:
      CATYQ_MEASURE: "1"
  caddy:
    cpus: 0.4
    mem_limit: 296m
    ports: !override ["127.0.0.1::443"]
""")
    project = "catyq-bench-" + secrets.token_hex(6)

    def dc(*args):
        return sp.check_output(
            [
                "docker",
                "compose",
                "-p",
                project,
                "--env-file",
                "/dev/null",
                "-f",
                "compose.yaml",
                "-f",
                overlay,
                *args,
            ],
            env=env,
            text=True,
        ).strip()

    pdf = folder / "1000.pdf"
    sp.run([sys.executable, "tests/synthetic_pdf.py", pdf], check=True)
    try:
        dc("up", "-d", "--wait", "--no-build")
        cert = folder / "root.crt"
        for _ in range(50):
            if dc(
                "exec",
                "-T",
                "caddy",
                "sh",
                "-c",
                "test -s /data/caddy/pki/authorities/local/root.crt && echo ready || true",
            ):
                break
            time.sleep(0.2)
        dc("cp", "caddy:/data/caddy/pki/authorities/local/root.crt", str(cert))
        address = dc("port", "caddy", "443").replace("127.0.0.1", "localhost")
        sp.run(
            ["node", "tests/benchmark.mjs", pdf],
            check=True,
            env=dict(
                os.environ,
                NODE_EXTRA_CA_CERTS=str(cert),
                CATYQ_TEST_PASSWORD=password,
                CATYQ_TEST_API=f"https://{address}/api/v1/",
                CATYQ_ENFORCE_TARGETS="1",
            ),
        )
        print(
            "App cgroup peak bytes",
            dc("exec", "-T", "backend", "cat", "/sys/fs/cgroup/memory.peak"),
        )
        for line in dc("logs", "--no-log-prefix", "backend").splitlines():
            if line.startswith("transaction_us"):
                print(line)
    finally:
        dc("down", "-v", "--remove-orphans")


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as tmp:
        benchmark(Path(tmp), sys.argv[1])
