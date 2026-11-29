/**
 * What a phone notification about the month says: the salary day, and a month that ended but is not closed. Pure.
 *
 * Nothing is stored about these events. They are read off the budget every morning, and the same
 * memory the review notices use (`NoticeMemory`) keeps one message from repeating every day.
 */
import { view, type BudgetState, type ISODate } from "./budget";
import { daysBetween } from "./followup";
import { egp, formatDate } from "./format";
import { TOL } from "./ops";
import { worthSending, type Notice, type NoticeMemory } from "./review-notice";

/** How many days after the payday a salary that was not recorded is still worth a nudge. */
export const SALARY_WINDOW_DAYS = 7;

/** "يوم" / "يومين" / "3 أيام" / "12 يوم". */
function days(n: number): string {
  if (n === 1) return "يوم";
  if (n === 2) return "يومين";
  return n >= 3 && n <= 10 ? `${n} أيام` : `${n} يوم`;
}

const short = (date: ISODate) => formatDate(date, { day: "numeric", month: "long" });

/**
 * The message for today, or null when there is nothing to say (or it was already said recently).
 *
 * - The salary day: the cycle has begun, no salary was recorded in it, and it is within a week of payday.
 *   Only once a salary has been recorded before: a budget that was never used is not nagged.
 * - A month close: the oldest finished cycle is not closed yet.
 *
 * Both can be true on the same morning (the payday is also the day the last cycle becomes closable),
 * and they go out as one message.
 */
export function budgetNotice(state: BudgetState, payday: number | null, closed: ISODate[], memory: NoticeMemory | null, today: ISODate): Notice | null {
  if (payday === null) return null;
  const v = view(state, payday, today, closed);
  if (!v.ready) return null;

  const isSalary = (e: BudgetState["entries"][number]) => e.type === "income" && e.source === "salary";
  if (!state.entries.some(isSalary)) return null;

  const keys: string[] = [];
  const lines: string[] = [];

  if (v.pending_close) {
    const plan = v.pending_close;
    keys.push(`close:${plan.cycle.start}`);
    const left = plan.to_invest >= TOL ? ` والمتبقي للاستثمار ${egp(plan.to_invest)} جنيه.` : ".";
    lines.push(`شهر من ${short(plan.cycle.start)} لـ ${short(plan.cycle.end)} خلص ولسه مقفولش،${left}`);
  }

  const since = daysBetween(v.cycle.start, today);
  const salaryIn = state.entries.some((e) => isSalary(e) && e.date >= v.cycle.start && e.date <= v.cycle.end);
  if (!salaryIn && since >= 0 && since < SALARY_WINDOW_DAYS) {
    keys.push(`payday:${v.cycle.start}`);
    lines.push(since === 0 ? "النهارده يوم المرتب: سجّله ووزّعه على الأقسام." : `المرتب لسه متسجّلش (عدّى ${days(since)} على يوم المرتب).`);
  }

  if (!worthSending(keys, memory, today)) return null;
  const both = lines.length === 2;
  const title = both ? "QuantMind · الميزانية" : v.pending_close ? "QuantMind · إقفال الشهر" : "QuantMind · يوم المرتب";
  return { title, body: lines.join(" "), url: v.pending_close ? "/budget/close" : "/budget/income", keys };
}
