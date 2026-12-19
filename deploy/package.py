"""Package only allow-listed build outputs and source files."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
from hashlib import sha256
from shutil import copyfile
import os

root = Path(__file__).resolve().parents[1]
os.chdir(root)
release = Path("release")
release.mkdir(exist_ok=True)
version = "0.2.0"
apk = release / f"Catyq-{version}.apk"
copyfile("android/app/build/outputs/apk/release/app-release.apk", apk)

common = ["README.md", "Start-Catyq.ps1", "docs/*.md", "fixtures/example.csv",
          "deploy/windows/package*.json","docs/Onest-LICENSE.txt"]
source = common + [
    "Makefile", "ROADMAP.md", ".github/workflows/checks.yml", "tests/requirements.txt", "tests/package*.json", "fixtures/api/*.json",
    ".env.example", ".dockerignore", ".gitignore", "personal-finance-spec.md",
    "Catyq*.png", "Catyq.html", "compose.yaml", "deploy/init.sh", "deploy/Dockerfile",
    "deploy/Caddyfile", "deploy/package.py", "tests/*.mjs", "tests/*.py",
    "backend/Cargo.lock", "backend/Cargo.toml", "backend/crates/**/*.toml",
    "backend/crates/**/*.rs","backend/crates/**/*.cjs", "backend/crates/**/*.sql", "backend/crates/app/openapi.json",
    "frontend/package*.json", "frontend/*.mjs", "frontend/tsconfig.json",
    "frontend/app/**/*.ts", "frontend/app/**/*.tsx", "frontend/app/**/*.css", "frontend/public/*.webp", "frontend/public/favicon.ico",
    "android/gradlew*", "android/gradle/wrapper/*", "android/gradle/gradle-daemon-jvm.properties", "android/gradle.properties",
    "android/settings.gradle.kts", "android/app/build.gradle.kts", "android/app/src/**/*.kt",
    "android/app/src/**/*.xml", "android/app/src/**/*.webp",
]
windows = common + ["frontend/out-v2/**/*", "backend/target/v2/release/catyq-app.exe","backend/target/wasm32-wasip1/release/statement-reader.wasm"]
outputs = [apk]
for label, patterns in [("source", source), ("windows-x64", windows)]:
    path = release / f"Catyq-{version}-{label}.zip"
    files = sorted({f for pattern in patterns for f in Path(".").glob(pattern) if f.is_file()})
    with ZipFile(path, "w", ZIP_DEFLATED, compresslevel=6) as z:
        for f in files:
            assert f.suffix not in {".key", ".enc", ".jks", ".pdf", ".log", ".xlsx", ".hash"}
            assert f.name not in {".env", "local.properties", "password"}
            z.write(f, "Catyq/" + f.as_posix())
    with ZipFile(path) as z:
        assert not z.testzip()
        assert "Catyq/Start-Catyq.ps1" in z.namelist()
        if label == "windows-x64":
            assert "Catyq/backend/target/v2/release/catyq-app.exe" in z.namelist()
            assert "Catyq/backend/target/wasm32-wasip1/release/statement-reader.wasm" in z.namelist()
            assert "Catyq/frontend/out-v2/index.html" in z.namelist()
        else:
            assert "Catyq/android/gradle/wrapper/gradle-wrapper.jar" in z.namelist()
    print(path, len(files))
    outputs.append(path)
(release/"SHA256SUMS.txt").write_text("".join(
    sha256(f.read_bytes()).hexdigest()+"  "+f.name+"\n" for f in outputs
), encoding="utf-8")
