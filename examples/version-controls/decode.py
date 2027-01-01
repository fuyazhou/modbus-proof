"""Decode a complete valid RTU response given as hex."""
from decimal import Decimal
from importlib.metadata import version
import json
import platform
import sys
from pymodbus.client.mixin import ModbusClientMixin as Client
from pymodbus.framer import FramerRTU

# Independent configuration, starting at register 8.
points = [
    ("temp", "INT16", "0.1", "degC"),
    ("pressure", "UINT16", "0.1", "kPa"),
    ("speed", "UINT16", "1", "rpm"),
    ("current", "UINT16", "0.01", "A"),
    ("voltage", "UINT16", "0.1", "V"),
]
release = version("pymodbus")
if release == "3.11.4":
    from pymodbus.pdu import DecodePDU
    framer = FramerRTU(DecodePDU(False))
elif release == "3.17.0":
    framer = FramerRTU(False, None)
else:
    raise ValueError(release)

frame = bytes.fromhex(sys.argv[1])
used, response = framer.handleFrame(frame, 17, 0)
if used != len(frame) or not response or (response.dev_id, response.function_code) != (17, 4):
    raise ValueError("Expected one complete unit 17 FC04 response")
values = {}
for word, (key, kind, scale, unit) in zip(response.registers, points, strict=True):
    raw = Client.convert_from_registers([word], Client.DATATYPE[kind])
    values[key] = dict(raw=raw, value=str(Decimal(raw) * Decimal(scale)), unit=unit)
print(json.dumps(dict(python=platform.python_version(), pymodbus=release,
                      registers=response.registers, readings=values)))
