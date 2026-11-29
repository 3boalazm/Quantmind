"use client";

import { useState } from "react";
import { Archive, ArchiveRestore, ArrowDown, ArrowUp, Check, Ellipsis, Pencil, Plus, Settings2, Trash2, X } from "lucide-react";
import { isOpen, type Account, type AccountKind, type BudgetView, type Category, type CategoryKind } from "@/lib/budget";
import { egp, egp2 } from "@/lib/format";
import { useBudget, type BudgetHandle } from "@/state/budget";
import { useLink } from "@/state/link";
import { Badge, Button, Card, CardHead, Field, IconButton, Input, Notice, PageHead, Select } from "@/ui";
import { N } from "@/ui/text";
import { ACCOUNT_LABEL, BudgetGate, BudgetNav, KIND_LABEL, KIND_TONE } from "./shared";

const KINDS: CategoryKind[] = ["spend", "buffer", "invest"];
const KIND_HELP: Record<CategoryKind, string> = {
  spend: "مصاريفك العادية. الباقي منها آخر الشهر بيروح للاستثمار.",
  buffer: "احتياطي للي بيطلع من غير حساب. رصيدها بيترحّل ومابيروحش للاستثمار.",
  invest: "اللي بيتجمع فيها بيتحوّل للمحفظة بتأكيد منك. فئة واحدة بس.",
};
const ACCOUNT_KINDS: AccountKind[] = ["bank", "cash", "wallet"];

export function BudgetSetup() {
  const budget = useBudget();
  return (
    <>
      <PageHead
        eyebrow={
          <>
            <Settings2 /> الميزانية
          </>
        }
        title="إعداد الميزانية"
        subtitle="يوم المرتب، الفئات ومبلغ كل فئة، وأماكن فلوسك. كله بيتحفظ في قاعدة بياناتك بس."
      />
      <BudgetNav />
      <BudgetGate budget={budget} setup>
        {(data) => (
          <div className="bento">
            <Steps data={data} />
            <Payday data={data} budget={budget} />
            <Accounts data={data} budget={budget} />
            <Goals budget={budget} />
            <Categories data={data} budget={budget} />
          </div>
        )}
      </BudgetGate>
    </>
  );
}

function Steps({ data }: { data: BudgetView }) {
  if (data.ready && data.entries.length > 0) return null;
  const hasCategories = data.categories.some((c) => !c.archived);
  const hasAccounts = data.accounts.some((a) => !a.archived);
  const steps = [
    { done: data.payday !== null, text: "حدّد يوم نزول المرتب." },
    { done: hasAccounts, text: "أضف أماكن فلوسك: حساب البنك، الكاش، المحفظة الإلكترونية." },
    { done: hasCategories, text: "أضف فئاتك ومبلغ كل فئة من المرتب، ومعاهم فئة للعوارض وفئة للاستثمار." },
    { done: false, text: "من «دخل وتوزيع»: سجّل رصيد كل حساب كرصيد افتتاحي ووزّعه على الفئات." },
  ];
  return (
    <div className="span-12">
      <Notice block>
        <b>البداية في 4 خطوات</b>
        <ul className="checks">
          {steps.map((step) => (
            <li key={step.text} className={step.done ? "t-muted" : undefined}>
              {step.done ? "✓ " : ""}
              {step.text}
            </li>
          ))}
        </ul>
        {data.ready ? (
          <Button size="sm" variant="ink" href="/budget/income" arrow>
            سجّل الرصيد الافتتاحي
          </Button>
        ) : null}
      </Notice>
    </div>
  );
}

function Payday({ data, budget }: { data: BudgetView; budget: BudgetHandle }) {
  const [payday, setPayday] = useState(data.payday === null ? "" : String(data.payday));
  const [busy, setBusy] = useState(false);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    await budget.post({ op: "settings_save", payday });
    setBusy(false);
  };
  return (
    <Card className="span-4">
      <CardHead title="يوم نزول المرتب" hint="الشهر المالي بيبدأ منه وبينتهي قبل المرتب اللي بعده." />
      <form className="stack" onSubmit={submit}>
        <Field label="يوم في الشهر (1 إلى 31)">
          <Input type="number" inputMode="numeric" dir="ltr" required min="1" max="31" step="1" value={payday} onChange={(event) => setPayday(event.target.value)} />
        </Field>
        <p className="t-small t-muted">لو الشهر أقصر من اليوم ده، الشهر المالي بيبدأ من آخر يوم فيه.</p>
        <Button type="submit" variant="ink" disabled={busy || payday === String(data.payday ?? "")}>
          {busy ? "جاري الحفظ…" : "احفظ"}
        </Button>
      </form>
    </Card>
  );
}

/** The two goals the rest of the app measures against; an empty field turns its goal off. */
/** What is wrong with a goal field, or "" when it is fine (empty means the goal is off). Mirrors what the server accepts. */
function goalError(value: string, max: number, unit: string): string {
  if (value.trim() === "") return "";
  const n = Number(value);
  if (!Number.isFinite(n)) return "اكتب رقم.";
  if (n < 0 || n > max) return `لازم يكون بين 0 و${max} ${unit}.`;
  return "";
}

function Goals({ budget }: { budget: BudgetHandle }) {
  const link = useLink();
  const saved = link.data
    ? { months: link.data.emergency.enabled ? String(link.data.emergency.months) : "", target: link.data.commitments.target === null ? "" : String(link.data.commitments.target) }
    : null;
  const [months, setMonths] = useState<string | null>(null);
  const [target, setTarget] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!saved) {
    return (
      <Card className="span-12">
        <CardHead title="الأهداف" hint={link.error ?? "جاري التحميل…"} />
        {link.error ? (
          <Button variant="soft" onClick={() => void link.reload()}>
            حاول تاني
          </Button>
        ) : null}
      </Card>
    );
  }
  const monthsValue = months ?? saved.months;
  const targetValue = target ?? saved.target;
  const dirty = monthsValue !== saved.months || targetValue !== saved.target;
  const monthsError = goalError(monthsValue, 24, "شهر");
  const targetError = goalError(targetValue, 100, "%");
  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || !dirty) return;
    if (monthsError || targetError) {
      // the message is already under the field; the cursor goes to the first one that needs fixing
      event.currentTarget.querySelector<HTMLInputElement>('[aria-invalid="true"]')?.focus();
      return;
    }
    setBusy(true);
    const done = await budget.post({ op: "goals_save", emergency_months: monthsValue, invest_target: targetValue });
    if (done) {
      await link.reload();
      setMonths(null);
      setTarget(null);
    }
    setBusy(false);
  };
  return (
    <Card className="span-12">
      <CardHead title="الأهداف" hint="صندوق الطوارئ بيقفل شراء الأسهم لحد ما يكتمل، والنسبة المستهدفة بتنبّهك لما الاستثمار يقل عنها." />
      <form className="stack" onSubmit={submit} noValidate aria-busy={busy}>
        <div className="row row--wrap">
          <Field label="صندوق الطوارئ (شهور مصروف)" error={monthsError}>
            <Input
              type="number"
              inputMode="decimal"
              dir="ltr"
              min="0"
              max="24"
              step="0.5"
              placeholder="مقفول"
              value={monthsValue}
              aria-invalid={monthsError ? true : undefined}
              onChange={(event) => setMonths(event.target.value)}
            />
          </Field>
          <Field label="نسبة الاستثمار المستهدفة (% من الدخل)" error={targetError}>
            <Input
              type="number"
              inputMode="decimal"
              dir="ltr"
              min="0"
              max="100"
              step="1"
              placeholder="من غير هدف"
              value={targetValue}
              aria-invalid={targetError ? true : undefined}
              onChange={(event) => setTarget(event.target.value)}
            />
          </Field>
        </div>
        <p className="t-small t-muted">الصندوق = رصيد فئات «احتياطي». الهدف = الشهور دي × متوسط مصروفك الفعلي. سيبه فاضي لو مش عايز شراء الأسهم يتقفل.</p>
        <Button type="submit" variant="ink" disabled={busy || !dirty}>
          {busy ? "جاري الحفظ…" : "احفظ الأهداف"}
        </Button>
      </form>
    </Card>
  );
}

/** Moves one row up or down and stores the new order. */
function reorder<T extends { id: number }>(rows: T[], id: number, delta: -1 | 1): number[] | null {
  const ids = rows.map((r) => r.id);
  const index = ids.indexOf(id);
  const target = index + delta;
  if (index < 0 || target < 0 || target >= ids.length) return null;
  [ids[index], ids[target]] = [ids[target], ids[index]];
  return ids;
}

function Accounts({ data, budget }: { data: BudgetView; budget: BudgetHandle }) {
  const [name, setName] = useState("");
  const [kind, setKind] = useState<AccountKind>("bank");
  const [editing, setEditing] = useState<Account | null>(null);
  const [busy, setBusy] = useState(false);

  const add = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    const done = await budget.post({ op: "account_save", name, kind });
    setBusy(false);
    if (done) setName("");
  };

  return (
    <Card className="span-8">
      <CardHead title="أماكن الفلوس" hint="كل مصروف بيتخصم من مكان، فرصيد كل مكان يفضل مطابق للي معاك." />
      <div className="list">
        {data.accounts.map((a) => {
          const balance = data.balances.accounts[a.id] ?? 0;
          if (editing?.id === a.id) {
            return (
              <form
                key={a.id}
                className="list__row budget-edit"
                onSubmit={async (event) => {
                  event.preventDefault();
                  const done = await budget.post({ op: "account_save", id: a.id, name: editing.name, kind: editing.kind, archived: a.archived });
                  if (done) setEditing(null);
                }}
              >
                <Input className="input--sm grow" required maxLength={40} aria-label="اسم الحساب" value={editing.name} onChange={(event) => setEditing({ ...editing, name: event.target.value })} />
                <Select className="select--sm" aria-label="النوع" value={editing.kind} onChange={(event) => setEditing({ ...editing, kind: event.target.value as AccountKind })}>
                  {ACCOUNT_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {ACCOUNT_LABEL[k]}
                    </option>
                  ))}
                </Select>
                <IconButton size="sm" variant="ink" label="حفظ" type="submit">
                  <Check />
                </IconButton>
                <IconButton size="sm" variant="soft" label="إلغاء" onClick={() => setEditing(null)}>
                  <X />
                </IconButton>
              </form>
            );
          }
          return (
            <div key={a.id} className="list__row budget-row">
              <div className="list__main">
                <b>
                  {a.name} {a.archived ? <Badge tone="outline">مؤرشف</Badge> : null}
                </b>
                <span>
                  {ACCOUNT_LABEL[a.kind]} · الرصيد <N>{egp2(balance)}</N>
                </span>
              </div>
              <RowActions
                archived={a.archived}
                onUp={() => {
                  const ids = reorder(data.accounts, a.id, -1);
                  return ids ? budget.post({ op: "order", what: "accounts", ids }) : undefined;
                }}
                onDown={() => {
                  const ids = reorder(data.accounts, a.id, 1);
                  return ids ? budget.post({ op: "order", what: "accounts", ids }) : undefined;
                }}
                onEdit={() => setEditing(a)}
                onArchive={() => budget.post({ op: "account_save", id: a.id, name: a.name, kind: a.kind, archived: !a.archived })}
                onDelete={() => budget.post({ op: "account_delete", id: a.id })}
              />
            </div>
          );
        })}
      </div>
      <form className="jline budget-add" onSubmit={add}>
        <Input className="input--sm" required maxLength={40} placeholder="اسم الحساب (مثلًا: حساب البنك)" aria-label="اسم حساب جديد" value={name} onChange={(event) => setName(event.target.value)} />
        <Select className="select--sm" aria-label="النوع" value={kind} onChange={(event) => setKind(event.target.value as AccountKind)}>
          {ACCOUNT_KINDS.map((k) => (
            <option key={k} value={k}>
              {ACCOUNT_LABEL[k]}
            </option>
          ))}
        </Select>
        <span />
        <Button type="submit" size="sm" variant="ink" icon={<Plus />} disabled={busy}>
          أضف
        </Button>
      </form>
    </Card>
  );
}

function Categories({ data, budget }: { data: BudgetView; budget: BudgetHandle }) {
  const [name, setName] = useState("");
  const [monthly, setMonthly] = useState("");
  const [kind, setKind] = useState<CategoryKind>("spend");
  const [editing, setEditing] = useState<(Omit<Category, "monthly"> & { monthly: string }) | null>(null);
  const [busy, setBusy] = useState(false);

  const active = data.categories.filter((c) => !c.archived);
  const total = active.reduce((sum, c) => sum + c.monthly, 0);
  const hasInvest = active.some((c) => c.kind === "invest");
  const hasBuffer = active.some((c) => c.kind === "buffer");

  const add = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    const done = await budget.post({ op: "category_save", name, monthly, kind });
    setBusy(false);
    if (done) {
      setName("");
      setMonthly("");
      setKind("spend");
    }
  };

  return (
    <Card className="span-12">
      <CardHead
        title="الفئات"
        hint="المبلغ هو نصيب الفئة من كل مرتب. سيبه 0 لو الفئة من غير مبلغ ثابت: المصروف بيتجمع عليها وبيتغطى من باقي الفئات في الإقفال. الترتيب هو ترتيب التوزيع لو المرتب ماكفّاش."
        actions={
          <Badge tone="outline">
            مجموع المبالغ <N>{egp(total)}</N>
          </Badge>
        }
      />
      {!hasInvest || !hasBuffer ? (
        <Notice>
          {!hasInvest ? "ناقص فئة من نوع «استثمار»: هي اللي بيروح لها باقي الشهر وبتتحول منها الفلوس للمحفظة. " : ""}
          {!hasBuffer ? "ومفيش فئة «عوارض»: اختيارية، بس هي اللي بتشيل اللي بيطلع من غير حساب." : ""}
        </Notice>
      ) : null}
      <div className="list">
        {data.categories.map((c) => {
          const balance = data.balances.categories[c.id] ?? 0;
          if (editing?.id === c.id) {
            return (
              <form
                key={c.id}
                className="list__row budget-edit"
                onSubmit={async (event) => {
                  event.preventDefault();
                  const done = await budget.post({ op: "category_save", id: c.id, name: editing.name, monthly: editing.monthly, kind: editing.kind, archived: c.archived });
                  if (done) setEditing(null);
                }}
              >
                <Input className="input--sm grow" required maxLength={40} aria-label="اسم الفئة" value={editing.name} onChange={(event) => setEditing({ ...editing, name: event.target.value })} />
                <Input
                  className="input--sm input--mini"
                  type="number"
                  inputMode="decimal"
                  dir="ltr"
                  min="0"
                  step="0.01"
                  aria-label="المبلغ الشهري"
                  value={editing.monthly}
                  onChange={(event) => setEditing({ ...editing, monthly: event.target.value })}
                />
                <Select className="select--sm" aria-label="النوع" value={editing.kind} onChange={(event) => setEditing({ ...editing, kind: event.target.value as CategoryKind })}>
                  {KINDS.map((k) => (
                    <option key={k} value={k}>
                      {KIND_LABEL[k]}
                    </option>
                  ))}
                </Select>
                <IconButton size="sm" variant="ink" label="حفظ" type="submit">
                  <Check />
                </IconButton>
                <IconButton size="sm" variant="soft" label="إلغاء" onClick={() => setEditing(null)}>
                  <X />
                </IconButton>
              </form>
            );
          }
          return (
            <div key={c.id} className="list__row budget-row">
              <div className="list__main">
                <b>
                  {c.name} <Badge tone={KIND_TONE[c.kind]}>{KIND_LABEL[c.kind]}</Badge> {c.archived ? <Badge tone="outline">مؤرشفة</Badge> : null}
                </b>
                {isOpen(c) ? (
                  <span>
                    مفتوحة، من غير مبلغ ثابت · صرفت الشهر ده <N>{egp2(data.report.lines.find((line) => line.category === c.id)?.spent ?? 0)}</N>
                  </span>
                ) : (
                  <span>
                    من كل مرتب <N>{egp(c.monthly)}</N> · فيها دلوقتي <N>{egp2(balance)}</N>
                  </span>
                )}
              </div>
              <RowActions
                archived={c.archived}
                onUp={() => {
                  const ids = reorder(data.categories, c.id, -1);
                  return ids ? budget.post({ op: "order", what: "categories", ids }) : undefined;
                }}
                onDown={() => {
                  const ids = reorder(data.categories, c.id, 1);
                  return ids ? budget.post({ op: "order", what: "categories", ids }) : undefined;
                }}
                onEdit={() => setEditing({ ...c, monthly: String(c.monthly) })}
                onArchive={() => budget.post({ op: "category_save", id: c.id, name: c.name, monthly: c.monthly, kind: c.kind, archived: !c.archived })}
                onDelete={() => budget.post({ op: "category_delete", id: c.id })}
              />
            </div>
          );
        })}
      </div>
      <form className="jline budget-add" onSubmit={add}>
        <Input className="input--sm" required maxLength={40} placeholder="اسم الفئة" aria-label="اسم فئة جديدة" value={name} onChange={(event) => setName(event.target.value)} />
        <Input className="input--sm" type="number" inputMode="decimal" dir="ltr" min="0" step="0.01" placeholder="المبلغ من كل مرتب (0 = مفتوحة)" aria-label="المبلغ من كل مرتب" value={monthly} onChange={(event) => setMonthly(event.target.value)} />
        <Select className="select--sm" aria-label="النوع" value={kind} onChange={(event) => setKind(event.target.value as CategoryKind)}>
          {KINDS.map((k) => (
            <option key={k} value={k} disabled={k === "invest" && hasInvest}>
              {KIND_LABEL[k]}
            </option>
          ))}
        </Select>
        <Button type="submit" size="sm" variant="ink" icon={<Plus />} disabled={busy}>
          أضف
        </Button>
      </form>
      <p className="t-small t-muted">{KIND_HELP[kind]}</p>
    </Card>
  );
}

function RowActions({
  archived,
  onUp,
  onDown,
  onEdit,
  onArchive,
  onDelete,
}: {
  archived: boolean;
  onUp: () => Promise<unknown> | void;
  onDown: () => Promise<unknown> | void;
  onEdit: () => void;
  onArchive: () => Promise<unknown> | void;
  onDelete: () => Promise<unknown> | void;
}) {
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [open, setOpen] = useState(false);
  /** One change at a time: the buttons wait until the server has answered. */
  const run = async (action: () => Promise<unknown> | void) => {
    if (busy) return;
    setBusy(true);
    try {
      await action();
    } finally {
      setBusy(false);
    }
  };
  if (asking) {
    return (
      <span className="row budget-actions">
        <span className="t-small">تتحذف؟</span>
        <IconButton
          size="sm"
          variant="ink"
          label="تأكيد الحذف"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              await onDelete();
              setAsking(false);
            })
          }
        >
          <Check />
        </IconButton>
        <IconButton size="sm" variant="soft" label="إلغاء" disabled={busy} onClick={() => setAsking(false)}>
          <X />
        </IconButton>
      </span>
    );
  }
  const up = () => void run(onUp);
  const down = () => void run(onDown);
  // Moving keeps the menu open, since a row often moves more than one step; archiving is a single act.
  const archive = () => {
    setOpen(false);
    void run(onArchive);
  };
  const archiveLabel = archived ? "تفعيل" : "أرشفة";
  const archiveIcon = archived ? <ArchiveRestore /> : <Archive />;
  return (
    <>
      <span className="row budget-actions budget-actions--wide" aria-busy={busy}>
        <IconButton size="sm" variant="soft" label="لفوق" disabled={busy} onClick={up}>
          <ArrowUp />
        </IconButton>
        <IconButton size="sm" variant="soft" label="لتحت" disabled={busy} onClick={down}>
          <ArrowDown />
        </IconButton>
        <IconButton size="sm" variant="soft" label="تعديل" disabled={busy} onClick={onEdit}>
          <Pencil />
        </IconButton>
        <IconButton size="sm" variant="soft" label={archiveLabel} disabled={busy} onClick={archive}>
          {archiveIcon}
        </IconButton>
        <IconButton size="sm" variant="soft" label="حذف (لو مفيش عليها حركات)" disabled={busy} onClick={() => setAsking(true)}>
          <Trash2 />
        </IconButton>
      </span>
      {/* On a phone the five small buttons become one, opening full-size labelled ones with room between them. */}
      <IconButton className="budget-more" variant="soft" label="خيارات" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <Ellipsis />
      </IconButton>
      {open ? (
        <div className="budget-menu" aria-busy={busy}>
          <Button variant="soft" icon={<Pencil />} disabled={busy} onClick={onEdit}>
            تعديل
          </Button>
          <Button variant="soft" icon={archiveIcon} disabled={busy} onClick={archive}>
            {archiveLabel}
          </Button>
          <Button variant="soft" icon={<ArrowUp />} disabled={busy} onClick={up}>
            لفوق
          </Button>
          <Button variant="soft" icon={<ArrowDown />} disabled={busy} onClick={down}>
            لتحت
          </Button>
          <Button
            variant="danger"
            icon={<Trash2 />}
            disabled={busy}
            onClick={() => {
              setOpen(false);
              setAsking(true);
            }}
          >
            حذف
          </Button>
        </div>
      ) : null}
    </>
  );
}
