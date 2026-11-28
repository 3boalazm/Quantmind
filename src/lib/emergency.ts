/**
 * The emergency fund as a condition for buying stocks.
 *
 * The fund is what the budget holds in its buffer categories (the money kept for the unexpected).
 * The target is a number of months of the spending the budget actually saw, so it moves with the
 * way of life instead of a figure typed once. Until the fund reaches it, the stock buckets wait in
 * cash like any other closed gate; cash, gold and the rest are untouched.
 *
 * Everything here is pure: the server hands in the budget's lines and gets a status back.
 */
import { cycleOf, cycleReport, cyclesThrough, round2, type Category, type Entry, balances } from "./budget";
import type { Config } from "./engine";
import { TOL } from "./ops";

type ISODate = string;

/** How many finished months the average spending is taken over. */
export const SPEND_MONTHS = 3;

export interface Spend {
  /** Spending a month, in pounds. */
  amount: number;
  /**
   * `actual` is the average of the last finished months that had spending; `planned` is what the
   * spending categories get from each salary, used until a month has finished; `none` when
   * neither exists yet.
   */
  basis: "actual" | "planned" | "none";
  /** How many finished months the average is over (0 unless `actual`). */
  months: number;
}

/** What a month of living costs: the average of the finished months, or the plan until there is one. */
export function monthlySpend(categories: Category[], entries: Entry[], payday: number | null, today: ISODate): Spend {
  const day = payday ?? 1;
  const current = cycleOf(day, today);
  const finished = cyclesThrough(day, entries, today)
    .filter((c) => c.end < current.start)
    .slice(-SPEND_MONTHS);
  const spent = finished.map((c) => cycleReport(categories, entries, c).spent).filter((s) => s >= TOL);
  if (spent.length) return { amount: round2(spent.reduce((a, b) => a + b, 0) / spent.length), basis: "actual", months: spent.length };
  const planned = categories.filter((c) => !c.archived && c.kind === "spend").reduce((sum, c) => sum + c.monthly, 0);
  return planned >= TOL ? { amount: round2(planned), basis: "planned", months: 0 } : { amount: 0, basis: "none", months: 0 };
}

export interface EmergencyStatus {
  /** False until a number of months is set: the gate stays open and nothing is shown against it. */
  enabled: boolean;
  months: number;
  spend: Spend;
  /** Months of spending the fund should cover, in pounds. */
  target: number;
  /** What the buffer categories hold. */
  held: number;
  /** Share of the target held, 0 to 100 (more is shown as 100). */
  pct: number;
  /** Nothing is missing, or there is nothing to measure against yet. */
  met: boolean;
  missing: number;
}

/** Where the fund stands against `months` months of spending (0 or null turns the gate off). */
export function emergencyStatus(
  categories: Category[],
  entries: Entry[],
  payday: number | null,
  today: ISODate,
  months: number | null,
): EmergencyStatus {
  const spend = monthlySpend(categories, entries, payday, today);
  const set = months !== null && months > 0 ? months : 0;
  const now = balances(entries);
  const held = round2(
    categories.filter((c) => !c.archived && c.kind === "buffer").reduce((sum, c) => sum + Math.max(0, now.categories[c.id] ?? 0), 0),
  );
  const target = round2(spend.amount * set);
  const missing = round2(Math.max(0, target - held));
  return {
    enabled: set > 0,
    months: set,
    spend,
    target,
    held,
    pct: target >= TOL ? Math.min(100, Math.round((held / target) * 100)) : 100,
    // With no spending to measure against there is no target, so the gate cannot hold anything back.
    met: target < TOL || missing < TOL,
    missing,
  };
}

const money = new Intl.NumberFormat("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 0 });

/** Why the stock buckets are waiting, as the plan shows it. */
export function emergencyReason(status: EmergencyStatus): string {
  return (
    `صندوق الطوارئ لسه ما اكتملش: ${money.format(status.held)} من ${money.format(status.target)} جنيه ` +
    `(${status.months} شهور مصروف، ${status.pct}%).`
  );
}

/**
 * A copy of the config in which every stock bucket is closed until the fund is complete. The buckets
 * that were already closed keep their own reason and gain this one. Only the stock buckets
 * (`rules.review_buckets`) are touched; the engine itself does not change.
 */
export function withEmergencyGate(config: Config, status: EmergencyStatus): Config {
  if (!status.enabled || status.met) return config;
  const stocks = new Set(config.rules.review_buckets ?? []);
  if (stocks.size === 0) return config;
  const reason = emergencyReason(status);
  const buckets = Object.fromEntries(
    Object.entries(config.buckets).map(([key, bucket]) => {
      if (!stocks.has(key)) return [key, bucket];
      const own = bucket.gate?.closed ? bucket.gate.reason : undefined;
      return [key, { ...bucket, gate: { closed: true, reason: own ? `${own} وكمان: ${reason}` : reason } }];
    }),
  );
  return { ...config, buckets };
}
