"use client";

import { useRouter } from "next/navigation";
import { Coins, TrendingUp } from "lucide-react";
import { planGap } from "@/lib/link";
import { egp, formatDate } from "@/lib/format";
import { useLink, type LinkHandle } from "@/state/link";
import { usePortfolio } from "@/state/portfolio-provider";
import { Button, Card, CardHead, Notice } from "@/ui";
import { D, N } from "@/ui/text";
import { cycleLabel } from "./budget/shared";

/** A failed load says so and offers a retry; the cards stay out of the way while loading. */
function LoadFailed({ link }: { link: LinkHandle }) {
  return (
    <div className="span-12">
      <Notice>
        <span>{link.error}</span>{" "}
        <Button size="sm" variant="soft" onClick={() => void link.reload()}>
          حاول تاني
        </Button>
      </Notice>
    </div>
  );
}

/** Portfolio side: what the budget has ready to send, with the button that sends it. */
export function BudgetReadyCard() {
  const link = useLink();
  const { data } = link;
  if (!data) return link.error ? <LoadFailed link={link} /> : null;
  const { invest_ready: ready, pending } = data.budget;
  if (!data.budget.ready || (ready < 0.5 && !pending)) return null;
  return (
    <Card tone="mint" className="span-12">
      <div className="row row--between row--wrap">
        <div className="stack stack--sm">
          <span className="t-label">جاهز للاستثمار من الميزانية</span>
          <div className="num num--md">
            <N>{egp(ready)}</N>
            <small>ج.م</small>
          </div>
          <span className="t-small t-muted">بيتسجل إيداع في الدفتر الحقيقي بعد ما تأكد التحويل.</span>
          {pending ? (
            <span className="t-small t-muted">
              + <N>{egp(pending.to_invest)}</N> جنيه هيتضافوا لما تقفل شهر <D>{cycleLabel(pending.cycle)}</D>
            </span>
          ) : null}
        </div>
        <Button variant="ink" arrow icon={<Coins />} href="/budget/close">
          {ready >= 0.5 ? "حوّل للمحفظة" : "اقفل الشهر"}
        </Button>
      </div>
    </Card>
  );
}

/** Budget side: what the real portfolio is worth now and what the budget last sent to it. */
export function PortfolioGlanceCard() {
  const router = useRouter();
  const app = usePortfolio();
  const link = useLink();
  const { data } = link;
  if (!data) return link.error ? <LoadFailed link={link} /> : null;
  const { value, contributions, transferred } = data.portfolio;
  if (value < 0.5 && !transferred.last) return null;
  return (
    <Card className="span-12">
      <div className="row row--between row--wrap">
        <div className="stack stack--sm">
          <span className="t-label">قيمة محفظتك الاستثمارية (الدفتر الحقيقي)</span>
          <div className="num num--md">
            <N>{egp(value)}</N>
            <small>ج.م</small>
          </div>
          <span className="t-small t-muted">
            إجمالي المدفوع <N>{egp(contributions)}</N> جنيه
            {transferred.last ? (
              <>
                {" · "}آخر تحويل من الميزانية <N>{egp(transferred.last.amount)}</N> جنيه يوم <D>{formatDate(transferred.last.date)}</D>
              </>
            ) : null}
          </span>
        </div>
        <Button
          variant="soft"
          arrow
          icon={<TrendingUp />}
          onClick={() => {
            app.setBook("real");
            router.push("/");
          }}
        >
          عرض المحفظة
        </Button>
      </div>
    </Card>
  );
}

/** Plan screen, real book: the monthly plan against what the budget actually sent. */
export function PlanFromBudget() {
  const link = useLink();
  const { data } = link;
  if (!data) return link.error ? <LoadFailed link={link} /> : null;
  if (!data.budget.ready) return null;
  const { planned, transferred } = data.portfolio;
  const actual = transferred.this_cycle;
  const gap = planGap(planned, actual);
  const waiting = data.budget.invest_ready;
  return (
    <Card tone="soft" className="span-12">
      <CardHead
        title="من الميزانية"
        hint={
          <>
            المخطط مقابل اللي اتحوّل فعلًا للدفتر الحقيقي في الدورة الحالية (<D>{cycleLabel(data.budget.cycle)}</D>).
          </>
        }
        actions={transferred.last ? (
          <Button size="sm" variant="soft" href={`/budget/close?cycle=${encodeURIComponent(transferred.last.cycle.start)}`}>
            تقرير الدورة
          </Button>
        ) : undefined}
      />
      <div className="kv">
        <div>
          <b>
            <N>{egp(planned)}</N>
          </b>
          <span>المخطط (الإضافة الشهرية)</span>
        </div>
        <div>
          <b>
            <N>{egp(actual)}</N>
          </b>
          <span>اتحوّل فعلًا</span>
        </div>
        <div>
          <b>{gap.kind === "more" ? <N>{`+${egp(gap.by)}`}</N> : gap.kind === "less" ? <N>{`−${egp(gap.by)}`}</N> : <N>0</N>}</b>
          <span>الفرق</span>
        </div>
      </div>
      {gap.kind === "more" ? (
        <Notice>
          اتحوّل أكتر من المخطط بـ <N>{egp(gap.by)}</N> جنيه. الخطة بتوزّع المبلغ الفعلي، والإضافة الشهرية في الإعدادات زي ما هي.
        </Notice>
      ) : null}
      {gap.kind === "less" ? (
        <Notice>
          اتحوّل أقل من المخطط بـ <N>{egp(gap.by)}</N> جنيه. الخطة بتوزّع المبلغ الفعلي بس.
        </Notice>
      ) : null}
      {gap.kind === "none" ? <Notice>لسه مفيش تحويل من الميزانية في الدورة الحالية.</Notice> : null}
      {waiting >= 0.5 ? (
        <Notice>
          فيه <N>{egp(waiting)}</N> جنيه جاهزين في الميزانية ولسه ماتحولوش. المبلغ اللي فوق معاينة ليهم.{" "}
          <Button size="sm" variant="soft" href="/budget/close">
            حوّل للمحفظة
          </Button>
        </Notice>
      ) : null}
    </Card>
  );
}
