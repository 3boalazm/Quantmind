import { guard, handle, ok } from "@/server/api";
import { db } from "@/server/db";
import { readLink } from "@/server/link";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** What the budget and the portfolio know about each other: the figures the cross-links show. */
export async function GET(request: Request) {
  return handle(async () => {
    await guard(request);
    return ok(await readLink(await db()));
  });
}
