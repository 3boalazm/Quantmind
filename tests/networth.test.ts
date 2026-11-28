import { describe, expect, it } from "vitest";
import { budgetTotal, netWorth } from "../src/lib/networth";
import { line } from "./_budget-fixture";

const TODAY = "2026-11-29";
const pay = line("income", "2026-09-10", 10000, { account: 1, source: "salary" });
const spend = line("expense", "2026-10-12", 1500, { category: 1, account: 1 });
// money crossing to the portfolio: leaves the account, arrives as portfolio cash
const cross = line("invest", "2026-10-20", 3000, { category: 4, account: 1 });
const back = line("income", "2026-11-10", 500, { account: 1, source: "portfolio" });

/** A portfolio worth its deposits and withdrawals, plus 100 growth from 1 Nov. */
const portfolioAt = (asof: string) => (asof >= "2026-10-20" ? 3000 : 0) - (asof >= "2026-11-10" ? 500 : 0) + (asof >= "2026-11-01" ? 100 : 0);

describe("net worth", () => {
  it("adds the budget's accounts as they stood on the day", () => {
    expect(budgetTotal([pay, spend, cross], "2026-10-15")).toBe(8500);
    expect(budgetTotal([pay, spend, cross], "2026-10-31")).toBe(5500);
  });

  it("gives a point for each month-end since the first activity, and one for today", () => {
    const { series } = netWorth([pay, spend, cross, back], portfolioAt, "2026-09-10", TODAY);
    expect(series.map((p) => p.date)).toEqual(["2026-09-30", "2026-10-31", TODAY]);
    expect(series.map((p) => p.total)).toEqual([10000, 8500 - 3000 + 3000, 5500 + 500 + 3000 - 500 + 100]);
  });

  it("does not move when money only crosses between the two sides", () => {
    const before = netWorth([pay, spend], (asof) => 0 * asof.length, "2026-09-10", TODAY).series;
    const after = netWorth([pay, spend, cross], (asof) => (asof >= "2026-10-20" ? 3000 : 0), "2026-09-10", TODAY).series;
    expect(after.map((p) => p.total)).toEqual(before.map((p) => p.total));
    expect(after[1].budget).toBe(before[1].budget - 3000);
    expect(after[1].portfolio).toBe(3000);
  });

  it("does not move when cash is taken back from the portfolio either", () => {
    const base = [pay, cross];
    const without = netWorth(base, (asof) => (asof >= "2026-10-20" ? 3000 : 0), "2026-09-10", TODAY).now.total;
    const withBack = netWorth([...base, back], (asof) => (asof >= "2026-10-20" ? 3000 : 0) - (asof >= "2026-11-10" ? 500 : 0), "2026-09-10", TODAY).now.total;
    expect(withBack).toBe(without);
  });

  it("changes with earning, spending and the price of what is held", () => {
    const { now, previous, change } = netWorth([pay, spend, cross, back], portfolioAt, "2026-09-10", TODAY);
    expect(previous?.total).toBe(8500);
    expect(change).toBe(now.total - 8500);
    expect(now.total).toBe(8600); // 10000 salary - 1500 spent + 100 growth; the crossings in both directions cancel
  });

  it("is just today when nothing happened before this month, or nothing exists yet", () => {
    expect(netWorth([], () => 0, null, TODAY).series).toHaveLength(1);
    expect(netWorth([], () => 0, null, TODAY)).toMatchObject({ previous: null, change: null, now: { total: 0 } });
    expect(netWorth([pay], () => 0, TODAY, TODAY).series.map((p) => p.date)).toEqual([TODAY]);
  });

  it("keeps the newest points when there are more than the limit", () => {
    const { series } = netWorth([pay], () => 0, "2025-01-15", TODAY, 4);
    expect(series).toHaveLength(4);
    expect(series.at(-1)?.date).toBe(TODAY);
    expect(series.at(-2)?.date).toBe("2026-10-31");
  });

  it("handles December and February month-ends", () => {
    const { series } = netWorth([pay], () => 0, "2025-12-05", "2026-03-10", 6);
    expect(series.map((p) => p.date)).toEqual(["2025-12-31", "2026-01-31", "2026-02-28", "2026-03-10"]);
  });
});
