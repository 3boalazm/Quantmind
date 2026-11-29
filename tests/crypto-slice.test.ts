import { describe, expect, it } from "vitest";
import { cryptoSlice } from "../src/lib/crypto-slice";
import type { BookResult } from "../src/lib/lab";

const book = (over: Partial<BookResult>): BookResult => ({ id: "A", value: 0, btc_value: 0, cash: 0, units_btc: 0, paid: 0, nav: 1, max_drawdown: 0, btc_drawdown: null, xirr: null, deposits: 0, idle_months: 0, cash_share: 0, vs_shadow: 0, ...over });

describe("cryptoSlice", () => {
  it("carries the monthly share and the lock, with no paper figures before a deposit day has closed", () => {
    expect(cryptoSlice({ deposit: 1000 }, true, { asof: null, paid: 0, books: [] })).toEqual({ monthly: 1000, locked: true, paper: null });
    expect(cryptoSlice({ deposit: 1000 }, false, null)).toEqual({ monthly: 1000, locked: false, paper: null });
  });

  it("reports what was paid in on paper and the lowest and highest book value", () => {
    const lab = { asof: "2027-02-28", paid: 3000, books: [book({ id: "A", value: 2800, deposits: 3 }), book({ id: "B", value: 3150, deposits: 3 }), book({ id: "C", value: 3010, deposits: 2 })] };
    expect(cryptoSlice({ deposit: 1000 }, true, lab).paper).toEqual({ asof: "2027-02-28", deposits: 3, paid: 3000, low: 2800, high: 3150 });
  });
});
