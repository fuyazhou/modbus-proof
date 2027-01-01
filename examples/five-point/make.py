"""Rebuild a fictional dryer final-test snapshot without device access."""
import csv
from decimal import Decimal
from pathlib import Path
import struct

HEADER = (
    "id,name,transport,unitId,fc,start,count,address,type,order,scale,unit,"
    "expected,tolerance,request,reply,beforeRun,beforeValue,beforeUnit,"
    "afterRun,afterValue,afterUnit"
).split(",")
UNIT_ID = 17
START = 8
WORDS = (0xFFB5, 342, 1478, 263, 238)
# Independent engineering references in register order.
POINTS = (
    ("temp", "Air temperature", "int16", "0.1", "degC", "-7.5"),
    ("pressure", "Air pressure", "uint16", "0.1", "kPa", "34.2"),
    ("speed", "Fan speed", "uint16", "1", "rpm", "1478"),
    ("current", "Motor current", "uint16", "0.01", "A", "2.63"),
    ("voltage", "Sensor voltage", "uint16", "0.1", "V", "23.8"),
)


def frame(payload):
    crc = 0xFFFF
    for byte in payload:
        crc ^= byte
        for _ in range(8):
            crc = (crc >> 1) ^ (0xA001 if crc & 1 else 0)
    return (payload + struct.pack("<H", crc)).hex(" ").upper()


def decode(reply, index, signed, divisor):
    raw = struct.unpack_from(">h" if signed else ">H", bytes.fromhex(reply), 3 + 2 * index)[0]
    return Decimal(raw) / divisor


def main():
    count = len(WORDS)
    request = frame(struct.pack(">BBHH", UNIT_ID, 4, START, count))
    reply = frame(struct.pack(f">BBB{count}H", UNIT_ID, 4, count * 2, *WORDS))
    before = (10, 10, 1, 100, 10)
    after = (10, 10, 1, 10, 10)
    with Path(__file__).with_name("paired.csv").open("w", encoding="utf-8", newline="") as out:
        writer = csv.writer(out, lineterminator="\n")
        writer.writerow(HEADER)
        for i, (key, name, kind, scale, unit, expected) in enumerate(POINTS):
            writer.writerow([
                key, name, "rtu", UNIT_ID, 4, START, count, START + i, kind, "AB",
                scale, unit, expected, 0, request, reply,
                "Synthetic v1", decode(reply, i, False, before[i]), unit,
                "Synthetic v2", decode(reply, i, i == 0, after[i]), unit,
            ])


if __name__ == "__main__":
    main()
