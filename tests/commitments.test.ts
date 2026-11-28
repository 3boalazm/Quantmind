import { describe, expect, it } from "vitest";
import { commitments, lowInvestRate, waitingToInvest } from "../src/lib/commitments";
import { CATEGORIES, line, month } from "./_budget-fixture";

const TODAY = "2026-11-29"; // inside the cycle that began on the 25th

describe("investment rate under the target", () => {
  // 20% (2000 of 10000) until September, then 10%
  const slipping = [...month("2026-08-25"), ...month("2026-09-25", { invest: 1000 }), ...month("2026-10-25", { invest: 1000 })];

  it("flags two finished months in a row below the person's own target, newest first", () => {
    const out = lowInvestRate(CATEGORIES, slipping, 25, TODAY, 15);
    expect(out?.target).toBe(15);
    expect(out?.months.map((m) => [m.start, m.rate])).toEqual([
      ["2026-10-25", 10],
      ["2026-09-25", 10],
    ]);
  });

  it("stays quiet when only the latest month was low", () => {
    const entries = [...month("2026-08-25"), ...month("2026-09-25"), ...month("2026-10-25", { invest: 1000 })];
    expect(lowInvestRate(CATEGORIES, entries, 25, TODAY, 15)).toBeNull();
  });

  it("stays quiet once the rate reaches the target again", () => {
    const entries = [...month("2026-08-25", { invest: 1000 }), ...month("2026-09-25", { invest: 1000 }), ...month("2026-10-25")];
    expect(lowInvestRate(CATEGORIES, entries, 25, TODAY, 15)).toBeNull();
  });

  it("does not count the month that is still running", () => {
    const entries = [...month("2026-10-25"), ...month("2026-11-25", { invest: 0 })];
    expect(lowInvestRate(CATEGORIES, entries, 25, TODAY, 15)).toBeNull();
  });

  it("says nothing without a target", () => {
    expect(lowInvestRate(CATEGORIES, slipping, 25, TODAY, null)).toBeNull();
    expect(lowInvestRate(CATEGORIES, slipping, 25, TODAY, 0)).toBeNull();
  });

  it("skips a month with no income instead of counting it against the habit", () => {
    const entries = [...month("2026-08-25", { invest: 1000 }), ...month("2026-09-25", { invest: 1000 }), line("expense", "2026-10-27", 100, { category: 1, account: 1 })];
    expect(lowInvestRate(CATEGORIES, entries, 25, TODAY, 15)?.months).toHaveLength(2);
  });
});

describe("ready money left waiting", () => {
  const ready = line("allocate", "2026-11-01", 2000, { to_category: 4 });
  const sent = (day: string, amount: number) => line("invest", day, amount, { category: 4, account: 1 });

  it("speaks after more than a week, with the day it began and how long", () => {
    expect(waitingToInvest(CATEGORIES, [ready], "2026-11-12")).toEqual({ amount: 2000, since: "2026-11-01", days: 11 });
  });

  it("is quiet inside the week", () => {
    expect(waitingToInvest(CATEGORIES, [ready], "2026-11-08")).toBeNull();
    expect(waitingToInvest(CATEGORIES, [ready], "2026-11-09")).not.toBeNull();
  });

  it("is quiet once everything was transferred", () => {
    expect(waitingToInvest(CATEGORIES, [ready, sent("2026-11-03", 2000)], "2026-11-29")).toBeNull();
  });

  it("starts the clock again after a partial transfer, so the rest does not hide behind it", () => {
    const entries = [ready, sent("2026-11-10", 500)];
    expect(waitingToInvest(CATEGORIES, entries, "2026-11-12")).toBeNull();
    expect(waitingToInvest(CATEGORIES, entries, "2026-11-20")).toEqual({ amount: 1500, since: "2026-11-10", days: 10 });
  });

  it("keeps the oldest day when more arrives while some is still waiting", () => {
    const more = line("allocate", "2026-11-10", 1000, { to_category: 4 });
    expect(waitingToInvest(CATEGORIES, [ready, more], "2026-11-20")).toEqual({ amount: 3000, since: "2026-11-01", days: 19 });
  });

  it("restarts after a full transfer when new money arrives", () => {
    const entries = [ready, sent("2026-11-02", 2000), line("allocate", "2026-11-25", 2000, { to_category: 4 })];
    expect(waitingToInvest(CATEGORIES, entries, "2026-11-29")).toBeNull();
    expect(waitingToInvest(CATEGORIES, entries, "2026-12-05")?.since).toBe("2026-11-25");
  });

  it("needs an investment category", () => {
    expect(waitingToInvest(CATEGORIES.slice(0, 3), [ready], "2026-11-29")).toBeNull();
  });
});

describe("together", () => {
  it("reports `any` only when something is set", () => {
    expect(commitments(CATEGORIES, [], 25, TODAY, 15)).toEqual({ lowRate: null, waiting: null, any: false });
    const out = commitments(CATEGORIES, [line("allocate", "2026-11-01", 2000, { to_category: 4 })], 25, TODAY, 15);
    expect(out.any).toBe(true);
    expect(out.waiting?.amount).toBe(2000);
  });
});
