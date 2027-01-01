Synthetic RTU temperature trial

This fictional specification defines a single temperature point at unit 1,
FC04, zero-based input register 0. Read one signed 16-bit word, high byte
first (AB). Each count represents 0.1 °C. Use zero tolerance.

  cold   FF 85   -12.3 °C   example with the sign bit set
  warm   00 D9   +21.7 °C   control with the sign bit clear

The data bytes and expected values are independent literals. make.py adds
the RTU request, reply header and CRCs. Both readers unpack bytes 3 and 4
of each saved reply and divide by ten. Only the struct format changes.
Unsigned reader (>H) interprets FF 85 as 65413 and reports 6541.3 °C.
Signed reader (>h) interprets it as -123 and reports -12.3 °C. Both report
21.7 °C for warm. The suite digest ties each run to the same file bytes.

From this directory, run the following commands separately. Python 3.8+
regenerates suite.json, before.json and after.json beside make.py. The
commands use the Node.js CLI in this repository.

  python3 make.py
  node ../../observations.mjs suite.json before.json
  node ../../observations.mjs suite.json after.json

Expect exit 1 with only cold failing, then exit 0 with both cases passing.

  node ../../revisions.mjs suite.json before.json after.json
  node ../../revisions.mjs suite.json after.json before.json

Expect exit 0 (cold recovered), then exit 1 (cold regressed).
See docs/revisions.html in the repository root for the browser version.

All inputs are invented. No device, network, customer data or third-party
examples are involved. This demonstrates a software decoding difference
on two valid replies. Neither reader checks malformed frames. The result
does not establish hardware compatibility or validate a production driver.
