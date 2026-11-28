import { describe, expect, it } from "vitest";
import type { Entry } from "../src/lib/budget";
import { checkLink, NOTE_FROM_BUDGET, NOTE_TO_BUDGET, planGap, placeOf, transferred, withdrawn, type LinkedRow } from "../src/lib/link";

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

const back = (id: number, date: string, amount: number): Entry =>
  ({ id, date, type: "income", amount, category: null, to_category: null, account: 1, to_account: null, source: "portfolio", incidental: false, reconcile: false, batch: "", note: "", op: `op${id}` }) as Entry;

describe("cash taken back from the portfolio", () => {
  it("is summed apart from what was sent, in the cycle that contains today", () => {
    const entries = [sent(1, "2026-11-28", 3000), back(2, "2026-11-29", 500), back(3, "2026-10-02", 900)];
    expect(withdrawn(entries, 25, "2026-12-01")).toEqual({
      this_cycle: 500,
      last: { date: "2026-11-29", amount: 500, cycle: { start: "2026-11-25", end: "2026-12-24" } },
    });
    expect(transferred(entries, 25, "2026-12-01").this_cycle).toBe(3000);
  });

  it("is empty when nothing was taken back", () => {
    expect(withdrawn([sent(1, "2026-11-28", 3000)], 25, "2026-11-28")).toEqual({ this_cycle: 0, last: null });
  });
});

describe("the portfolio as a place", () => {
  it("splits the value into cash waiting and assets held, so nothing is counted twice", () => {
    const place = placeOf(10500, 2500);
    expect(place).toEqual({ cash: 2500, invested: 8000 });
    expect(place.cash + place.invested).toBe(10500);
  });
  it("never reports a negative part", () => {
    expect(placeOf(100, 250)).toEqual({ cash: 250, invested: 0 });
    expect(placeOf(0, -3)).toEqual({ cash: 0, invested: 0 });
  });
});

const row = (id: number, type: string, date: string, amount: number, note: string, op: string | null): LinkedRow => ({ id, type, date, amount, note, op });

describe("the budget and the portfolio agree", () => {
  it("passes when every transfer and withdrawal has its twin with the same amount", () => {
    const entries = [sent(1, "2026-11-28", 3000), back(2, "2026-11-29", 500)];
    const rows = [row(10, "deposit", "2026-11-28", 3000, NOTE_FROM_BUDGET, "op1"), row(11, "withdraw", "2026-11-29", 500, NOTE_TO_BUDGET, "op2"), row(12, "deposit", "2026-11-01", 800, "", "x")];
    const out = checkLink(entries, rows);
    expect(out.ok).toBe(true);
    expect(out.issues).toEqual([]);
    expect(out.sent).toEqual({ budget: 3000, portfolio: 3000 });
    expect(out.returned).toEqual({ budget: 500, portfolio: 500 });
  });

  it("flags a transfer whose deposit is missing, and shows it as a gap between the two sums", () => {
    const out = checkLink([sent(1, "2026-11-28", 3000)], []);
    expect(out.ok).toBe(false);
    expect(out.issues.map((i) => i.kind)).toEqual(["deposit_missing"]);
    expect(out.sent).toEqual({ budget: 3000, portfolio: 0 });
  });

  it("flags a withdrawal whose twin is missing", () => {
    const out = checkLink([back(2, "2026-11-29", 500)], []);
    expect(out.issues.map((i) => i.kind)).toEqual(["withdrawal_missing"]);
    expect(out.returned).toEqual({ budget: 500, portfolio: 0 });
  });

  it("flags amounts that differ, but not a rounding hair", () => {
    const entries = [sent(1, "2026-11-28", 3000), sent(3, "2026-11-30", 100)];
    const rows = [row(10, "deposit", "2026-11-28", 2900, NOTE_FROM_BUDGET, "op1"), row(11, "deposit", "2026-11-30", 100.004, NOTE_FROM_BUDGET, "op3")];
    const out = checkLink(entries, rows);
    expect(out.issues.map((i) => i.kind)).toEqual(["amount"]);
  });

  it("flags a deposit that says it came from the budget when the budget has no transfer for it", () => {
    const out = checkLink([], [row(10, "deposit", "2026-11-28", 700, NOTE_FROM_BUDGET, "lonely")]);
    expect(out.issues.map((i) => i.kind)).toEqual(["deposit_orphan"]);
    const wd = checkLink([], [row(11, "withdraw", "2026-11-29", 90, NOTE_TO_BUDGET, "lonely2")]);
    expect(wd.issues.map((i) => i.kind)).toEqual(["withdrawal_orphan"]);
  });

  it("leaves ordinary deposits and withdrawals alone", () => {
    const out = checkLink([], [row(1, "deposit", "2026-11-01", 5000, "إنستا باي", "a"), row(2, "withdraw", "2026-11-02", 100, "", "b")]);
    expect(out.ok).toBe(true);
  });

  it("lists problems oldest first", () => {
    const out = checkLink([sent(1, "2026-11-30", 10), sent(2, "2026-11-02", 20)], []);
    expect(out.issues.map((i) => i.date)).toEqual(["2026-11-02", "2026-11-30"]);
  });
});
