"use client";

import { useRouter } from "next/navigation";
import { ArrowDownToLine, Bell, Bitcoin, Coins, Landmark, LifeBuoy, ShieldAlert, ShieldCheck, TrendingUp } from "lucide-react";
import { planGap, type LinkCheck, type LinkView } from "@/lib/link";
import { egp, formatDate } from "@/lib/format";
import { useLink, type LinkHandle } from "@/state/link";
import { usePortfolio } from "@/state/portfolio-provider";
import { Button, Card, CardHead, Notice, Progress } from "@/ui";
import { PillBars, type BarDatum } from "@/ui/charts";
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
      <CryptoNote crypto={data.crypto} />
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

/** The crypto slice beside the figures and never inside them: its own monthly share, and what the paper books say. */
function CryptoNote({ crypto }: { crypto: LinkView["crypto"] }) {
  const { paper } = crypto;
  return (
    <span className="t-small t-muted row">
      <Bitcoin aria-hidden />
      <span>
        شريحة الكريبتو منفصلة ومش داخلة في الأرقام دي: <N>{egp(crypto.monthly)}</N> جنيه في الشهر
        {crypto.locked ? "، مقفولة ومفيش تحويل ليها لحد ما شرط الدخول يتحقق" : ""}
        {paper ? (
          <>
            . على الورق «دفعت» <N>{egp(paper.paid)}</N> والدفاتر التجريبية بين <N>{egp(paper.low)}</N> و <N>{egp(paper.high)}</N> (مش فلوس حقيقية)
          </>
        ) : null}
        .
      </span>
    </span>
  );
}

/** One line under the card: the two sides agree, or how many lines do not. */
function LinkStatus({ check }: { check: LinkCheck }) {
  if (check.ok) {
    return (
      <span className="t-small t-ok row">
        <ShieldCheck aria-hidden /> الربط متطابق: كل تحويل وسحب ليه مقابله في الدفترين.
      </span>
    );
  }
  return (
    <span className="t-small t-warn row">
      <ShieldAlert aria-hidden /> فيه <N>{check.issues.length}</N> حركة مش متطابقة بين الميزانية والمحفظة. التفاصيل في التنبيه تحت.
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
      <Notice icon={<ShieldAlert aria-hidden />} role="alert" block>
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

/* ---------------------------------------------------------------- net worth, emergency fund, commitments */

const monthLabel = (month: string) => `${month.slice(5)}/${month.slice(2, 4)}`;

function netWorthBars(series: LinkView["networth"]["series"]): BarDatum[] {
  return series.map((point, i) => ({
    label: monthLabel(point.month),
    value: Math.max(0, Math.round(point.total)),
    inner: Math.max(0, Math.round(point.portfolio)),
    title: `${i === series.length - 1 ? "دلوقتي" : formatDate(point.date)}: الإجمالي ${egp(point.total)} · منها في المحفظة ${egp(point.portfolio)}`,
  }));
}

/** Everything held once, with a column for each month: transfers between the two sides do not move it. */
export function NetWorthCard({ data }: { data: LinkView }) {
  const { now, change, series } = data.networth;
  if (now.total < 0.5 && series.length < 2) return null;
  return (
    <Card className="span-7">
      <CardHead
        title="صافي الثروة"
        hint="حسابات الميزانية + المحفظة (كاش وأصول) مرة واحدة. التحويل بينهم مابيغيّرش الرقم؛ اللي بيغيّره الدخل والمصروف وأسعار الأصول."
        actions={<Landmark aria-hidden />}
      />
      <div className="row row--between row--wrap">
        <div className="stack stack--sm">
          <div className="num num--md">
            <N>{egp(now.total)}</N>
            <small>ج.م</small>
          </div>
          {change !== null ? (
            <span className="t-small t-muted">
              {change === 0 ? (
                "زي آخر الشهر اللي فات."
              ) : (
                <>
                  {change > 0 ? "زاد" : "نقص"} <N>{egp(Math.abs(change))}</N> جنيه عن آخر الشهر اللي فات
                </>
              )}
            </span>
          ) : null}
        </div>
        <div className="kv">
          <div>
            <b>
              <N>{egp(now.budget)}</N>
            </b>
            <span>في حسابات الميزانية</span>
          </div>
          <div>
            <b>
              <N>{egp(now.portfolio)}</N>
            </b>
            <span>في المحفظة</span>
          </div>
        </div>
      </div>
      {series.length > 1 ? (
        <>
          <div aria-hidden>
            <PillBars data={netWorthBars(series)} hot={series.length - 1} />
          </div>
          <div className="sr-only">
            <table>
              <caption>صافي الثروة شهر بشهر</caption>
              <thead>
                <tr>
                  <th scope="col">الشهر</th>
                  <th scope="col">الإجمالي (جنيه)</th>
                  <th scope="col">منه في المحفظة (جنيه)</th>
                </tr>
              </thead>
              <tbody>
                {series.map((p) => (
                  <tr key={p.month}>
                    <th scope="row">{monthLabel(p.month)}</th>
                    <td>{egp(p.total)}</td>
                    <td>{egp(p.portfolio)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
      <span className="t-small t-muted">العمود الفاتح الإجمالي، والغامق نصيب المحفظة منه.</span>
      <CryptoNote crypto={data.crypto} />
    </Card>
  );
}

/** The emergency fund against its target: the condition for buying stocks, or a nudge to set one. */
export function EmergencyCard({ data }: { data: LinkView }) {
  const e = data.emergency;
  if (!e.enabled) {
    if (!data.budget.ready) return null;
    return (
      <div className="span-5">
        <Notice icon={<LifeBuoy aria-hidden />}>
          <b>صندوق الطوارئ</b>
          <span className="t-small">
            حدّد كام شهر مصروف لازم يتغطوا قبل ما تشتري أسهم، والأسهم بتستنى في النقد لحد ما الصندوق يكتمل.
          </span>
          <Button size="sm" variant="soft" href="/budget/setup">
            حدّد الهدف
          </Button>
        </Notice>
      </div>
    );
  }
  return (
    <Card className="span-5" tone={e.met ? "mint" : undefined}>
      <CardHead title="صندوق الطوارئ" hint={`هدفه ${e.months} شهور مصروف.`} actions={<LifeBuoy aria-hidden />} />
      <div className="num num--md">
        <N>{egp(e.held)}</N>
        <small>
          من <N>{egp(e.target)}</N> جنيه
        </small>
      </div>
      <Progress value={e.pct} lime={e.met} />
      <span className="t-small t-muted">
        {e.target < 0.5 ? (
          "لسه مفيش مصروف يتحسب منه الهدف، فبوابة الأسهم مفتوحة."
        ) : e.met ? (
          "الصندوق مكتمل: بوابة الأسهم مفتوحة."
        ) : (
          <>
            ناقص <N>{egp(e.missing)}</N> جنيه ({e.pct}%). الأسهم مقفولة ونصيبها بيتجمع في النقد لحد ما يكتمل.
          </>
        )}
      </span>
      <span className="t-small t-muted">
        المصروف الشهري <N>{egp(e.spend.amount)}</N> جنيه{" "}
        {e.spend.basis === "actual" ? `(متوسط آخر ${e.spend.months} شهور اتقفلت)` : e.spend.basis === "planned" ? "(من الخطة، لحد ما يخلص شهر)" : ""}
      </span>
    </Card>
  );
}

/** What slipped: the investment rate under the person's own target, or ready money left waiting. */
export function CommitmentsList({ data }: { data: LinkView }) {
  const { lowRate, waiting } = data.commitments;
  if (!lowRate && !waiting) return null;
  return (
    <div className="stack">
      {lowRate ? (
        <Notice icon={<Bell aria-hidden />}>
          <b>نسبة الاستثمار تحت هدفك</b>
          <span>
            هدفك <N>{lowRate.target}</N>% من الدخل، وآخر {lowRate.months.length} شهور اتقفلوا على{" "}
            {lowRate.months.map((m, i) => (
              <span key={m.start}>
                {i > 0 ? " و" : ""}
                <N>{m.rate}</N>%
              </span>
            ))}
            .
          </span>
          <Button size="sm" variant="soft" href="/budget/setup">
            عدّل الهدف أو الخطة
          </Button>
        </Notice>
      ) : null}
      {waiting ? (
        <Notice icon={<Bell aria-hidden />}>
          <b>فلوس جاهزة للاستثمار مستنية</b>
          <span>
            <N>{egp(waiting.amount)}</N> جنيه في فئة الاستثمار من <D>{formatDate(waiting.since)}</D> (بقالهم <N>{waiting.days}</N> يوم) ولسه ماتحولوش للمحفظة.
          </span>
          <Button size="sm" variant="ink" icon={<Coins />} href="/budget/close">
            حوّل للمحفظة
          </Button>
        </Notice>
      ) : null}
    </div>
  );
}

/** Budget overview: net worth, the emergency fund and anything that slipped. */
export function BudgetHealthCards() {
  const link = useLink();
  const { data } = link;
  if (!data) return link.error ? <LoadFailed link={link} /> : null;
  return (
    <>
      <NetWorthCard data={data} />
      <EmergencyCard data={data} />
      {data.commitments.any ? (
        <div className="span-12">
          <CommitmentsList data={data} />
        </div>
      ) : null}
    </>
  );
}

/** Dashboard and follow-up: only what slipped, nothing when all is fine. `standalone` brings its own grid for screens that are not one. */
export function CommitmentsNotice({ standalone }: { standalone?: boolean }) {
  const link = useLink();
  if (!link.data || !link.data.commitments.any) return null;
  const list = (
    <div className="span-12">
      <CommitmentsList data={link.data} />
    </div>
  );
  return standalone ? <div className="bento">{list}</div> : list;
}
