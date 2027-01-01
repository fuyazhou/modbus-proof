# PyModbus version comparison on one synthetic RTU reply

**PASS.** [PyModbus 3.11.4](https://pypi.org/project/pymodbus/3.11.4/#files) and [3.17.0](https://pypi.org/project/pymodbus/3.17.0/#files) each matched all five reference values and units at zero tolerance. The comparison recorded five WITHIN and zero REGRESSED. Repeating the run produced byte-identical outputs.

| Address | Word | Conversion | Both releases |
| --- | ---: | --- | ---: |
| 8 | 65461 | INT16 → −75 × 0.1 | −7.5 degC |
| 9 | 342 | UINT16 × 0.1 | 34.2 kPa |
| 10 | 1478 | UINT16 × 1 | 1478 rpm |
| 11 | 263 | UINT16 × 0.01 | 2.63 A |
| 12 | 238 | UINT16 × 0.1 | 23.8 V |

## Reproduce

Run from this directory on a POSIX system with Python 3, uv and Node.js. The recorded run used CPython 3.12.13, uv 0.11.9 and Node.js 26.7.0. Run inside a checkout of this repository. The replay replaces the three generated result files in this directory. Setup needs Python 3.12 and access to PyPI or cached packages.

```sh
python3 replay.py
```

[replay.py](replay.py) installs each SHA-256-pinned PyPI wheel in a separate temporary uv environment. It extracts the single shared reply from [the public fixture](../../examples/five-point/paired.csv) and passes only its hexadecimal bytes to [decode.py](decode.py). The two versions require different RTU framer constructors. Both use PyModbus to parse the full unit 17 FC04 response and convert the words to signed or unsigned integers. The same separately coded register map supplies scaling and units using Python Decimal arithmetic.

[runs.json](runs.json) records the library outputs and scaled readings. [paired.csv](paired.csv) retains the reference columns and replaces all six synthetic observation columns with the two actual runs. [comparison.json](comparison.json) is the verifier output. To recheck the saved observations alone, run

```sh
node ../../revisions.mjs --csv paired.csv \
  --expect-suite 86ef4dd3173989c0f4dd4b995c40ae2c17ca5b4a70c7348ecf232dbf74d68dd4
```

The fixed suiteSha256 identifies the reference cases. The verifier checks supplied observations and cannot attest to parser execution. This positive control covers one valid synthetic reply with five single-word readings. No equipment connection, independent physical reference, fault handling, or broader device or upgrade compatibility was tested.
