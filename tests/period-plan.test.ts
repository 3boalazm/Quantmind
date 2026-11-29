import { describe, expect, it } from "vitest";
import portfolio from "../config/portfolio.json";
import { PriceStore, valuation, type Config, type LedgerRow } from "../src/lib/engine";
import { addMonthsToDate, daysLeft, dueReasons, executedSince, projectPeriod, type PeriodNow } from "../src/lib/period-plan";

const config = portfolio as unknown as Config;
const deposit = (date: string, amount: number): LedgerRow => ({ date, type: "deposit", instrument: "", units: 0, price: 0, amount, fee: 0, note: "" });
const trade = (date: string, type: "buy" | "sell", instrument: string, amount: number): LedgerRow => ({ date, type, instrument, units: amount, price: 1, amount, fee: 0, note: "" });
const valueOf = (ledger: LedgerRow[], asof = "2026-11-28") => valuation(config, ledger, new PriceStore([]), asof);
const GATED = { index: "gated" };

describe("addMonthsToDate", () => {
  it("keeps the day, and falls back to the last day of a shorter month", () => {
    expect(addMonthsToDate("2026-11-28", 3)).toBe("2027-02-28");
    expect(addMonthsToDate("2026-11-30", 3)).toBe("2027-02-28");
    expect(addMonthsToDate("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonthsToDate("2024-01-31", 1)).toBe("2024-02-29");
    expect(addMonthsToDate("2026-12-15", 1)).toBe("2027-01-15");
    expect(addMonthsToDate("2026-11-28", 12)).toBe("2027-11-28");
    expect(addMonthsToDate("2026-11-28", 0)).toBe("2026-11-28");
  });
});

describe("projectPeriod", () => {
  const val = valueOf([deposit("2026-11-28", 2000)]);
  const p = projectPeriod(config, val, GATED, { start: "2026-11-28", months: 3, monthly: 2000 });

  it("spends the cash already waiting in the first month and adds the monthly amount after that", () => {
    expect(p.steps.map((s) => s.investable)).toEqual([2000, 2000, 2000]);
    expect(p.contributed).toBe(4000);
    expect(p.steps.map((s) => s.date)).toEqual(["2026-11-28", "2026-12-28", "2027-01-28"]);
    expect(p.end).toBe("2027-02-28");
  });

  it("adds a new month's amount to cash that is only a small leftover", () => {
    const small = projectPeriod(config, valueOf([deposit("2026-11-28", 0.5)]), GATED, { start: "2026-11-28", months: 1, monthly: 2000 });
    expect(small.contributed).toBe(2000);
    expect(small.steps[0].investable).toBeCloseTo(2000.5, 6);
  });

  it("keeps every pound: what the buckets and the cash hold at the end equals the start plus new money", () => {
    const held = p.rows.reduce((sum, r) => sum + r.after, 0);
    expect(held + p.wallet_after).toBeCloseTo(p.total_after, 6);
    expect(p.total_after).toBeCloseTo(p.total_before + p.contributed, 6);
    expect(p.rows.reduce((sum, r) => sum + r.added, 0) + p.wallet_after).toBeCloseTo(p.contributed + val.wallet, 6);
  });

  it("puts nothing into a closed bucket and says so, leaving its share in cash", () => {
    const index = p.rows.find((r) => r.bucket === "index")!;
    expect(index.closed).toBe(true);
    expect(index.added).toBe(0);
    expect(index.target).toBe(20);
    const cash = p.rows.find((r) => r.bucket === "cash")!;
    expect(cash.added).toBeGreaterThan(p.rows.find((r) => r.bucket === "gold")!.added);
  });

  it("reports the stage and no change while the portfolio stays in stage 1", () => {
    expect(p.stage_start).toBe("1");
    expect(p.stage_end).toBe("1");
    expect(p.stage_changes).toEqual([]);
    expect(p.targets_start).toEqual({ cash: 60, gold: 20, index: 20 });
  });

  it("notes the month in which the portfolio crosses into the next stage and uses its targets at the end", () => {
    const big = projectPeriod(config, valueOf([deposit("2026-11-28", 9000)]), GATED, { start: "2026-11-28", months: 2, monthly: 2000 });
    expect(big.stage_changes).toEqual([{ month: 2, from: "1", to: "2" }]);
    expect(big.stage_end).toBe("2");
    expect(big.rows.find((r) => r.bucket === "active")?.target).toBe(10);
    expect(big.rows.map((r) => r.target).reduce((a, b) => a + b, 0)).toBeCloseTo(100, 6);
  });

  it("moves a lot across from cash once an open bucket's share has built up past its smallest order", () => {
    const open = projectPeriod(config, valueOf([deposit("2026-11-28", 2000)]), {}, { start: "2026-11-28", months: 8, monthly: 2000 });
    const index = open.rows.find((r) => r.bucket === "index")!;
    expect(index.added).toBeGreaterThan(0);
    expect(index.added % 2000).toBe(0);
    expect(open.steps.some((s) => s.moves.some((m) => m.kind === "transfer" && m.bucket === "index"))).toBe(true);
  });

  it("is the same as asking for one month at a time, because each month starts from the last one's result", () => {
    const one = projectPeriod(config, val, GATED, { start: "2026-11-28", months: 1, monthly: 2000 });
    expect(one.steps[0]).toEqual(p.steps[0]);
  });

  it("clamps the months to at least one and the amount to at least zero", () => {
    const odd = projectPeriod(config, val, GATED, { start: "2026-11-28", months: 0, monthly: -5 });
    expect(odd.months).toBe(1);
    expect(odd.monthly).toBe(0);
  });
});

describe("dueReasons", () => {
  const val = valueOf([deposit("2026-11-28", 2000)]);
  const snap = { ...projectPeriod(config, val, GATED, { start: "2026-11-28", months: 3, monthly: 2000 }), confirmed_on: "2026-11-28" };
  const now = (over: Partial<PeriodNow> = {}): PeriodNow => ({ today: "2026-12-20", stage: "1", targets: { cash: 60, gold: 20, index: 20 }, monthly: 2000, ...over });

  it("is empty while the period runs, in the same stage, with the same amount and targets", () => {
    expect(dueReasons(snap, now())).toEqual([]);
    expect(daysLeft(snap, "2026-12-20")).toBe(70);
  });

  it("fires on the last day and after", () => {
    expect(dueReasons(snap, now({ today: "2027-02-27" }))).toEqual([]);
    expect(dueReasons(snap, now({ today: "2027-02-28" }))).toEqual(["ended"]);
    expect(dueReasons(snap, now({ today: "2027-04-01" }))).toEqual(["ended"]);
    expect(daysLeft(snap, "2027-03-02")).toBe(-2);
  });

  it("fires when the portfolio moves into another stage, without also flagging the new stage's targets", () => {
    expect(dueReasons(snap, now({ stage: "2", targets: { cash: 50, gold: 20, index: 20, active: 10 } }))).toEqual(["stage"]);
  });

  it("fires when the monthly amount changes", () => {
    expect(dueReasons(snap, now({ monthly: 2500 }))).toEqual(["monthly"]);
    expect(dueReasons(snap, now({ monthly: 2000.4 }))).toEqual([]);
  });

  it("fires when the targets of the same stage were edited", () => {
    expect(dueReasons(snap, now({ targets: { cash: 55, gold: 25, index: 20 } }))).toEqual(["targets"]);
  });

  it("lists every reason that applies", () => {
    expect(dueReasons(snap, now({ today: "2027-03-01", stage: "2", monthly: 3000, targets: { cash: 50 } }))).toEqual(["ended", "stage", "monthly"]);
  });
});

describe("executedSince", () => {
  it("nets purchases against sales per bucket inside the window and ignores everything else", () => {
    const ledger = [
      deposit("2026-11-28", 2000),
      trade("2026-11-27", "buy", "CASH", 999),
      trade("2026-11-28", "buy", "CASH", 1600),
      trade("2026-11-28", "buy", "GOLD", 400),
      trade("2026-12-05", "sell", "CASH", 400),
      trade("2026-12-05", "buy", "GOLD", 400),
      trade("2027-03-01", "buy", "GOLD", 5000),
    ];
    expect(executedSince(config, ledger, "2026-11-28", "2027-02-28")).toEqual({ cash: 1200, gold: 800 });
  });
});
