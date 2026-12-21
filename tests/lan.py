"""Exercise the actual launcher and Compose resolver without starting containers."""

import json
import os
import shutil
import subprocess as sp
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class LanTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = Path(temp.name)
        for name in ("catyq.sh", "compose.yaml", "compose.lan.yaml", "deploy/lan.conf.template"):
            (self.folder / name).parent.mkdir(exist_ok=True)
            shutil.copy(ROOT / name, self.folder / name)
        self.env = {"PATH": os.environ["PATH"], "HOME": str(self.folder), "OWNER_HASH": "dummy"}

    def check_lan(self, address, **settings):
        return sp.run(
            ["bash", "./catyq.sh", "lan", address, "--check"],
            cwd=self.folder,
            env=dict(self.env, **settings),
            capture_output=True,
            text=True,
        )

    def config(self, *files, **settings):
        cmd = ["docker", "compose", "-f", "compose.yaml"]
        for name in files:
            cmd.extend(["-f", name])
        return json.loads(
            sp.check_output(
                [*cmd, "config", "--format", "json"],
                cwd=self.folder,
                env=dict(self.env, **settings),
            )
        )

    def test_only_frontend_is_published_and_volume_is_unchanged(self):
        base = self.config()
        host = "192.168.1.13"
        lan = self.config("compose.lan.yaml", LAN_HTTP_HOST=host, LAN_HTTP_CIDR="192.168.1.0/24")
        self.assertEqual(base["volumes"], lan["volumes"])
        self.assertEqual(base["services"]["backend"], lan["services"]["backend"])
        self.assertNotIn("ports", lan["services"]["backend"])
        for config, expected in ((base, {"127.0.0.1"}), (lan, {"127.0.0.1", host})):
            self.assertEqual(set(config["services"]), {"frontend", "backend"})
            ports = config["services"]["frontend"]["ports"]
            self.assertEqual({p["host_ip"] for p in ports}, expected)
            self.assertEqual({p["published"] for p in ports}, {"8787"})
        frontend = lan["services"]["frontend"]
        self.assertEqual(frontend["environment"]["LAN_HTTP_CIDR"], "192.168.1.0/24")
        self.assertTrue(frontend["volumes"][0]["read_only"])

    def test_subnets_and_configured_port(self):
        for ip, network in (
            ("192.168.1.13/24", "192.168.1.0/24"),
            ("10.24.17.13/12", "10.16.0.0/12"),
            ("172.31.198.55/22", "172.31.196.0/22"),
            ("192.168.1.187/26", "192.168.1.128/26"),
        ):
            result = self.check_lan(ip, APP_PORT="9087")
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertIn(f"http://{ip.split('/')[0]}:9087", result.stdout)
            self.assertIn(network, result.stdout)
        self.assertFalse((self.folder / ".env").exists())

    def test_rejects_bad_addresses_and_public_subnets(self):
        for invalid in (
            "0.0.0.0/0",
            "127.0.0.1/8",
            "192.168.1.13/15",
            "10.0.0.1/7",
            "172.20.1.2/11",
            "172.32.0.1/24",
            "192.168.0.010/24",
            "192.168.0.256/24",
            "192.168.1.0/24",
            "192.168.1.255/24",
            "192.168.1.13/33",
            "server.local",
            "10.0.0.1/24;echo",
            "192.168.1.13",
            "203.0.113.1/24",
        ):
            self.assertNotEqual(self.check_lan(invalid).returncode, 0, invalid)

    def test_https_is_never_silently_disabled(self):
        for setting in ("CATYQ_LOCAL=0", "COMPOSE_PROFILES=https"):
            env = self.folder / ".env"
            original = "OWNER_HASH=private-hash\n" + setting + "\n"
            env.write_text(original)
            result = self.check_lan("192.168.1.13/24")
            self.assertNotEqual(result.returncode, 0)
            self.assertNotIn("private-hash", result.stdout + result.stderr)
            self.assertEqual(env.read_text(), original)

    def test_existing_installation_keeps_credentials_and_rebuilds_local_images_only(self):
        # Use the real Compose resolver. Intercept "up" to avoid starting any containers.
        docker = self.folder / "docker"
        docker.write_text(
            """#!/usr/bin/env bash
set -eu
case " $* " in
    *" config "*) exec "$REAL_DOCKER" "$@" ;;
    *" up "*) printf '%s\\n' "$LAN_HTTP_HOST" "$LAN_HTTP_CIDR" "$@" > invocation ;;
    *) exit 1 ;;
esac
"""
        )
        docker.chmod(0o700)
        env = dict(
            self.env, REAL_DOCKER=shutil.which("docker"), PATH=f"{self.folder}:{os.environ['PATH']}"
        )
        del env["OWNER_HASH"]
        for tag in ("", "CATYQ_TAG=1.1.0\n"):
            original = "OWNER_HASH='private-hash'\nAPP_PORT=9087\n" + tag
            (self.folder / ".env").write_text(original)
            result = sp.run(
                ["bash", "./catyq.sh", "lan", "192.168.1.13/24"],
                cwd=self.folder,
                env=env,
                capture_output=True,
                text=True,
                check=True,
            )
            self.assertIn("http://192.168.1.13:9087", result.stdout)
            self.assertNotIn("private-hash", result.stdout + result.stderr)
            self.assertEqual((self.folder / ".env").read_text(), original)
            args = (self.folder / "invocation").read_text().splitlines()
            self.assertEqual(args[:2], ["192.168.1.13", "192.168.1.0/24"])
            self.assertIn("compose.lan.yaml", args)
            self.assertIn("--wait", args)
            self.assertEqual("--build" in args, not tag)


if __name__ == "__main__":
    unittest.main()
