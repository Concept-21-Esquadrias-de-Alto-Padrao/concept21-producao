import { describe, expect, it } from "vitest";
import { dateDaysBefore } from "./prod-dates";

describe("datas previstas da PROD", () => {
  it.each([
    ["2027-01-01", 1, "2026-12-31"],
    ["2027-01-04", 1, "2027-01-03"],
    ["2028-03-01", 1, "2028-02-29"],
    ["2027-01-07", 15, "2026-12-23"],
    ["2027-02-29", 1, null],
    ["", 1, null],
  ] as const)("calcula os dias corridos antes de %s", (entrega, dias, previsto) => {
    expect(dateDaysBefore(entrega, dias)).toBe(previsto);
  });
});
