/**
 * Commitments the budget can see slipping, said once and without any stored state: they are worked
 * out from the entries every time, so fixing the cause (investing the money, reaching the target)
 * makes them disappear by itself.
 *
 *  - the investment rate stayed under the person's own target for two finished months in a row;
 *  - money set aside for investing has been sitting in the budget for more than a week.
 */
import { balances, cycleOf, cycleReport, cyclesThrough, round2, type Category, type Entry } from "./budget";
import { TOL } from "./ops";

type ISODate = string;

/** Finished months in a row under the target before it is worth saying. */
export const LOW_RATE_MONTHS = 2;
/** Days a ready amount may wait before the reminder. */
export const READY_DAYS = 7;

export interface LowRate {
  /** The target, as a percentage of income. */
  target: number;
  /** The finished months that came in under it, newest first. */
  months: Array<{ start: ISODate; end: ISODate; rate: number }>;
}

export interface Waiting {
  amount: number;
  /** The day the money became ready (the oldest money still there). */
  since: ISODate;
  days: number;
}

export interface Commitments {
  lowRate: LowRate | null;
  waiting: Waiting | null;
  /** True when anything above is set. */
  any: boolean;
}

/**
 * The run of finished months, ending with the latest one, whose investment rate is under `target`
 * percent. A month with no income says nothing about the habit, so it is skipped over rather than
 * counted for or against.
 */
export function lowInvestRate(categories: Category[], entries: Entry[], payday: number | null, today: ISODate, target: number | null): LowRate | null {
  if (target === null || target <= 0) return null;
  const day = payday ?? 1;
  const current = cycleOf(day, today);
  const finished = cyclesThrough(day, entries, today).filter((c) => c.end < current.start);
  const run: LowRate["months"] = [];
  for (const cycle of [...finished].reverse()) {
    const { invest_rate } = cycleReport(categories, entries, cycle);
    if (invest_rate === null) continue;
    const rate = Math.round(invest_rate * 1000) / 10;
    if (rate >= target) break;
    run.push({ start: cycle.start, end: cycle.end, rate });
  }
  return run.length >= LOW_RATE_MONTHS ? { target, months: run } : null;
}

const daysBetween = (from: ISODate, to: ISODate) => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);

/**
 * The amount in the investment category that has waited longer than `after` days. The clock starts
 * when money arrives in an empty category and starts over when some of it is transferred out, so a
 * partial transfer does not hide the rest.
 */
export function waitingToInvest(categories: Category[], entries: Entry[], today: ISODate, after = READY_DAYS): Waiting | null {
  const invest = categories.find((c) => c.kind === "invest" && !c.archived);
  if (!invest) return null;
  const days = [...new Set(entries.filter((e) => e.date <= today).map((e) => e.date))].sort();
  let since: ISODate | null = null;
  let last = 0;
  for (const day of days) {
    const now = balances(entries, day).categories[invest.id] ?? 0;
    if (now >= TOL && (last < TOL || now < last - TOL)) since = day;
    if (now < TOL) since = null;
    last = now;
  }
  if (since === null || last < TOL) return null;
  const waited = daysBetween(since, today);
  return waited > after ? { amount: round2(last), since, days: waited } : null;
}

/** Everything the budget would remind about today. */
export function commitments(categories: Category[], entries: Entry[], payday: number | null, today: ISODate, target: number | null): Commitments {
  const lowRate = lowInvestRate(categories, entries, payday, today, target);
  const waiting = waitingToInvest(categories, entries, today);
  return { lowRate, waiting, any: lowRate !== null || waiting !== null };
}
