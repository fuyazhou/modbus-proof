"""Run from any directory with Python 3, uv and Node on PATH."""
import csv
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

HERE = Path(__file__).resolve().parent
PROOF = HERE.parents[1]
SUITE = "86ef4dd3173989c0f4dd4b995c40ae2c17ca5b4a70c7348ecf232dbf74d68dd4"
WHEELS = {
    "3.11.4": "89865929f53bd5e32b4076dde00ee86d9b8afb1686832ed74e69d55df22729c3",
    "3.17.0": "92f26f6e7b3a1322b37e15c0a824e5a5d3eb193a146ca7314c354b3ac777e090",
}

with (PROOF / "examples/five-point/paired.csv").open(newline="") as source:
    rows = list(csv.DictReader(source))
reply, = {row["reply"] for row in rows}
runs = []
with TemporaryDirectory() as work:
    for side, (release, digest) in zip(("before", "after"), WHEELS.items()):
        env = Path(work) / release
        python = env / "bin/python"
        lock = Path(work) / "requirements.txt"
        lock.write_text(f"pymodbus=={release} --hash=sha256:{digest}\n")
        subprocess.run(["uv", "--no-config", "venv", "--python", "3.12", env], check=True)
        subprocess.run(["uv", "--no-config", "--system-certs", "pip", "install", "--python", python,
                        "--default-index", "https://pypi.org/simple", "--only-binary", ":all:",
                        "--require-hashes", "-r", lock], check=True)
        run = json.loads(subprocess.check_output([python, "-I", HERE / "decode.py", reply]))
        if run["pymodbus"] != release or not run["python"].startswith("3.12."):
            raise ValueError("Environment mismatch")
        runs.append(run)
        for row in rows:
            observation = run["readings"][row["id"]]
            row[side + "Run"] = "PyModbus " + release
            row[side + "Value"] = observation["value"]
            row[side + "Unit"] = observation["unit"]

    paired = Path(work) / "paired.csv"
    with paired.open("w", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=rows[0], lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)
    report = subprocess.check_output(["node", PROOF / "revisions.mjs", "--csv", paired,
                                      "--expect-suite", SUITE])
    result = json.loads(report)
    if result["status"] != "PASS" or result["counts"]["WITHIN"] != 5 or result["suiteSha256"] != SUITE:
        raise ValueError(result["counts"])
    (HERE / "paired.csv").write_bytes(paired.read_bytes())
    (HERE / "comparison.json").write_bytes(report)
    (HERE / "runs.json").write_text(json.dumps(runs, indent=2) + "\n")
    print(result["status"], result["counts"], SUITE)
