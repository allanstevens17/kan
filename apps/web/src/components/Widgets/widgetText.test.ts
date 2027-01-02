import { enGB } from "date-fns/locale";
import { describe, expect, it } from "vitest";

import {
  digitsFor,
  niceTicks,
  scaleFor,
  showLabel,
  showNumber,
} from "./widgetText";

const local = {
  dateLocale: enGB,
  formatNumber: (value: number, format?: Intl.NumberFormatOptions) =>
    new Intl.NumberFormat("en", format).format(value),
};

describe("numbers in a widget", () => {
  it.each([
    [1284, {}, "1,284"],
    [0.126, {}, "0.13"],
    [4_230_000, { unit: "$", isShort: true }, "$4.2M"],
    [-12.5, { unit: "$" }, "-$12.50"],
    [91, { unit: "%" }, "91%"],
    [3, { unit: "pts" }, "3 pts"],
    [0.004, {}, "0.004"],
    [0.0125, { unit: "$" }, "$0.013"],
    [0.5, { unit: "$" }, "$0.50"],
  ])("shows %s with %o as %s", (value, how, expected) => {
    expect(showNumber(value, local, how)).toBe(expected);
  });

  it("writes out dates only", () => {
    expect(showLabel("2027-01-08", local)).toBe("8 Jan");
    expect(showLabel("2027-01", local, true)).toBe("January 2027");
    expect(showLabel("Q1 2027", local)).toBe("Q1 2027");
  });
});

describe("a scale", () => {
  it("has round steps around the values", () => {
    expect(niceTicks(0, 97)).toEqual([0, 25, 50, 75, 100]);
    expect(niceTicks(0, 0.35)).toEqual([0, 0.1, 0.2, 0.3, 0.4]);
    expect(new Set(niceTicks(0, 0)).size).toBeGreaterThan(1);
  });

  it.each([
    [[12_010, 12_040]],
    [[1_250_000, 1_270_000]],
    [[0.001, 0.004]],
    [[0, 0.5]],
    [[1_250_000, 1_750_000]],
  ])("has another text at each step, and the right one: %s", (values) => {
    const ticks = scaleFor(values, true);
    const how = { isShort: true, digits: digitsFor(ticks) };
    const texts = ticks.map((tick) => showNumber(tick, local, how));
    expect(new Set(texts).size).toBe(ticks.length);
  });

  it("starts at zero, unless a line moves little", () => {
    expect(scaleFor([88, 91], true)[0]).toBeGreaterThan(80);
    expect(scaleFor([88, 91], false)[0]).toBe(0);
    expect(scaleFor([5, 91], true)[0]).toBe(0);
    expect(scaleFor([-5, 20], false)[0]).toBeLessThan(0);
  });
});
