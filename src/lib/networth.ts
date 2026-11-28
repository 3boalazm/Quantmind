/**
 * Net worth: everything the person has, once.
 *
 * The budget's accounts hold the money that is spendable; the portfolio holds the cash waiting
 * there plus everything bought. A transfer between them takes the same amount out of one and puts it
 * into the other, so the sum does not move when money crosses; only earning, spending and the prices
 * of what is held change it. That is what makes the monthly line meaningful.
 */
import { addDays } from "./dates";
import { balances, round2, type Entry } from "./budget";

type ISODate = string;

export interface NetWorthPoint {
  /** The month-end, or today for the current month. */
  date: ISODate;
  /** `YYYY-MM`. */
  month: string;
  /** The budget's accounts together. */
  budget: number;
  /** The portfolio, cash waiting included. */
  portfolio: number;
  total: number;
}

export interface NetWorth {
  now: NetWorthPoint;
  /** The point before the last one, to say what changed. */
  previous: NetWorthPoint | null;
  change: number | null;
  /** Oldest first; the last point is `now`. */
  series: NetWorthPoint[];
}

/** What the budget's accounts hold together at the end of `asof`. */
export function budgetTotal(entries: Entry[], asof: ISODate): number {
  return round2(Object.values(balances(entries, asof).accounts).reduce((sum, v) => sum + v, 0));
}

function lastDayOf(month: string): ISODate {
  const [year, m] = month.split("-").map(Number);
  return addDays(`${m === 12 ? year + 1 : year}-${String(m === 12 ? 1 : m + 1).padStart(2, "0")}-01`, -1);
}

function nextMonth(month: string): string {
  const [year, m] = month.split("-").map(Number);
  return m === 12 ? `${year + 1}-01` : `${year}-${String(m + 1).padStart(2, "0")}`;
}

/**
 * Month-end points from the month of `first` up to today (today stands for the current month), at
 * most `max` of them, newest last. `first` is the first day either side has anything.
 */
export function netWorth(entries: Entry[], portfolioAt: (asof: ISODate) => number, first: ISODate | null, today: ISODate, max = 7): NetWorth {
  const thisMonth = today.slice(0, 7);
  const days: ISODate[] = [];
  if (first && first <= today) {
    for (let month = first.slice(0, 7); month < thisMonth; month = nextMonth(month)) days.push(lastDayOf(month));
  }
  days.push(today);
  const series = days.slice(-max).map((date) => {
    const budget = budgetTotal(entries, date);
    const portfolio = round2(portfolioAt(date));
    return { date, month: date.slice(0, 7), budget, portfolio, total: round2(budget + portfolio) };
  });
  const now = series[series.length - 1];
  const previous = series.length > 1 ? series[series.length - 2] : null;
  return { now, previous, change: previous ? round2(now.total - previous.total) : null, series };
}
