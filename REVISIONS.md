# Compare two decoder runs

[Try the two-run comparison](https://fuyazhou.github.io/modbus-proof/revisions.html). Swap the synthetic readings to see the cold case regress. The warm case still passes. The [fictional test specification and Python readers](examples/temperature/README.txt) are reproducible locally.

For a spreadsheet, download **Sample CSV**, replace the sample rows, then select **Open paired CSV**. See [the column guide and CLI](PAIRED.md). The three JSON downloads from a CSV import are generated locally. Keep the original CSV separately. Editing reference fields changes the baseline. Use the original fixed JSON suite for independent reruns or reserved patterns.

## Three JSON files

Use the same saved Proof v1 suite for both decoder versions. Follow [Collect a run](OBSERVATIONS.md#collect-a-run) twice, recording each decoder's own readings under a distinct run label. Keep the original suite and both `modbus-observations/1` files. Each must be a nonempty regular UTF-8 JSON file up to 4 MiB.

Run locally with Node.js 20 or later. No packages, network or device access are required.

```sh
node revisions.mjs suite.json before.json after.json
```

Argument order defines the direction of change. The tool reads the three files and prints one JSON report to standard output. To save it, redirect to a fresh filename. Shell redirection can truncate an existing file before Node starts.

## Read the verdict

| Exit | Verdict | Meaning |
| --- | --- | --- |
| 0 | PASS | Every current reading passed and all rows were resolved. Recovered cases are allowed. |
| 1 | FAIL | At least one current reading failed. All rows were resolved. |
| 2 | HOLD | Either run has incomplete evidence or the baseline needs review. This takes precedence over FAIL. |
| 3 | No report | Invalid command, unreadable file, invalid data, suite mismatch or repeated run. Diagnostics go to standard error. |

The `modbus-revisions/1` report includes the suite SHA-256, scope, full `before` and `after` comparison reports, one `changes` entry per distinct ID and `counts` for every transition. Changes follow suite order, then extra IDs in first-seen order across the two runs. ID and unit comparisons are case-sensitive. Each run is scored independently against the declared target and inclusive tolerance. Exact deltas can be decimal strings.

| Transition | Before | After |
| --- | --- | --- |
| RECOVERED | FAIL | PASS |
| REGRESSED | PASS | FAIL |
| STILL_FAILING | FAIL | FAIL |
| WITHIN | PASS | PASS |
| UNRESOLVED | Either run has a missing, null, extra or blocked reading, or the reference has a warning | Review both rows by ID |

A warning can hold a revision even when both individual reports say PASS. For example, an all-zero sample may leave byte order ambiguous. Inspect the nested rows for warnings, units, deltas and reasons. WITHIN allows different values within tolerance.

Both observations must identify the exact original suite bytes, including whitespace. Equal observation fingerprints or run labels identical after Unicode NFKC normalization and whitespace folding are rejected. Fingerprints identify files. They cannot authenticate authors or establish which decoder ran. Results cover supplied positive readings only. Verify parser execution, fault rejection and device compatibility separately. Reports contain readings, labels and identifiers, so review them before sharing.

## Use from Node.js

```js
import {readFile} from "node:fs/promises";
import {compareRuns} from "./revisions.mjs";

const files = ["suite.json", "before.json", "after.json"];
const inputs = await Promise.all(files.map(path => readFile(path)));
const report = await compareRuns(...inputs);
console.log(report.status, report.counts);
```

Pass original byte arrays (`Buffer` or `Uint8Array`). The promise resolves for PASS, FAIL and HOLD and rejects for invalid inputs. Preserve the top-level verdict when integrating with CI.
