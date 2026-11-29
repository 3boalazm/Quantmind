/**
 * What the budget and the portfolio know about each other, in one place.
 *
 * Money crosses between them in two ways only. The transfer «حوّل للمحفظة» leaves the investment
 * category and arrives as a deposit in the real book; the withdrawal «اسحب للميزانية» leaves the
 * real book as a withdrawal and arrives in a budget account as income waiting to be distributed.
 * Every line that crosses is written together with its twin under one operation id. Everything
 * here is derived from those lines and from the two views, so nothing is stored twice.
 */
import { cycleOf, round2, type Cycle, type Entry } from "./budget";
import type { Commitments } from "./commitments";
import type { CryptoSlice } from "./crypto-slice";
import type { EmergencyStatus } from "./emergency";
import type { ISODate } from "./engine";
import type { NetWorth } from "./networth";

export interface Transferred {
  /** What was sent to the portfolio in the budget cycle that contains today. */
  this_cycle: number;
  /** The most recent transfer, with the budget cycle it was made in. */
  last: { date: ISODate; amount: number; cycle: Cycle } | null;
}

/** One of the two places money can wait, and what is in it. The two never overlap. */
export interface Place {
  /** Cash that sits uninvested in the portfolio (deposited, not bought with yet). */
  cash: number;
  /** Everything bought and still held, at today's valuation. */
  invested: number;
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
    /** `wallet` and the value of what is held, apart, so the cash is never counted with the assets. */
    place: Place;
    transferred: Transferred;
    /** Cash taken back out of the portfolio into the budget. */
    withdrawn: Transferred;
  };
  /** Whether the two sides agree about every line that crossed. */
  check: LinkCheck;
  /** Everything held, once: the budget's accounts plus the portfolio, with a point for each month. */
  networth: NetWorth;
  /** The emergency fund against its target; `enabled` is false until a number of months is chosen. */
  emergency: EmergencyStatus;
  /** What the budget would remind about today, and the investment target it measured against. */
  commitments: Commitments & { target: number | null };
  /** The crypto slice beside the portfolio: its monthly share and its paper books. Never part of a total. */
  crypto: CryptoSlice;
}

/** The lines of one direction, summed per cycle and the latest one. */
function crossings(entries: Entry[], pick: (e: Entry) => boolean, payday: number | null, today: ISODate): Transferred {
  const day = payday ?? 1;
  const current = cycleOf(day, today);
  const sent = entries
    .filter(pick)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.id ?? 0) - (b.id ?? 0)));
  const inCycle = sent.filter((e) => e.date >= current.start && e.date <= current.end);
  const last = sent.length ? sent[sent.length - 1] : null;
  return {
    this_cycle: round2(inCycle.reduce((sum, e) => sum + e.amount, 0)),
    last: last ? { date: last.date, amount: last.amount, cycle: cycleOf(day, last.date) } : null,
  };
}

/** The transfers the budget made to the portfolio, summed per cycle and the latest one. */
export function transferred(entries: Entry[], payday: number | null, today: ISODate): Transferred {
  return crossings(entries, (e) => e.type === "invest", payday, today);
}

/** The cash taken out of the portfolio into the budget, summed per cycle and the latest one. */
export function withdrawn(entries: Entry[], payday: number | null, today: ISODate): Transferred {
  return crossings(entries, (e) => e.type === "income" && e.source === "portfolio", payday, today);
}

/** The portfolio's value split into the cash waiting and the assets held. */
export function placeOf(value: number, wallet: number): Place {
  const cash = Math.max(0, round2(wallet));
  return { cash, invested: Math.max(0, round2(value - cash)) };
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

/* ------------------------------------------------------------ the two sides agree */

/** A portfolio row that a transfer or a withdrawal should have written, as stored. */
export interface LinkedRow {
  id: number;
  date: ISODate;
  type: string;
  amount: number;
  note: string;
  /** The operation that wrote it; the budget line of the same operation is its twin. */
  op: string | null;
}

export type LinkIssueKind =
  /** The budget says money went to the portfolio, but no deposit came with it. */
  | "deposit_missing"
  /** The budget says money came back from the portfolio, but no withdrawal went with it. */
  | "withdrawal_missing"
  /** Both sides have the line, with different amounts. */
  | "amount"
  /** The portfolio says it came from the budget, but the budget has no such transfer. */
  | "deposit_orphan"
  /** The portfolio says it went to the budget, but the budget has no such withdrawal. */
  | "withdrawal_orphan";

export interface LinkIssue {
  kind: LinkIssueKind;
  date: ISODate;
  amount: number;
  /** In words, for the person reading it. */
  text: string;
}

export interface LinkCheck {
  ok: boolean;
  /** What each side says went from the budget to the portfolio. */
  sent: { budget: number; portfolio: number };
  /** What each side says came back from the portfolio to the budget. */
  returned: { budget: number; portfolio: number };
  issues: LinkIssue[];
}

/** The note the transfer and the withdrawal leave on the portfolio row. */
export const NOTE_FROM_BUDGET = "من الميزانية";
export const NOTE_TO_BUDGET = "إلى الميزانية";

const money = new Intl.NumberFormat("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const SAME = 0.01;

/**
 * Compares the lines that cross, side by side: every transfer in the budget needs its deposit and
 * every withdrawal its twin, with the same amount, and a portfolio row that claims to come from (or
 * go to) the budget needs a line there. Totals are over the lines that are matched on both sides, so
 * a one-sided line shows as a difference between the two sums instead of hiding.
 */
export function checkLink(entries: Entry[], rows: LinkedRow[]): LinkCheck {
  const issues: LinkIssue[] = [];
  const byOp = new Map<string, LinkedRow[]>();
  for (const row of rows) {
    if (!row.op) continue;
    byOp.set(row.op, [...(byOp.get(row.op) ?? []), row]);
  }
  const budgetOps = new Set<string>();
  const sums = { sent: { budget: 0, portfolio: 0 }, returned: { budget: 0, portfolio: 0 } };

  const compare = (entry: Entry, want: "deposit" | "withdraw") => {
    const side = want === "deposit" ? "sent" : "returned";
    sums[side].budget += entry.amount;
    if (entry.op) budgetOps.add(entry.op);
    const twin = entry.op ? (byOp.get(entry.op) ?? []).find((r) => r.type === want) : undefined;
    if (!twin) {
      issues.push({
        kind: want === "deposit" ? "deposit_missing" : "withdrawal_missing",
        date: entry.date,
        amount: entry.amount,
        text:
          want === "deposit"
            ? `الميزانية سجّلت تحويل ${money.format(entry.amount)} جنيه للمحفظة يوم ${entry.date} ومفيش إيداع مقابل له في الدفتر الحقيقي.`
            : `الميزانية سجّلت سحب ${money.format(entry.amount)} جنيه من المحفظة يوم ${entry.date} ومفيش سحب مقابل له في الدفتر الحقيقي.`,
      });
      return;
    }
    sums[side].portfolio += twin.amount;
    if (Math.abs(twin.amount - entry.amount) > SAME) {
      issues.push({
        kind: "amount",
        date: entry.date,
        amount: entry.amount,
        text: `يوم ${entry.date}: الميزانية ${money.format(entry.amount)} جنيه والدفتر الحقيقي ${money.format(twin.amount)} جنيه.`,
      });
    }
  };

  for (const entry of entries) {
    if (entry.type === "invest") compare(entry, "deposit");
    else if (entry.type === "income" && entry.source === "portfolio") compare(entry, "withdraw");
  }

  for (const row of rows) {
    const mine = row.op !== null && budgetOps.has(row.op);
    if (mine) continue;
    if (row.type === "deposit" && row.note === NOTE_FROM_BUDGET) {
      issues.push({
        kind: "deposit_orphan",
        date: row.date,
        amount: row.amount,
        text: `إيداع ${money.format(row.amount)} جنيه يوم ${row.date} مكتوب إنه من الميزانية ومفيش تحويل مقابل له هناك.`,
      });
    } else if (row.type === "withdraw" && row.note === NOTE_TO_BUDGET) {
      issues.push({
        kind: "withdrawal_orphan",
        date: row.date,
        amount: row.amount,
        text: `سحب ${money.format(row.amount)} جنيه يوم ${row.date} مكتوب إنه للميزانية ومفيش دخل مقابل له هناك.`,
      });
    }
  }

  issues.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return {
    ok: issues.length === 0,
    sent: { budget: round2(sums.sent.budget), portfolio: round2(sums.sent.portfolio) },
    returned: { budget: round2(sums.returned.budget), portfolio: round2(sums.returned.portfolio) },
    issues,
  };
}
