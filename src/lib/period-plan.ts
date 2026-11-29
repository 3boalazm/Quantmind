/**
 * The plan for a stretch of months, written down.
 *
 * The engine decides each month's orders from where the portfolio stands. This module runs that same
 * engine forward, month by month, with the monthly amount and no market moves, and adds the orders up: how
 * much goes into each bucket over the period and where the portfolio stands at the end. A period is fixed
 * by the person (`PeriodSnapshot`); when it ends, or the stage or the scope changes, a new projection is
 * proposed next to the old one and nothing changes until it is confirmed. Pure: no clock, no database.
 */
import type { CryptoSlice } from "./crypto-slice";
import { parseISODate } from "./dates";
import { EPS, plan, targetsFor, type Config, type ISODate, type LedgerRow, type Valuation } from "./engine";

export const PERIOD_MONTHS_DEFAULT = 3;
export const PERIOD_MONTH_CHOICES = [1, 2, 3, 4, 6, 12] as const;

/** `date` plus whole months, with the day kept (or the last day of a shorter month). */
export function addMonthsToDate(date: ISODate, months: number): ISODate {
  const d = parseISODate(date);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth() + months;
  const lastDay = new Date(Date.UTC(y, m + 1, 0, 12)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(d.getUTCDate(), lastDay), 12)).toISOString().slice(0, 10);
}

export interface PeriodRow {
  bucket: string;
  label: string;
  /** What the bucket holds now. */
  before: number;
  /** Net new money over the period: bought into the bucket, less what was moved out to another bucket. */
  added: number;
  after: number;
  /** Share of the portfolio at the end of the period, percent. */
  weight: number;
  /** Target at the end of the period, percent. */
  target: number;
  /** `weight` minus `target`. */
  gap: number;
  /** Closed to new money all through the period (a gate or an entry rule): its share waits in cash. */
  closed: boolean;
}

export interface PeriodMove {
  bucket: string;
  label: string;
  amount: number;
  kind: "buy" | "transfer";
}

export interface PeriodStep {
  date: ISODate;
  /** Cash that month's plan spreads out. */
  investable: number;
  moves: PeriodMove[];
}

export interface Projection {
  start: ISODate;
  end: ISODate;
  months: number;
  monthly: number;
  stage_start: string;
  targets_start: Record<string, number>;
  stage_end: string;
  /** Months (1-based) in which the portfolio crosses into the next stage. */
  stage_changes: Array<{ month: number; from: string; to: string }>;
  rows: PeriodRow[];
  steps: PeriodStep[];
  /** New money over the period, beyond the cash already waiting. */
  contributed: number;
  total_before: number;
  total_after: number;
  /** Cash still unplaced at the end (rounding, and a share smaller than the smallest order). */
  wallet_after: number;
}

export interface PeriodSnapshot extends Projection {
  confirmed_on: ISODate;
}

export interface ProjectionInput {
  start: ISODate;
  months: number;
  monthly: number;
}

/**
 * Runs the plan forward `months` times. The first month spends the cash already waiting when there is a real
 * amount of it (the same rule the plan screen uses); every other month starts with the monthly amount.
 */
export function projectPeriod(config: Config, val: Valuation, blocked: Record<string, string>, input: ProjectionInput): Projection {
  const months = Math.max(1, Math.round(input.months));
  const monthly = Math.max(0, input.monthly);
  const first = targetsFor(config, val.total);
  const waiting = val.wallet > Math.max(1, 0.01 * val.total);

  let cur: Valuation = val;
  let contributed = 0;
  let stageNow = first.stage.name;
  const steps: PeriodStep[] = [];
  const changes: Projection["stage_changes"] = [];

  for (let m = 0; m < months; m++) {
    const add = m === 0 && waiting ? 0 : monthly;
    const investable = cur.wallet + add;
    contributed += add;
    const p = plan(config, cur, investable, blocked);
    if (p.stage.name !== stageNow) {
      changes.push({ month: m + 1, from: stageNow, to: p.stage.name });
      stageNow = p.stage.name;
    }

    const buckets = { ...cur.buckets };
    const moves: PeriodMove[] = [];
    let placed = 0;
    for (const order of p.orders) {
      buckets[order.bucket] = (buckets[order.bucket] ?? 0) + order.amount;
      placed += order.amount;
      moves.push({ bucket: order.bucket, label: order.label, amount: order.amount, kind: "buy" });
    }
    for (const t of p.transfers) {
      const from = config.instruments[t.from]?.bucket;
      if (from) buckets[from] = (buckets[from] ?? 0) - t.amount;
      buckets[t.to_bucket] = (buckets[t.to_bucket] ?? 0) + t.amount;
      moves.push({ bucket: t.to_bucket, label: config.buckets[t.to_bucket]?.label ?? t.to_bucket, amount: t.amount, kind: "transfer" });
    }
    const wallet = Math.max(0, investable - placed);
    const invested = Object.values(buckets).reduce((a, b) => a + b, 0);
    cur = { ...cur, buckets, invested, wallet, total: invested + wallet };
    steps.push({ date: addMonthsToDate(input.start, m), investable, moves });
  }

  const end = targetsFor(config, cur.total);
  const names = new Set<string>([...Object.keys(end.targets), ...Object.keys(val.buckets), ...Object.keys(cur.buckets)]);
  const rows: PeriodRow[] = [...names].map((bucket) => {
    const before = val.buckets[bucket] ?? 0;
    const after = cur.buckets[bucket] ?? 0;
    const weight = cur.total > EPS ? (100 * after) / cur.total : 0;
    const target = end.targets[bucket] ?? 0;
    return {
      bucket,
      label: config.buckets[bucket]?.label ?? bucket,
      before,
      added: after - before,
      after,
      weight,
      target,
      gap: weight - target,
      closed: Object.prototype.hasOwnProperty.call(blocked, bucket),
    };
  });
  rows.sort((a, b) => b.target - a.target || b.after - a.after || (a.bucket < b.bucket ? -1 : 1));

  return {
    start: input.start,
    end: addMonthsToDate(input.start, months),
    months,
    monthly,
    stage_start: first.stage.name,
    targets_start: first.targets,
    stage_end: end.stage.name,
    stage_changes: changes,
    rows,
    steps,
    contributed,
    total_before: val.total,
    total_after: cur.total,
    wallet_after: cur.wallet,
  };
}

/* ------------------------------------------------------------------ when a period is due for a new plan */

export type DueReason = "ended" | "stage" | "monthly" | "targets";

export interface PeriodNow {
  today: ISODate;
  /** Stage the portfolio is in today. */
  stage: string;
  targets: Record<string, number>;
  monthly: number;
}

/**
 * Why the fixed period no longer stands, if it does not: its months are over, the portfolio is in another
 * stage, the monthly amount changed, or the stage's targets were edited. Empty while it still holds.
 */
export function dueReasons(snapshot: PeriodSnapshot, now: PeriodNow): DueReason[] {
  const out: DueReason[] = [];
  if (now.today >= snapshot.end) out.push("ended");
  if (now.stage !== snapshot.stage_start) out.push("stage");
  if (Math.abs(now.monthly - snapshot.monthly) > 0.5) out.push("monthly");
  if (now.stage === snapshot.stage_start) {
    const keys = new Set([...Object.keys(now.targets), ...Object.keys(snapshot.targets_start)]);
    for (const k of keys) {
      if (Math.abs((now.targets[k] ?? 0) - (snapshot.targets_start[k] ?? 0)) > 1e-6) {
        out.push("targets");
        break;
      }
    }
  }
  return out;
}

/** Whole days from `today` to the end of the period; zero or negative once it is over. */
export function daysLeft(snapshot: Pick<PeriodSnapshot, "end">, today: ISODate): number {
  return Math.round((parseISODate(snapshot.end).getTime() - parseISODate(today).getTime()) / 86_400_000);
}

/* ------------------------------------------------------------------ what was done so far */

/** Net money put into each bucket by purchases, less sales, from `start` on (fees and price moves left out). */
export function executedSince(config: Config, ledger: LedgerRow[], start: ISODate, until: ISODate): Record<string, number> {
  const out: Record<string, number> = {};
  for (const row of ledger) {
    if (row.date < start || row.date > until) continue;
    if (row.type !== "buy" && row.type !== "sell") continue;
    const bucket = config.instruments[row.instrument]?.bucket;
    if (!bucket) continue;
    out[bucket] = (out[bucket] ?? 0) + (row.type === "buy" ? row.amount : -row.amount);
  }
  return out;
}

/* ------------------------------------------------------------------ what the API returns */

export interface PeriodView {
  book: string;
  today: ISODate;
  /** Length the next period will have, in months. */
  months: number;
  choices: readonly number[];
  monthly: number;
  /** The period the person fixed, with how far it got; null before the first one is confirmed. */
  active: { snapshot: PeriodSnapshot; days_left: number; done: Record<string, number> } | null;
  /** Why the fixed period no longer stands; empty while it holds. */
  due: DueReason[];
  /** The plan for a new period starting today, never stored until it is confirmed. */
  proposal: Projection;
  /** Crypto lives beside the core portfolio, never inside it. */
  crypto: CryptoSlice;
}
