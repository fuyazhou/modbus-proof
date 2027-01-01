# Modbus Proof

Run regression checks on stored Modbus RTU and TCP reads in a browser or from a command line. Both entry points use [docs/core.js](docs/core.js). No dependencies are required at runtime. No serial ports, sockets, analytics or accounts are used. Use only synthetic or authorized, sanitized data. Treat downloaded suites and reports as sensitive if they contain real frames.

## Workbench

Open [docs/index.html](docs/index.html) locally in a modern browser, or serve the contents of `docs/` as a static site. No build is required. For GitHub Pages, use the main branch and /docs.

1. The synthetic demo opens with two passes and a failed frequency check. The reply contains the bytes `00 00 42 48`. Set the first point's byte order to `CDAB` and run again to obtain 50 Hz.
2. Duplicate a case, edit its contract and paste the complete request and reply. Alternatively, import a version 1 suite from a file or the clipboard. Loading a suite replaces the current cases.
3. Run the suite. Look for the first failing case or jump between failures. Edits invalidate results until the next run. Fix invalid inputs before export.
4. **Save suite** produces a rerunnable input. **Report JSON** includes the suite and individual findings. **Print / PDF** produces the complete engineering report, including the frames. Changes live in memory only.

For an initial support discussion, expand **Share counts without frames**. The optional text note includes only aggregate case counts and fixed guidance. It omits suite names, case IDs, values, addresses and raw frames. Review the preview before sending it anywhere. The full JSON and print exports still include raw inputs. TCP, mixed and larger suites link to individual scoping. The standard RTU review covers a single model and configuration with up to ten points.

### Reproduce a TCP mismatch

[Open the TCP example](https://fuyazhou.github.io/modbus-proof/?demo=tcp) or select **TCP example**. The voltage reply belongs to transaction 41 and the request to 42. Matching value bytes are insufficient. The frequency case contains the correct response for the same block. Copy that complete reply into the voltage case and run again. On actual jobs, preserve the originals and find the correct request and response from the same connection. Never rewrite a transaction identifier to obtain a pass.

The [five-point sample](docs/telegraf.json) was recorded with Telegraf 1.41.0 on a local software loopback using synthetic readings. Two block reads cover voltage, temperature, counter, frequency and power. Run `node cli.mjs docs/telegraf.json` or import the file in the browser. No real meter was tested.

## Command line

Use Node.js 20 or later. Copy this passing example to `suite.json` or use a saved suite.

```json
{
  "version": 1,
  "name": "Synthetic voltage",
  "cases": [
    {
      "id": "v1",
      "name": "Phase voltage",
      "unitId": 1,
      "fc": 4,
      "start": 0,
      "count": 2,
      "address": 0,
      "type": "float32",
      "order": "ABCD",
      "scale": 1,
      "unit": "V",
      "expected": 230.5,
      "tolerance": 0.1,
      "request": "01 04 00 00 00 02 71 CB",
      "reply": "01 04 04 43 66 80 00 6F DF"
    }
  ]
}
```

```sh
node cli.mjs suite.json
node cli.mjs suite.json --json > report.json
```

Exit code **0** means every case passed. **1** means at least one check failed, including malformed or mismatched frame bytes. **2** indicates an invalid suite, unreadable file or usage error. Check the exit code before using output in a pipeline. Errors for invalid inputs go to stderr. The JSON report contains `engine`, `suite`, `pass`, `passed`, `failed` and ordered `results`. A result includes its ID, pass flag, errors and, when available, wire bytes, canonical bytes, raw number, scaled value and absolute error. Use the nested `suite` to repeat a run.

### Input contract

Use a UTF-8 JSON object up to 4 MiB with 1–1,000 cases. All keys shown above are required. Duplicate and unknown keys are rejected. The optional case keys are `invalid` and `transport`. Older engines that support only RTU reject the new field.

| Field | Meaning |
| --- | --- |
| name, unit | Nonblank labels up to 200 characters. Use a short engineering unit such as V or a dimensionless marker. |
| id | Unique within the suite, 1–100 ASCII letters, digits, dots, hyphens or underscores. |
| transport | `rtu` (default) or `tcp`. Cases in one suite may use different transports. |
| unitId, fc | RTU unicast unit 1–247 or TCP unit 0–255. Use 3 for holding registers or 4 for input registers. |
| start, count | Zero-based PDU start and block size of 1–125 registers. The last address must fit in 16 bits. |
| address | Absolute zero-based point address within the requested block. The entire field must fit. |
| type, order | uint16 or int16 with AB or BA. uint32, int32 or IEEE float32 with ABCD, CDAB, BADC or DCBA. Letters describe wire order, with A most significant. |
| scale, expected, tolerance | Finite numbers. Multiply the decoded value by nonzero scale. Compare the absolute difference from expected with nonnegative tolerance, inclusive. Calculations use JavaScript binary64. Allow for rounding when specifying tolerance. |
| invalid | Optional list of up to 256 reserved wire patterns in contiguous hex, for example `["FFFF","FFFE"]` for a 16-bit point. A match always fails. |
| request, reply | Complete RTU frames in hex, including low-byte-first CRC, or complete TCP application messages with a seven-byte MBAP header and no CRC. Whitespace may separate whole bytes. Maximum 2,048 characters each. |

Each case checks one point. Repeat a frame pair under separate IDs for multiple points. The engine checks both RTU CRCs or both TCP headers, unit and function, request start and quantity, reply byte count and frame lengths before decoding. Exceptions fail. Non-finite and underflowed readings fail. A matching value alone cannot prove that a map is correct. For example, zero may look identical under multiple word orders. Include distinct test patterns and independently review the source map, expected values and tolerances. A pass covers only these stored pairs. It gives no assurance of device compatibility, timing, electrical conditions or behavior under load.

TCP checks require protocol ID zero, exact length, matching transaction IDs and strict unit ID agreement, even when a direct device ignores unit addressing. A matching transaction ID is reported as `transactionId` when available. These checks assume one pre-paired exchange. They do not reconstruct TCP streams, associate connections or detect a stale response with a reused transaction ID. Reassemble application messages before use and omit Ethernet, IP and TCP headers. See the [TCP/IP implementation guide, sections 3.1 and 4.4.1.3](https://www.modbus.org/docs/Modbus_Messaging_Implementation_Guide_V1_0b.pdf).

See the Modbus Organization's [application protocol V1.1b3, sections 6.3 and 6.4](https://www.modbus.org/file/secure/modbusprotocolspecification.pdf) and [serial line guide V1.02](https://www.modbus.org/modbus-specifications). Device-specific scaling and multi-register interpretation must come from the applicable device manual.

## Generate an illustrative suite from device profiles

```sh
node pack.mjs data/devices.json > suite.json && node cli.mjs suite.json
node pack.mjs data/devices.json --transport all > mixed.json && node cli.mjs mixed.json
```

Supply a trusted DEVICES JSON array. The generator uses `slug` as the case ID and combines `manufacturer`, `model` and `point.name` into a label. The default is RTU. Set `--transport tcp` or `--transport all` to include TCP examples. Profiles outside the selected transports, unknown transports and null points are skipped with counts on stderr. A point must supply `unit`, `fc`, `address`, `type`, `order`, `scale`, `raw` (wire data hex) and `value` (a nonzero illustrative engineering value). Optional `invalid` patterns are retained.

The generator constructs minimal synthetic reads using illustrative unit 1 (unit 3 for [SMA Sunny WebBox](https://files.sma.de/downloads/WEBBOX-MODBUS-TB-en-19.pdf#page=13) v1.9 inverter examples), adds RTU CRCs or TCP headers with transaction ID 1 and replays the entire suite before emitting JSON. It uses absolute tolerance equal to the magnitude of the expected reading times 1e-6 for float32 or 1e-14 for integers. Review tolerances for your application. Generated reads check internal consistency only. They are neither captures nor evidence of a particular device's configured unit ID. An empty or inconsistent pack exits with code 2.

## QA

```sh
node --test tests/*.test.mjs
# Optional browser checks with Playwright and Chromium installed
node tests/browser.mjs
```

Set `NODE_PATH` to a shared node_modules directory and `CHROMIUM_PATH` to a Chromium executable if needed. Browser checks exercise local files, desktop and mobile layouts, edits, invalid imports, inert HTML labels, exports, printing and CLI parity. If present, `qa-local/examples.json` is also imported and checked. Screenshots and local test exports stay in ignored `qa-local/`. Keep private inputs outside the public site.
