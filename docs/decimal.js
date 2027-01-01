"use strict";
// Interpret each finite Number by its shortest decimal spelling, including float readings.
const DecimalProof = (() => {
  // Remove insignificant zeros without expanding exponents or parsing untrusted
  // strings as BigInts. A nonzero canonical coefficient has at most 17 digits.
  function parts(text) {
    const [mantissa, exponent = "0"] = text.split(/[eE]/);
    const dot = mantissa.indexOf(".");
    const fraction = dot < 0 ? 0 : mantissa.length - dot - 1;
    const digits = mantissa.replace(".", "");
    const first = digits.search(/[1-9]/);
    if (first < 0) return { coefficient: "0", power: 0 };
    let end = digits.length;
    while (digits[end-1] === "0") end--;
    return {
      coefficient: (text[0] === "-" ? "-" : "") + digits.slice(first, end),
      power: Number(exponent) - fraction + (digits.length - end)
    };
  }

  function matches(text, number) {
    if (!Number.isFinite(number)) return false;
    const a = parts(text), b = parts(String(number));
    return a.coefficient === b.coefficient && a.power === b.power;
  }

  function representable(token) {
    return typeof token === "string" &&
      /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(token) &&
      matches(token, Number(token));
  }

  function plain(coefficient, power) {
    if (coefficient === 0n) return "0";
    const sign = coefficient < 0n ? "-" : "";
    const digits = String(coefficient).slice(sign.length);
    if (power >= 0) return sign + digits + "0".repeat(power);
    const padded = digits.padStart(1-power, "0");
    const fraction = padded.slice(power).replace(/0+$/, "");
    return sign + padded.slice(0, power) + (fraction ? "." + fraction : "");
  }

  function compare(raw, scale, expected, tolerance) {
    const inputs = [raw, scale, expected, tolerance];
    if (!inputs.every(Number.isFinite)) return { value: NaN, delta: NaN, within: false };
    const [r, s, e, t] = inputs.map(n => parts(String(n)));
    // Only Number-derived powers reach this step, so alignment is bounded.
    const power = Math.min(r.power + s.power, e.power, t.power);
    const align = p => 10n ** BigInt(p - power);
    const scaled = BigInt(r.coefficient) * BigInt(s.coefficient) * align(r.power + s.power);
    const difference = scaled - BigInt(e.coefficient) * align(e.power);
    const distance = difference < 0n ? -difference : difference;
    const exactValue = plain(scaled, power), exactDelta = plain(distance, power);
    const value = Number(exactValue), delta = Number(exactDelta);
    const result = { value, delta, within: distance <= BigInt(t.coefficient) * align(t.power) };
    if (!matches(exactValue, value)) result.exactValue = exactValue;
    if (!matches(exactDelta, delta)) result.exactDelta = exactDelta;
    return result;
  }

  return { compare, representable };
})();
if (typeof module !== "undefined") module.exports = DecimalProof;
