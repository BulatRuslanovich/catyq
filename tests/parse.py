import json
import subprocess
from pathlib import Path
from sys import argv

for filename, expected in zip(argv[2:], [1, 1000]):
    profile = {"total_in": 0, "total_out": 30989 if expected == 1 else 101000}
    raw = json.dumps(profile).encode() + b"\n" + Path(filename).read_bytes()
    result = json.loads(
        subprocess.run([argv[1], "parse"], input=raw, stdout=subprocess.PIPE, check=True).stdout
    )
    assert "Ok" in result, result.get("Err")
    rows = result["Ok"]
    assert len(rows) == expected
    print("Parsed", len(rows), "rows")
