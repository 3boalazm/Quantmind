import { handle, ok } from "@/server/api";
import { cronRefusal } from "@/server/cron";
import { db } from "@/server/db";
import { pushBudgetNotice, pushReviewNotice } from "@/server/push";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * Called once a day by Vercel Cron: pushes a notification to the phone when a review waits, and another when
 * the salary day came or a finished month is still open. One cron route for both, because a hobby plan
 * allows two cron jobs and the other one pulls the prices. A failure of one check never hides the other.
 */
export async function GET(request: Request) {
  return handle(async () => {
    const refusal = cronRefusal(request);
    if (refusal) return refusal;
    const q = await db();
    const [reviews, budget] = await Promise.allSettled([pushReviewNotice(q), pushBudgetNotice(q)]);
    if (reviews.status === "rejected") throw reviews.reason;
    if (budget.status === "rejected") throw budget.reason;
    return ok({ ...reviews.value, budget: budget.value });
  });
}
