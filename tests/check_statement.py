"""Verify a local T-Bank PDF with the native and Windows WASI readers, without a DB."""

import argparse
import json
import os
import shutil
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def parse(command, pdf):
    env = {"SystemRoot": os.environ["SystemRoot"]} if os.name == "nt" else {}
    result = subprocess.run(
        command, input=b"{}\n" + pdf, capture_output=True, timeout=30, env=env, check=False
    )
    if result.returncode:
        raise SystemExit("Reader failed")
    response = json.loads(result.stdout)
    if not response.get("Ok"):
        raise SystemExit("Reader rejected the document or totals")
    return response["Ok"]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pdf", type=Path)
    parser.add_argument(
        "--native", type=Path, default=ROOT / "backend/target/release/catyq-app.exe"
    )
    parser.add_argument(
        "--wasm",
        type=Path,
        default=ROOT / "backend/target/wasm32-wasip1/release/statement-reader.wasm",
    )
    parser.add_argument("--expect", nargs=3, type=int, metavar=("ROWS", "IN_KOPEKS", "OUT_KOPEKS"))
    args = parser.parse_args()
    with args.pdf.open("rb") as f:
        pdf = f.read(20 * 1024 * 1024 + 1)
    if len(pdf) > 20 * 1024 * 1024 or not pdf.startswith(b"%PDF-"):
        raise SystemExit("Expected a PDF up to 20 MiB")
    node = shutil.which("node")
    if not node:
        raise SystemExit("Node.js is required")
    worker = (ROOT / "backend/crates/app/src/reader.cjs").read_text(encoding="utf-8")
    rows = parse([args.native.resolve(), "parse"], pdf)
    if rows != parse([node, "--no-warnings", "-e", worker, args.wasm.resolve()], pdf):
        raise SystemExit("Native and WASI rows differ")
    income = sum(max(r["amount"], 0) for r in rows)
    outgoing = sum(max(-r["amount"], 0) for r in rows)
    if args.expect and [len(rows), income, outgoing] != args.expect:
        raise SystemExit("Unexpected row count or totals")
    print(f"PASS native and WASI: {len(rows)} rows, {income} in, {outgoing} out (kopeks)")


if __name__ == "__main__":
    main()
