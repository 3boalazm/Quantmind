import { body, bookOf, guard, handle, HttpError, ok } from "@/server/api";
import { db } from "@/server/db";
import { confirmPeriod, readPeriod, setPeriodMonths } from "@/server/period";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The plan for the current period: what is fixed, how far it got, and what a new one would be. */
export async function GET(request: Request) {
  return handle(async () => {
    await guard(request);
    const book = bookOf(new URL(request.url).searchParams.get("book") ?? "paper");
    return ok(await readPeriod(await db(), book));
  });
}

/** Changes the length of the next period, or fixes the proposed plan as the period. Nothing else changes. */
export async function POST(request: Request) {
  return handle(async () => {
    await guard(request, true);
    const data = await body(request);
    const book = bookOf(data.book);
    const q = await db();
    switch (data.op) {
      case "months":
        return ok({ ...(await setPeriodMonths(q, book, data.months)), message: "اتغيّر طول الفترة الجاية. الفترة المثبّتة زي ما هي." });
      case "confirm":
        return ok({ ...(await confirmPeriod(q, book, { months: data.months, total_after: data.total_after })), message: "اتثبّتت الفترة. التوزيع ده هو اللي هتتابعه لحد آخرها." });
      default:
        throw new HttpError(400, "نوع العملية غير معروف.");
    }
  });
}
