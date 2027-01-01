# Compare two decoder runs in one CSV

In the [comparison page](https://fuyazhou.github.io/modbus-proof/revisions.html), choose **Sample CSV** for a template, then **Open paired CSV** to load a file. Files stay local. The [synthetic temperature example](examples/temperature/paired.csv) shows how a signed decoder fixes the cold reading while the warm reading stays within tolerance.

From the repository root with Node.js 20 or later, run the same comparison offline.

```sh
node revisions.mjs --csv examples/temperature/paired.csv
```

Expect PASS with one RECOVERED case and one WITHIN case. The CLI prints the same [JSON report and exit codes](REVISIONS.md#read-the-verdict) as the three-file command. PASS exits 0, FAIL exits 1 and HOLD exits 2. Invalid input exits 3 with a diagnostic on standard error and no report.

## Prepare the file

Each generated JSON file must also fit within 4 MiB. Save a UTF-8 CSV up to 4 MiB with 1–1,000 data rows. Keep this header and column order.

```csv
id,name,transport,unitId,fc,start,count,address,type,order,scale,unit,expected,tolerance,request,reply,beforeRun,beforeValue,beforeUnit,afterRun,afterValue,afterUnit
```

- Use one unique ID per case. Include the full request and reply in hex with RTU CRC or TCP MBAP. Use zero-based register addresses. Set the expected value and inclusive tolerance independently of either decoder.
- Repeat the same two distinct run labels on every row. Record each decoder's actual value and unit. Units are case-sensitive. All three unit fields are required even when a reading is missing.
- Leave a missing `beforeValue` or `afterValue` empty. It becomes `null` and triggers HOLD. Use JSON numbers with a decimal point where needed, without surrounding spaces. Quote fields containing commas and double any embedded quotes.

The report fingerprints the generated suite and observations. These digests cannot establish provenance or prove which decoder ran. Keep the original files. Use the [three JSON files](REVISIONS.md) when you need to verify an existing suite fingerprint, represent extra IDs or declare reserved `invalid` patterns. CSV has no field for those patterns.

## Keep case coverage fixed

Each standalone CSV defines its own reference. Removing a row removes the check too. Keep all expected rows and leave missing readings blank. Verify case coverage and reference data independently before accepting the first file.

In the browser, select **Lock CSV reference** on the reviewed result. Open the next paired CSV in the same tab. The lock checks the generated reference, including row order, names, units, raw frames, scale, targets and tolerances. Build labels, observed units and values may change. Clear files or reload to unlock.

For CI, store the approved report’s lowercase 64-character `suiteSha256` separately. Do not regenerate the expected fingerprint from each incoming CSV. Supply it on every comparison.

```sh
node revisions.mjs --csv candidate.csv --expect-suite "$APPROVED_SUITE_SHA256"
```

A mismatched or malformed fingerprint exits 3 without a report. A matching fingerprint only establishes that the generated reference is unchanged.

## When both builds pass four out of five

[Try the five-point regression](https://fuyazhou.github.io/modbus-proof/revisions.html?demo=regression). Both synthetic decoders read one saved FC04 reply. The newer decoder fixes the signed temperature, but the current moves from 2.63 A to 26.3 A against a fixed 2.63 A target. Pressure, speed and voltage remain within tolerance. Counting failures alone hides this exchange.

[Download the CSV](examples/five-point/paired.csv) or regenerate it with `python3 examples/five-point/make.py`. Run `node revisions.mjs --csv examples/five-point/paired.csv`. Expect exit code 1, one recovered reading, one regression and three readings within tolerance. All register data and targets are fictional. No device or production test is involved.

## A control with two PyModbus releases

[Reproduce the independent software runs](examples/version-controls/README.md) on the same five-point response. The two installed versions returned the same register values. Both mapped runs passed all five reference checks. The deliberately incorrect readings in the regression exercise come from separate synthetic decoders.
