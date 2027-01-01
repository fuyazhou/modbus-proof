# Compare your decoder with a saved suite

Use Node.js 20 or later. The CLI reads two local files and writes to standard output. It needs no packages, network connection or device access. Each input must be a regular UTF-8 JSON file of at most 4 MiB.

## Collect a run

Generate a blank observations file from the [five-point synthetic example](docs/telegraf.json).

```sh
node observations.mjs docs/telegraf.json --template > actual.json
```

The CLI first replays the suite with the reference decoder. If any reference case fails, it exits with code 1 and emits no template. Use `node cli.mjs docs/telegraf.json` to diagnose a reference failure. Shell redirection truncates its destination, so choose a fresh filename for each run.

Feed the same stored exchanges to your decoder. Give the run a descriptive label, such as `Parser 2.4, TCP loopback`. Fill in the values and units your decoder actually reported for each case ID. For example, if the decoder returned 230.5 volts, the first reading would be

```json
{"id":"p001","unit":"V","value":230.5}
```

Keep the template's `schema` and `suiteSha256` unchanged. The SHA-256 digest identifies the exact suite bytes, including whitespace and line endings. It cannot establish who produced a reading. Copying expected values into the template would bypass the decoder under test.

- Use one unique ID per reading. Order is irrelevant. The limit is 1,000 readings.
- Supply a finite JSON number in engineering units. Leave unavailable values as `null`. A zero is a real observation.
- Use the exact unit text your decoder returned. The comparison performs no unit conversion or scaling.
- Preserve the generated field names. Unknown fields, duplicate keys, duplicate IDs and numeric precision loss are input errors.

## Compare and publish CI results

Choose one output format per invocation. The default shows the verdict, counts and any rows that need attention.

```sh
node observations.mjs docs/telegraf.json actual.json
node observations.mjs docs/telegraf.json actual.json --json > comparison.json
node observations.mjs docs/telegraf.json actual.json --junit > results.xml
```

| Exit code | Meaning |
| --- | --- |
| 0 | Template generated, or PASS. Every case passed reference replay and matched the observed unit and inclusive tolerance. |
| 1 | FAIL. A value fell outside tolerance or a unit differed. |
| 1 | HOLD. A reference check failed, a reading was missing or null, or an extra ID appeared. HOLD takes precedence over FAIL. |
| 2 | Invalid command or input, including a suite fingerprint mismatch. Diagnostics go to standard error. No report is produced. |

Keep the CLI exit status as the CI step result. Configure the test report collector to run even when the comparison fails. JUnit emits a test for each suite case and each extra ID. FAIL, MISSING, EXTRA and BLOCKED all produce failure elements. The suite properties record the verdict, digest and warning count.

JSON includes per-row reasons, deltas where available and any reference warnings. Review warnings before sign-off even on a PASS. Reports omit the original request and reply fields but can reveal labels, identifiers, values and units. Check them before sharing. A PASS covers only the supplied observations and suite.

The comparison JSON and JUnit properties identify both input files by SHA-256. Whitespace changes the fingerprints. They do not authenticate the sender or prove which program ran. Preserve the exact inputs in a private location. A numeric pass with a warning deserves review. For example, an all-zero sample cannot distinguish byte orders. Check the per-case warning in JSON, the REVIEW line in text or the JUnit system-out element.

## One temperature read, two outcomes

From [Engineering Desk](https://fuyazhou.github.io/engineering-desk/?plan=suite), expand **Replay files and results**. Open suite.json and readings.json in the comparison page. Both reader modes yield 23.5 °C. Only the separate fault records distinguish the missed checksum. Match each negative.json entry by id and reason to its rejections.json id and variant. In the simulated faulty run, crc is marked accepted. Keep both checks together when reviewing an external parser.

The scope links carry no evidence. TCP, mixed suites, the bundled four-model manual collection and more than ten distinct RTU register interpretations go to custom review. Check the actual device and configuration count before requesting a fixed review.
