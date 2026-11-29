import "server-only";
import { blockedBuckets, targetsFor, valuation } from "@/lib/engine";
import { OpError } from "@/lib/ops";
import {
  daysLeft,
  dueReasons,
  executedSince,
  PERIOD_MONTH_CHOICES,
  PERIOD_MONTHS_DEFAULT,
  projectPeriod,
  type PeriodSnapshot,
  type PeriodView,
} from "@/lib/period-plan";
import { today } from "./config";
import { readCryptoSlice } from "./crypto-slice";
import { readSetting, writeSetting, type Queryable } from "./db";
import { loadState } from "./state";

/** What is stored for one book: the length the person picked, and the period they fixed. */
interface PeriodSettings {
  months?: number;
  snapshot?: PeriodSnapshot | null;
}

const keyOf = (book: string) => `period_${book}`;

const validMonths = (value: unknown): number | null =>
  typeof value === "number" && (PERIOD_MONTH_CHOICES as readonly number[]).includes(value) ? value : null;

export async function readPeriod(q: Queryable, book: string, monthsOverride?: number): Promise<PeriodView> {
  const state = await loadState(q, book);
  const { config, ledger, prices } = state;
  const now = today();
  const stored = (await readSetting<PeriodSettings>(q, keyOf(book))) ?? {};
  const months = monthsOverride ?? validMonths(stored.months) ?? PERIOD_MONTHS_DEFAULT;
  const monthly = config.monthly_contribution;

  const val = valuation(config, ledger, prices, now);
  const proposal = projectPeriod(config, val, blockedBuckets(config, prices, now), { start: now, months, monthly });
  const snapshot = stored.snapshot ?? null;
  const here = targetsFor(config, val.total);
  return {
    book,
    today: now,
    months,
    choices: PERIOD_MONTH_CHOICES,
    monthly,
    active: snapshot ? { snapshot, days_left: daysLeft(snapshot, now), done: executedSince(config, ledger, snapshot.start, now) } : null,
    due: snapshot ? dueReasons(snapshot, { today: now, stage: here.stage.name, targets: here.targets, monthly }) : [],
    proposal,
    crypto: await readCryptoSlice(q, config),
  };
}

export async function setPeriodMonths(q: Queryable, book: string, months: unknown): Promise<PeriodView> {
  const value = validMonths(months);
  if (value === null) throw new OpError(`طول الفترة: واحد من ${PERIOD_MONTH_CHOICES.join("، ")} شهور.`);
  const stored = (await readSetting<PeriodSettings>(q, keyOf(book))) ?? {};
  await writeSetting(q, keyOf(book), { ...stored, months: value });
  return readPeriod(q, book);
}

/**
 * Fixes the proposed plan as the period. The figures are worked out again here, never taken from the screen,
 * and the person's own view of them must still be true: if the portfolio moved since they looked, nothing is stored.
 */
export async function confirmPeriod(q: Queryable, book: string, seen: { months: unknown; total_after: unknown }): Promise<PeriodView> {
  const stored = (await readSetting<PeriodSettings>(q, keyOf(book))) ?? {};
  const view = await readPeriod(q, book);
  const months = validMonths(seen.months);
  const total = typeof seen.total_after === "number" ? seen.total_after : NaN;
  if (months === null || months !== view.proposal.months || !(Math.abs(total - view.proposal.total_after) <= 0.5)) {
    throw new OpError("الأرقام اتغيّرت من وقت ما شفت الاقتراح. راجع الاقتراح الجديد وثبّته تاني.");
  }
  const snapshot: PeriodSnapshot = { ...view.proposal, confirmed_on: view.today };
  await writeSetting(q, keyOf(book), { ...stored, months: view.proposal.months, snapshot });
  return readPeriod(q, book);
}
