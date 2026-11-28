"use client";

import { useRouter } from "next/navigation";
import { ArrowDownToLine, Coins, ShieldAlert, ShieldCheck, TrendingUp } from "lucide-react";
import { planGap, type LinkCheck } from "@/lib/link";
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

/**
 * Budget side: the portfolio as one more place the money lives. Its cash and its assets are shown
 * apart, and neither is part of «كل الفلوس» above, which counts the budget's own accounts only, so
 * no pound is counted twice. The two buttons are the two ways across.
 */
export function PortfolioGlanceCard() {
  const router = useRouter();
  const app = usePortfolio();
  const link = useLink();
  const { data } = link;
  if (!data) return link.error ? <LoadFailed link={link} /> : null;
  const { value, contributions, place, transferred, withdrawn } = data.portfolio;
  if (value < 0.5 && !transferred.last) return null;
  return (
    <Card className="span-12">
      <CardHead
        title="المحفظة الاستثمارية"
        hint="مكان تاني للفلوس غير حسابات الميزانية: مش داخلة في «كل الفلوس» علشان ماتتحسبش مرتين."
        actions={
          <Button
            size="sm"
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
        }
      />
      <div className="kv">
        <div>
          <b>
            <N>{egp(value)}</N>
          </b>
          <span>القيمة الكلية</span>
        </div>
        <div>
          <b>
            <N>{egp(place.cash)}</N>
          </b>
          <span>كاش مستني (مش مستثمر)</span>
        </div>
        <div>
          <b>
            <N>{egp(place.invested)}</N>
          </b>
          <span>أصول مستثمرة</span>
        </div>
      </div>
      <span className="t-small t-muted">
        إجمالي المدفوع <N>{egp(contributions)}</N> جنيه
        {transferred.last ? (
          <>
            {" · "}آخر تحويل من الميزانية <N>{egp(transferred.last.amount)}</N> جنيه يوم <D>{formatDate(transferred.last.date)}</D>
          </>
        ) : null}
        {withdrawn.last ? (
          <>
            {" · "}آخر سحب للميزانية <N>{egp(withdrawn.last.amount)}</N> جنيه يوم <D>{formatDate(withdrawn.last.date)}</D>
          </>
        ) : null}
      </span>
      <div className="row row--wrap">
        {data.budget.invest_ready >= 0.5 ? (
          <Button size="sm" variant="ink" icon={<Coins />} href="/budget/close">
            حوّل للمحفظة
          </Button>
        ) : null}
        <Button size="sm" variant="soft" icon={<ArrowDownToLine />} href="/budget/income?source=portfolio">
          اسحب للميزانية
        </Button>
      </div>
      <LinkStatus check={data.check} />
    </Card>
  );
}

/** One line under the card: the two sides agree, or how many lines do not. */
function LinkStatus({ check }: { check: LinkCheck }) {
  if (check.ok) {
    return (
      <span className="t-small t-ok row">
        <ShieldCheck /> الربط متطابق: كل تحويل وسحب ليه مقابله في الدفترين.
      </span>
    );
  }
  return (
    <span className="t-small row">
      <ShieldAlert /> فيه <N>{check.issues.length}</N> حركة مش متطابقة بين الميزانية والمحفظة. التفاصيل في التنبيه تحت.
    </span>
  );
}

/**
 * Raised on both sides when the budget and the portfolio disagree about a line that crossed, so a
 * deposit that exists on one side only is seen the day it happens and not months later.
 */
export function LinkCheckNotice() {
  const link = useLink();
  const check = link.data?.check;
  if (!check || check.ok) return null;
  return (
    <div className="span-12">
      <Notice icon={<ShieldAlert />}>
        <b>الميزانية والمحفظة مش متطابقين</b>
        <div className="stack stack--sm">
          {check.issues.map((issue, i) => (
            <span key={`${issue.kind}-${issue.date}-${i}`}>{issue.text}</span>
          ))}
        </div>
        <span className="t-small t-muted">
          اللي اتحوّل: الميزانية <N>{egp(check.sent.budget)}</N> والمحفظة <N>{egp(check.sent.portfolio)}</N> جنيه
          {check.returned.budget > 0 || check.returned.portfolio > 0 ? (
            <>
              {" · "}اللي اتسحب: الميزانية <N>{egp(check.returned.budget)}</N> والمحفظة <N>{egp(check.returned.portfolio)}</N> جنيه
            </>
          ) : null}
          . التصحيح: الحركة اللي في الميزانية بس تتحذف من «حركات الشهر» وتتسجل تاني، واللي في المحفظة بس تتحذف من «العمليات».
        </span>
      </Notice>
    </div>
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
