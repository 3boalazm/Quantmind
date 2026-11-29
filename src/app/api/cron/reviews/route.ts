import { NextResponse } from "next/server";
import { handle } from "@/server/api";
import { cronRefusal } from "@/server/cron";
import { db } from "@/server/db";
import { pushBudgetNotice, pushReviewNotice, type NoticePushResult } from "@/server/push";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

type Outcome = NoticePushResult | { status: "error"; message: string };

/** One check's result, or what went wrong with it: a failure must not hide what the other check did. */
async function settle(check: () => Promise<NoticePushResult>): Promise<Outcome> {
  try {
    return await check();
  } catch (error) {
    return { status: "error", message: (error instanceof Error ? error.message : String(error)).slice(0, 120) };
  }
}

/**
 * Called once a day by Vercel Cron: pushes a notification to the phone when a review waits, and another when
 * the salary day came or a finished month is still open. One cron route for both, because a hobby plan
 * allows two cron jobs and the other one pulls the prices.
 *
 * The checks run one after the other (they send to the same devices and prune the same list), and the reply
 * carries both outcomes. It is an error status when either failed, so a failed night shows in the cron log.
 */
export async function GET(request: Request) {
  return handle(async () => {
    const refusal = cronRefusal(request);
    if (refusal) return refusal;
    const q = await db();
    const reviews = await settle(() => pushReviewNotice(q));
    const budget = await settle(() => pushBudgetNotice(q));
    const failed = reviews.status === "error" || budget.status === "error";
    return NextResponse.json({ ...reviews, budget }, { status: failed ? 500 : 200, headers: { "Cache-Control": "no-store" } });
  });
}
