/**
 * What the budget and the portfolio know about each other, in one place.
 *
 * The only money that crosses between them is the transfer «حوّل للمحفظة»: it leaves the investment
 * category and arrives as a deposit in the real book. Everything here is derived from those
 * transfers and from the two views, so nothing is stored twice.
 */
import { cycleOf, type Cycle, type Entry } from "./budget";
import type { ISODate } from "./engine";

export interface Transferred {
  /** What was sent to the portfolio in the budget cycle that contains today. */
  this_cycle: number;
  /** The most recent transfer, with the budget cycle it was made in. */
  last: { date: ISODate; amount: number; cycle: Cycle } | null;
}

export interface LinkView {
  budget: {
    /** False until a payday, an account and a category exist: the budget has nothing to say yet. */
    ready: boolean;
    /** Waiting in the investment category, not transferred yet. */
    invest_ready: number;
    /** The oldest ended month that is not closed yet, and what closing it would add to investment. */
    pending: { cycle: Cycle; to_invest: number } | null;
    cycle: Cycle;
  };
  portfolio: {
    /** The real book's value today, cash waiting included. */
    value: number;
    /** Deposited and not yet invested. */
    wallet: number;
    contributions: number;
    /** The monthly amount the plan assumes (settings). */
    planned: number;
    transferred: Transferred;
  };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** The transfers the budget made to the portfolio, summed per cycle and the latest one. */
export function transferred(entries: Entry[], payday: number | null, today: ISODate): Transferred {
  const day = payday ?? 1;
  const current = cycleOf(day, today);
  const sent = entries
    .filter((e) => e.type === "invest")
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.id ?? 0) - (b.id ?? 0)));
  const inCycle = sent.filter((e) => e.date >= current.start && e.date <= current.end);
  const last = sent.length ? sent[sent.length - 1] : null;
  return {
    this_cycle: round2(inCycle.reduce((sum, e) => sum + e.amount, 0)),
    last: last ? { date: last.date, amount: last.amount, cycle: cycleOf(day, last.date) } : null,
  };
}

/** What the plan should show when it compares the monthly plan with what actually arrived. */
export type PlanGap =
  | { kind: "none" }
  | { kind: "same" }
  | { kind: "more"; by: number }
  | { kind: "less"; by: number };

export function planGap(planned: number, actual: number): PlanGap {
  if (actual < 0.005) return { kind: "none" };
  const diff = round2(actual - planned);
  if (Math.abs(diff) < 0.5) return { kind: "same" };
  return diff > 0 ? { kind: "more", by: diff } : { kind: "less", by: -diff };
}
