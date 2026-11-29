"use client";

import { Bitcoin, CalendarCheck2, CalendarClock, Layers } from "lucide-react";
import { useState, type ReactNode } from "react";
import { egp, formatDate, signedEgp } from "@/lib/format";
import type { CryptoSlice } from "@/lib/crypto-slice";
import type { DueReason, PeriodRow, PeriodSnapshot, PeriodStep, PeriodView, Projection } from "@/lib/period-plan";
import { usePeriod, type PeriodHandle } from "@/state/period";
import { Badge, Bubble, Button, Card, CardHead, Notice, Tabs } from "@/ui";
import { D, N } from "@/ui/text";

const pct0 = (value: number) => `${Math.round(value)}%`;

/** A bucket with nothing to say (no target, nothing held, nothing coming) is left out of the tables. */
const shown = (rows: PeriodRow[]) => rows.filter((r) => r.target > 0 || Math.abs(r.before) >= 0.5 || Math.abs(r.after) >= 0.5 || Math.abs(r.added) >= 0.5);

const monthsLabel = (months: number) => (months === 1 ? "شهر" : months === 2 ? "شهرين" : `${months} شهور`);

function reasonText(reason: DueReason, snap: PeriodSnapshot, view: PeriodView): ReactNode {
  switch (reason) {
    case "ended":
      return (
        <>
          الفترة ({monthsLabel(snap.months)}) خلصت يوم <D>{formatDate(snap.end)}</D>.
        </>
      );
    case "stage":
      return (
        <>
          المحفظة دخلت مرحلة تانية: <N>{snap.stage_start}</N> ← <N>{view.proposal.stage_start}</N>، والتوزيع المستهدف اتغيّر.
        </>
      );
    case "monthly":
      return (
        <>
          الإضافة الشهرية اتغيّرت: من <N>{egp(snap.monthly)}</N> لـ <N>{egp(view.monthly)}</N> جنيه.
        </>
      );
    case "targets":
      return <>نسب المستهدف في المرحلة اتعدّلت في الإعدادات.</>;
  }
}

/** What goes into each bucket over a period and where the portfolio ends up; `done` adds what was bought so far. */
function PlanTable({ projection, done, caption }: { projection: Projection; done?: Record<string, number>; caption: string }) {
  const rows = shown(projection.rows);
  return (
    <div className="table-wrap">
      <table className="table table--fit">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">الشريحة</th>
            <th scope="col">هيدخلها (جنيه)</th>
            {done ? <th scope="col">اتنفّذ (جنيه)</th> : null}
            <th scope="col">هتبقى في آخرها</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.bucket}>
              <td>
                <b>{r.label}</b> {r.closed ? <Badge tone="peach">مقفولة</Badge> : null}
              </td>
              <td data-label="هيدخلها (جنيه)">
                <N>{egp(r.added)}</N>
              </td>
              {done ? (
                <td data-label="اتنفّذ (جنيه)">
                  <N>{egp(done[r.bucket] ?? 0)}</N>
                </td>
              ) : null}
              <td data-label="هتبقى في آخرها">
                <N>{pct0(r.weight)}</N> <span className="t-muted">من</span> <N>{pct0(r.target)}</N>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The fixed plan and the proposed one, bucket by bucket, with the difference. */
function CompareTable({ old, next }: { old: PeriodSnapshot; next: Projection }) {
  const byBucket = new Map<string, { label: string; before: number; after: number }>();
  for (const r of shown(old.rows)) byBucket.set(r.bucket, { label: r.label, before: r.added, after: 0 });
  for (const r of shown(next.rows)) byBucket.set(r.bucket, { label: r.label, before: byBucket.get(r.bucket)?.before ?? 0, after: r.added });
  const order = [...next.rows, ...old.rows].map((r) => r.bucket);
  const keys = [...byBucket.keys()].sort((a, b) => order.indexOf(a) - order.indexOf(b));
  return (
    <div className="table-wrap">
      <table className="table table--fit">
        <caption className="sr-only">مقارنة توزيع الفترة المثبّتة بالمقترح الجديد</caption>
        <thead>
          <tr>
            <th scope="col">الشريحة</th>
            <th scope="col">المثبّت (جنيه)</th>
            <th scope="col">الجديد (جنيه)</th>
            <th scope="col">الفرق</th>
          </tr>
        </thead>
        <tbody>
          {keys.map((bucket) => {
            const row = byBucket.get(bucket)!;
            return (
              <tr key={bucket}>
                <td>
                  <b>{row.label}</b>
                </td>
                <td data-label="المثبّت (جنيه)">
                  <N>{egp(row.before)}</N>
                </td>
                <td data-label="الجديد (جنيه)">
                  <N>{egp(row.after)}</N>
                </td>
                <td data-label="الفرق">
                  <N>{signedEgp(row.after - row.before)}</N>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Totals({ projection }: { projection: Projection }) {
  const change = projection.stage_changes[0];
  return (
    <>
      <div className="kv">
        <div>
          <b>
            <N>{egp(projection.contributed)}</N>
          </b>
          <span>فلوس جديدة في الفترة (جنيه)</span>
        </div>
        <div>
          <b>
            <N>{egp(projection.total_after)}</N>
          </b>
          <span>قيمة المحفظة في آخرها (جنيه)</span>
        </div>
        <div>
          <b>
            <N>{projection.stage_end}</N>
          </b>
          <span>المرحلة في آخرها</span>
        </div>
      </div>
      {change ? (
        <Notice>
          المحفظة بتعدّي لمرحلة <N>{change.to}</N> في الشهر <N>{change.month}</N> من الفترة، فالتوزيع بيتغيّر من هناك.
        </Notice>
      ) : null}
      {projection.wallet_after >= 1 ? (
        <span className="t-small t-muted">
          فاضل <N>{egp(projection.wallet_after)}</N> جنيه نقد لسه متوزعش (أقل من أصغر أمر ممكن).
        </span>
      ) : null}
    </>
  );
}

/** A closed bucket takes no new money: its share waits in cash until it opens. */
function ClosedNotes({ projection }: { projection: Projection }) {
  return (
    <>
      {shown(projection.rows)
        .filter((r) => r.closed)
        .map((r) => (
          <Notice key={r.bucket}>
            «{r.label}» مقفولة طول الفترة، فنصيبها (حوالي <N>{egp(Math.max(0, (r.target / 100) * projection.total_after - r.after))}</N> جنيه) بيتجمّع في النقد لحد ما تتفتح.
          </Notice>
        ))}
    </>
  );
}

function Months({ steps }: { steps: PeriodStep[] }) {
  return (
    <details className="period__months">
      <summary>التفصيل شهر بشهر</summary>
      <ul className="checks t-small">
        {steps.map((step) => (
          <li key={step.date}>
            <D>{formatDate(step.date)}</D>: <N>{egp(step.investable)}</N> جنيه ←{" "}
            {step.moves.length
              ? step.moves.map((m, i) => (
                  <span key={`${m.bucket}-${m.kind}-${i}`}>
                    {i ? " · " : ""}
                    {m.label} <N>{egp(m.amount)}</N>
                    {m.kind === "transfer" ? " (تحويل من النقد)" : ""}
                  </span>
                ))
              : "مفيش أوامر"}
          </li>
        ))}
      </ul>
    </details>
  );
}

/** The crypto slice stands apart from the portfolio: its own share, closed to real money, never in the figures above. */
function CryptoLine({ crypto, months }: { crypto: CryptoSlice; months: number }) {
  const { paper } = crypto;
  return (
    <Notice block icon={<Bitcoin />}>
      <b>شريحة الكريبتو (منفصلة):</b> <N>{egp(crypto.monthly)}</N> جنيه في الشهر، يعني <N>{egp(crypto.monthly * months)}</N> في الفترة.
      {crypto.locked ? " مقفولة: مفيش شراء حقيقي لحد ما شرط الدخول يتحقق، فالمبلغ ده مش داخل في الأرقام اللي فوق ومش بيتحرك من فلوسك." : ""}
      {paper ? (
        <>
          {" "}
          على الورق «دفعت» <N>{egp(paper.paid)}</N> جنيه والدفاتر التجريبية بين <N>{egp(paper.low)}</N> و <N>{egp(paper.high)}</N> (مش فلوس حقيقية).
        </>
      ) : (
        " الدفاتر التجريبية لسه ما بدأتش تحسب."
      )}{" "}
      <Button size="sm" variant="soft" href="/lab">
        الدفاتر التجريبية
      </Button>
    </Notice>
  );
}

function MonthsPicker({ period, data }: { period: PeriodHandle; data: PeriodView }) {
  return (
    <div className="row row--wrap">
      <span className="t-label">طول الفترة الجاية</span>
      <Tabs
        label="طول الفترة الجاية"
        value={String(data.months)}
        options={data.choices.map((m) => ({ value: String(m), label: monthsLabel(m) }))}
        onChange={(value) => void period.setMonths(Number(value))}
      />
    </div>
  );
}

const NO_RETURNS = "الحساب بالإضافة الشهرية وأسعار النهارده، من غير افتراض عوائد، ومن غير أي بيع.";

/**
 * «الفترة دي هنعمل إيه»: the plan for a stretch of months. One period is fixed at a time; when it ends or
 * the stage or the scope changes, the new plan is shown beside it and nothing changes until it is confirmed.
 */
export function PeriodCard() {
  const period = usePeriod();
  const { data } = period;
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!data) {
    return period.error ? (
      <Card tone="soft" className="span-12">
        <Notice role="alert">
          {period.error}{" "}
          <Button size="sm" variant="soft" onClick={() => void period.reload()}>
            جرّب تاني
          </Button>
        </Notice>
      </Card>
    ) : null;
  }

  const { active, due, proposal } = data;
  const snapshot = active?.snapshot ?? null;
  const mode = !snapshot ? "first" : due.length ? "due" : preview ? "preview" : "holding";

  const confirm = async () => {
    setBusy(true);
    try {
      if (await period.confirm(proposal)) setPreview(false);
    } finally {
      setBusy(false);
    }
  };

  if (mode === "holding" && snapshot && active) {
    return (
      <Card className="span-12">
        <CardHead
          title="الفترة دي هنعمل إيه"
          hint={
            <>
              من <D>{formatDate(snapshot.start)}</D> لحد <D>{formatDate(snapshot.end)}</D> ({monthsLabel(snapshot.months)}) · إضافة شهرية <N>{egp(snapshot.monthly)}</N> جنيه
            </>
          }
          actions={
            <Bubble tone="lime">
              <CalendarCheck2 />
            </Bubble>
          }
        />
        <div className="row row--wrap" style={{ gap: 6 }}>
          <Badge tone="lime">
            فاضل <N>{Math.max(0, active.days_left)}</N> يوم
          </Badge>
          <Badge tone="mint">
            المرحلة <N>{snapshot.stage_start}</N>
          </Badge>
          <span className="t-small t-muted">اتثبّتت يوم <D>{formatDate(snapshot.confirmed_on)}</D></span>
        </div>
        <PlanTable projection={snapshot} done={active.done} caption="توزيع الفترة المثبّتة وما اتنفّذ منه" />
        <ClosedNotes projection={snapshot} />
        <Totals projection={snapshot} />
        <Months steps={snapshot.steps} />
        <CryptoLine crypto={data.crypto} months={snapshot.months} />
        <span className="t-small t-muted">{NO_RETURNS}</span>
        <div className="row row--wrap">
          <Button size="sm" variant="soft" icon={<CalendarClock />} onClick={() => setPreview(true)}>
            احسب فترة جديدة دلوقتي
          </Button>
        </div>
      </Card>
    );
  }

  return (
    <Card className="span-12">
      <CardHead
        title={mode === "first" ? "الفترة دي هنعمل إيه" : "الفترة الجاية هنعمل إيه"}
        hint={
          <>
            من <D>{formatDate(proposal.start)}</D> لحد <D>{formatDate(proposal.end)}</D> ({monthsLabel(proposal.months)}) · إضافة شهرية <N>{egp(proposal.monthly)}</N> جنيه
          </>
        }
        actions={
          <Bubble tone="lime">
            <Layers />
          </Bubble>
        }
      />
      {mode === "first" ? <Notice icon={<CalendarClock />}>لسه مفيش فترة متثبّتة. ده الاقتراح، ولما تثبّته هيبقى هو الخطة اللي بتتابعها لحد آخر الفترة.</Notice> : null}
      {mode === "preview" ? <Notice icon={<CalendarClock />}>معاينة بس: الفترة المثبّتة لسه ماشية زي ما هي لحد ما تثبّت التوزيع الجديد.</Notice> : null}
      {mode === "due" && snapshot ? (
        <Notice icon={<CalendarClock />} role="status">
          <b>محتاجة قرارك:</b>
          <ul className="checks">
            {due.map((reason) => (
              <li key={reason}>{reasonText(reason, snapshot, data)}</li>
            ))}
          </ul>
          الاقتراح الجديد تحت جنب المثبّت. مفيش حاجة اتغيّرت لحد ما تثبّته.
        </Notice>
      ) : null}
      <MonthsPicker period={period} data={data} />
      {snapshot ? (
        <>
          <CompareTable old={snapshot} next={proposal} />
          {snapshot.months !== proposal.months ? (
            <span className="t-small t-muted">
              طول الفترة اختلف ({monthsLabel(snapshot.months)} ← {monthsLabel(proposal.months)})، فجزء من الفرق بسببه.
            </span>
          ) : null}
        </>
      ) : null}
      <PlanTable projection={proposal} caption="توزيع الفترة المقترحة ونتيجته" />
      <ClosedNotes projection={proposal} />
      <Totals projection={proposal} />
      <Months steps={proposal.steps} />
      <CryptoLine crypto={data.crypto} months={proposal.months} />
      <span className="t-small t-muted">{NO_RETURNS}</span>
      <div className="row row--wrap">
        <Button variant="ink" icon={<CalendarCheck2 />} disabled={busy} aria-busy={busy} onClick={() => void confirm()}>
          {mode === "first" ? "ثبّت الفترة دي" : "ثبّت التوزيع الجديد"}
        </Button>
        {mode === "preview" ? (
          <Button variant="soft" onClick={() => setPreview(false)}>
            إلغاء المعاينة
          </Button>
        ) : null}
      </div>
    </Card>
  );
}
