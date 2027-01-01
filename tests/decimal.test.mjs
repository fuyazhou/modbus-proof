import test from "node:test";
import assert from "node:assert/strict";
import decimal from "../docs/decimal.js";
const {compare, representable} = decimal;

test("decimal comparison includes both tolerance boundaries", () => {
  assert.deepEqual(compare(3, 0.1, 0.3, 0), {value:0.3, delta:0, within:true});
  assert.deepEqual(compare(-3, 0.1, -0.2, 0.1), {value:-0.3, delta:0.1, within:true});
  assert.deepEqual(compare(-3, -0.1, 0.4, 0.1), {value:0.3, delta:0.1, within:true});
  assert.equal(compare(3, 0.1, 0.4, 0.09999999999999999).within, false);
  assert.deepEqual(compare(0xffffffff, 1e-9, 4, 0.294967295),
    {value:4.294967295, delta:0.294967295, within:true});
});

test("comparison retains information hidden by numeric display", () => {
  assert.deepEqual(compare(-2.7755575615628914e-17, 1, 1, 1), {
    value:-2.7755575615628914e-17, delta:1, within:false,
    exactDelta:"1.000000000000000027755575615628914"
  });
  assert.deepEqual(compare(3, 3002399751580331, 9007199254740992, 0), {
    value:9007199254740992, delta:1, within:false, exactValue:"9007199254740993"
  });
  assert.deepEqual(compare(-3, 0.33333333333333337, 0, 1), {
    value:-1, delta:1, within:false,
    exactValue:"-1.00000000000000011", exactDelta:"1.00000000000000011"
  });
});

test("extreme products retain exact strings and comparison outcome", () => {
  const tiny = compare(5e-324, 0.1, 0, 0);
  assert.equal(tiny.within, false);
  assert.equal(tiny.value, 0);
  assert.equal(tiny.exactValue, "0." + "0".repeat(324) + "5");
  const huge = compare(1e300, 1e300, 0, Number.MAX_VALUE);
  assert.equal(huge.within, false);
  assert.equal(huge.value, Infinity);
  assert.equal(huge.exactValue, "1" + "0".repeat(600));
});

test("tokens must preserve the decimal quantity when converted to Number", () => {
  for (const token of ["-0", "+.10", "01.", "1.e+2", "-.5E-3", "00012300e-5",
    "9007199254740992", "9007199254740994", "5e-324", "1.7976931348623157e308"])
    assert.equal(representable(token), true, token);
  for (const token of ["", ".", "1e", " 1", "0x1", "Infinity", "NaN", "1e309",
    "1e-324", "-4.9e-324", "9007199254740993", "0.10000000000000001", "1.0000000000000001"])
    assert.equal(representable(token), false, token);
});

test("large zero runs and exponents require no exponent expansion", () => {
  const zeros = "0".repeat(100000), nines = "9".repeat(100000);
  assert(representable("1" + zeros + "e-100000"));
  assert(representable("0e" + nines));
  assert(representable(".1e+" + zeros + "1"));
  assert(!representable("1e-" + nines));
  assert(!representable("1." + zeros + "1"));
  assert(!representable("1" + zeros + "x"));
});

test("nonfinite raw readings cannot pass as zero", () => {
  for (const raw of [NaN, Infinity, -Infinity])
    assert.deepEqual(compare(raw, 1, 0, 0), {value:NaN, delta:NaN, within:false});
});
