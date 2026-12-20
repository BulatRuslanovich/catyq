"""Build release archives with Python 3.11+ from the repository root."""

import argparse
import os
import re
import subprocess as sp
import tomllib
from hashlib import file_digest
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

os.chdir(Path(__file__).resolve().parents[1])
release = Path("release")
version = tomllib.loads(Path("backend/Cargo.toml").read_text())["workspace"]["package"]["version"]
prefix = release / f"Catyq-{version}"
windows = Path(f"{prefix}-windows-x64.zip")
source = Path(f"{prefix}-source.zip")
apk = Path(f"{prefix}.apk")
image = Path(f"{prefix}-server.tar.gz")


def require(ok, message):
    if not ok:
        raise SystemExit(message)


def code(v):
    require(re.fullmatch(r"(0|[1-9]\d*)\.(0|[1-9]\d?)\.(0|[1-9]\d?)", v), "Invalid release version")
    major, minor, patch = map(int, v.split("."))
    return major * 10000 + minor * 100 + patch


def check_version(tag):
    lock = tomllib.loads(Path("backend/Cargo.lock").read_text())
    for name in ("catyq-app", "catyq-domain", "catyq-import"):
        require(
            [p["version"] for p in lock["package"] if p["name"] == name] == [version],
            f"Cargo.lock mismatch for {name}",
        )
    require(2 < code(version) <= 2100000000, "Invalid Android versionCode")
    if tag:
        require(tag == f"v{version}", "Release tag differs from Cargo.toml")
        tags = sp.check_output(["git", "tag", "--merged", "HEAD", "-l", "v*"], text=True)
        for previous in tags.splitlines():
            if previous != tag and re.fullmatch(r"v\d+\.\d+\.\d+", previous):
                require(code(previous[1:]) < code(version), "Android versionCode must increase")


def check_zip(path, required):
    with ZipFile(path) as archive:
        require(archive.testzip() is None, f"Corrupt archive {path}")
        for item in required:
            require(archive.getinfo("Catyq/" + item).file_size > 0, f"Empty file {item}")
        for name in archive.namelist():
            file = Path(name)
            require(
                name.startswith("Catyq/")
                and ".." not in file.parts
                and file.suffix.lower()
                not in {".key", ".enc", ".jks", ".keystore", ".pdf", ".log", ".xlsx", ".hash"}
                and ".sqlite" not in file.name.lower()
                and file.name not in {".env", "local.properties", "password"},
                f"Unexpected file {file}",
            )


exe = "backend/target/release/catyq-app.exe"
wasm = "backend/target/wasm32-wasip1/release/statement-reader.wasm"
windows_files = [exe, wasm, "Start-Catyq.ps1", "frontend/out/index.html"]


def package_windows():
    require(
        sp.check_output([exe, "--version"], text=True).strip() == f"catyq {version}",
        "Windows server version mismatch",
    )
    patterns = [
        exe,
        wasm,
        "frontend/out/**/*",
        "README.md",
        "Start-Catyq.ps1",
        "docs/*.md",
        "docs/Onest-LICENSE.txt",
        "fixtures/example.csv",
    ]
    with ZipFile(windows, "w", ZIP_DEFLATED) as archive:
        for pattern in patterns:
            for file in sorted(Path(".").glob(pattern)):
                if file.is_file():
                    archive.write(file, "Catyq/" + file.as_posix())
    check_zip(windows, windows_files)


def package_source():
    sp.run(["git", "archive", "--prefix=Catyq/", "--format=zip", "-o", source, "HEAD"], check=True)
    check_zip(
        source,
        [
            "catyq.sh",
            "compose.yaml",
            "backend/Cargo.lock",
            "frontend/package-lock.json",
            "android/gradle/wrapper/gradle-wrapper.jar",
            "backend/crates/app/schema.sql",
            "backend/Dockerfile",
            "frontend/Dockerfile",
            "frontend/nginx.conf",
        ],
    )


def bundle():
    check_zip(windows, windows_files)
    package_source()
    tools = Path(os.environ["ANDROID_HOME"]) / "build-tools/36.0.0"
    signer = tools / ("apksigner.bat" if os.name == "nt" else "apksigner")
    aapt = tools / ("aapt.exe" if os.name == "nt" else "aapt")
    certs = sp.check_output([signer, "verify", "--print-certs", apk], text=True)
    fingerprint = os.environ["CATYQ_CERT_SHA256"].replace(":", "").lower()
    require(
        re.fullmatch("[0-9a-f]{64}", fingerprint)
        and "signer #1 certificate sha-256 digest: " + fingerprint in certs.lower(),
        "APK signer mismatch",
    )
    manifest = sp.check_output([aapt, "dump", "badging", apk], text=True)
    expected = f"name='ru.catyq.app' versionCode='{code(version)}' versionName='{version}'"
    require(expected in manifest, "APK version or application ID mismatch")
    with (release / "SHA256SUMS").open("w", encoding="utf-8", newline="\n") as sums:
        for file in [apk, windows, image, source]:
            with file.open("rb") as stream:
                sums.write(f"{file_digest(stream, 'sha256').hexdigest()}  {file.name}\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("task", choices=["version", "source", "windows", "bundle"])
    parser.add_argument("--tag")
    args = parser.parse_args()
    check_version(args.tag)
    if args.task == "version":
        print(version)
    else:
        release.mkdir(exist_ok=True)
        {"source": package_source, "windows": package_windows, "bundle": bundle}[args.task]()
