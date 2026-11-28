import { describe, expect, it } from "vitest";
import type { Entry } from "../src/lib/budget";
import { planGap, transferred } from "../src/lib/link";

const sent = (id: number, date: string, amount: number): Entry =>
  ({ id, date, type: "invest", amount, category: 5, to_category: null, account: 1, to_account: null, source: "", incidental: false, reconcile: false, batch: "", note: "", op: `op${id}` }) as Entry;
const other = (id: number, date: string): Entry =>
  ({ id, date, type: "expense", amount: 10, category: 1, to_category: null, account: 1, to_account: null, source: "", incidental: false, reconcile: false, batch: "", note: "", op: null }) as Entry;

describe("transfers to the portfolio", () => {
  it("sums what was sent in the cycle that contains today, and names the last transfer's cycle", () => {
    const entries = [sent(1, "2026-10-28", 2000), other(2, "2026-11-26"), sent(3, "2026-11-28", 3000), sent(4, "2026-12-03", 1050)];
    const out = transferred(entries, 25, "2026-12-05");
    // payday 25: today (5 Dec) is in 25 Nov – 24 Dec; the 28 Nov and 3 Dec transfers count, the October one does not
    expect(out.this_cycle).toBe(4050);
    expect(out.last).toEqual({ date: "2026-12-03", amount: 1050, cycle: { start: "2026-11-25", end: "2026-12-24" } });
  });

  it("is empty when nothing was ever sent", () => {
    expect(transferred([other(1, "2026-11-26")], 25, "2026-11-28")).toEqual({ this_cycle: 0, last: null });
  });

  it("keeps the earlier cycle's transfer out of this cycle but still reports it as the last", () => {
    const out = transferred([sent(1, "2026-10-28", 2000)], 25, "2026-11-28");
    expect(out.this_cycle).toBe(0);
    expect(out.last?.cycle).toEqual({ start: "2026-10-25", end: "2026-11-24" });
  });

  it("orders by date, then by id, when several were sent on one day", () => {
    const out = transferred([sent(9, "2026-11-28", 100), sent(7, "2026-11-28", 250)], 25, "2026-11-28");
    expect(out.last?.amount).toBe(100);
    expect(out.this_cycle).toBe(350);
  });
});

describe("plan against what arrived", () => {
  it("says nothing until something arrived", () => {
    expect(planGap(2000, 0)).toEqual({ kind: "none" });
  });
  it("calls a difference under half a pound the same", () => {
    expect(planGap(2000, 2000.3)).toEqual({ kind: "same" });
  });
  it("reports more and less with the size of the gap", () => {
    expect(planGap(2000, 4050)).toEqual({ kind: "more", by: 2050 });
    expect(planGap(2000, 1200)).toEqual({ kind: "less", by: 800 });
  });
});
