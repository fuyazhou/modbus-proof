"""Rebuild the fictional RTU temperature example using only Python 3."""
import hashlib
import json
from pathlib import Path
import struct

HERE = Path(__file__).resolve().parent


def frame(payload):
    crc = 0xFFFF
    for byte in payload:
        crc ^= byte
        for _ in range(8):
            crc = (crc >> 1) ^ (0xA001 if crc & 1 else 0)
    return (payload + struct.pack("<H", crc)).hex(" ").upper()


def case(case_id, data, expected):
    return {
        "id": case_id, "name": "Temperature", "transport": "rtu",
        "unitId": 1, "fc": 4, "start": 0, "count": 1, "address": 0,
        "type": "int16", "order": "AB", "scale": 0.1, "unit": "°C",
        "expected": expected, "tolerance": 0,
        "request": frame(bytes.fromhex("01 04 00 00 00 01")),
        "reply": frame(bytes.fromhex("01 04 02 " + data)),
    }


def decode(reply, fmt):
    # Only the known one-register reply layout is in scope.
    raw, = struct.unpack(fmt, bytes.fromhex(reply)[3:5])
    return raw / 10


def save(name, obj):
    data = json.dumps(obj, ensure_ascii=False, indent=2) + "\n"
    (HERE / name).write_bytes(data.encode("utf-8"))


def main():
    save("suite.json", {
        "version": 1, "name": "Synthetic RTU temperature",
        "cases": [case("cold", "FF 85", -12.3), case("warm", "00 D9", 21.7)],
    })
    saved = (HERE / "suite.json").read_bytes()
    cases = json.loads(saved)["cases"]
    for filename, label, fmt in [
        ("before.json", "Unsigned reader", ">H"),
        ("after.json", "Signed reader", ">h"),
    ]:
        save(filename, {
            "schema": "modbus-observations/1",
            "suiteSha256": hashlib.sha256(saved).hexdigest(),
            "run": label,
            "readings": [
                {"id": c["id"], "unit": "°C", "value": decode(c["reply"], fmt)}
                for c in cases
            ],
        })


if __name__ == "__main__":
    main()
