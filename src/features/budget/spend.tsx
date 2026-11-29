"use client";

import { useEffect, useState } from "react";
import { Plus, Receipt } from "lucide-react";
import { isOpen, type BudgetView } from "@/lib/budget";
import { egp, egp2 } from "@/lib/format";
import { useBudget, type BudgetHandle } from "@/state/budget";
import { Button, Card, CardHead, Field, Input, Notice, PageHead, Select, Switch, cx } from "@/ui";
import { N } from "@/ui/text";
import { Entries } from "./overview";
import { BudgetGate } from "./shared";

const LAST_ACCOUNT = "quantmind:budget-account";

export function BudgetSpend() {
  const budget = useBudget();
  return (
    <>
      <PageHead
        eyebrow={
          <>
            <Receipt /> الميزانية
          </>
        }
        title="مصروف جديد"
        subtitle="سجّله وقت ما يحصل: المبلغ، الفئة، ومنين اتدفع."
      />
      <BudgetGate budget={budget}>{(data) => <Spend data={data} budget={budget} />}</BudgetGate>
    </>
  );
}

function Spend({ data, budget }: { data: BudgetView; budget: BudgetHandle }) {
  const categories = data.categories.filter((c) => !c.archived && c.kind !== "invest");
  const accounts = data.accounts.filter((a) => !a.archived);
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState<number | null>(null);
  const [account, setAccount] = useState<number | null>(accounts.length === 1 ? accounts[0].id : null);
  const [incidental, setIncidental] = useState(false);
  const [borrow, setBorrow] = useState("");
  const [note, setNote] = useState("");
  const [date, setDate] = useState(data.today);
  const [busy, setBusy] = useState(false);
  // a category made on this screen: its name is waited for in the reloaded list, then it is picked
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [creating, setCreating] = useState(false);
  const [pick, setPick] = useState<string | null>(null);

  // The account used last time is the likeliest one this time.
  useEffect(() => {
    try {
      const saved = Number(window.localStorage.getItem(LAST_ACCOUNT));
      if (saved && accounts.some((a) => a.id === saved)) setAccount(saved);
    } catch {
      // storage unavailable: nothing is preselected
    }
    // once, on arrival
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const held = category === null ? 0 : (data.balances.categories[category] ?? 0);
  const value = Number(amount) || 0;
  const picked = categories.find((c) => c.id === category);
  // A category with no fixed amount just collects what is spent on it: nothing to fall short of.
  const open = picked ? isOpen(picked) : false;
  const short = category === null || open ? 0 : Math.round((value - Math.max(0, held)) * 100) / 100;
  const lenders = categories.filter((c) => c.id !== category && (data.balances.categories[c.id] ?? 0) + 0.005 >= short);
  const spentOf = (id: number) => data.report.lines.find((line) => line.category === id)?.spent ?? 0;

  // A lender chosen for one shortfall may not cover the next one.
  useEffect(() => {
    if (short <= 0 || (borrow && !lenders.some((c) => String(c.id) === borrow))) setBorrow("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [short, category]);

  useEffect(() => {
    if (pick === null) return;
    const made = data.categories.find((c) => !c.archived && c.kind !== "invest" && c.name === pick);
    if (!made) return;
    setCategory(made.id);
    setPick(null);
  }, [pick, data.categories]);

  // Same tidying as the server, so the name that comes back is the one waited for.
  const cleanName = newName.trim().replace(/\s+/g, " ");

  const addCategory = async () => {
    if (creating || !cleanName) return;
    setCreating(true);
    // no monthly amount: spending just adds up on it and is covered from the others at the close
    const done = await budget.post({ op: "category_save", name: cleanName, monthly: 0, kind: "spend" });
    setCreating(false);
    if (done) {
      setPick(cleanName);
      setNewName("");
      setAdding(false);
    }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy || category === null || account === null) return;
    setBusy(true);
    const done = await budget.post({
      op: "expense",
      date,
      amount,
      category,
      account,
      incidental: incidental || picked?.kind === "buffer",
      borrow_from: short > 0 && borrow ? borrow : undefined,
      note,
    });
    setBusy(false);
    if (done) {
      try {
        window.localStorage.setItem(LAST_ACCOUNT, String(account));
      } catch {
        // ignore
      }
      setAmount("");
      setNote("");
      setBorrow("");
      setIncidental(false);
    }
  };

  return (
    <div className="bento">
      <Card className="span-6">
        <form className="stack budget-spend" onSubmit={submit}>
          <Field label="المبلغ بالجنيه">
            <Input
              className="input--hero"
              type="number"
              inputMode="decimal"
              dir="ltr"
              required
              min="0.01"
              step="0.01"
              placeholder="0"
              autoFocus
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
          </Field>

          <div className="stack stack--sm">
            <span className="field__label" id="spend-category">
              الفئة
            </span>
            <div className="choices" role="group" aria-labelledby="spend-category">
              {categories.map((c) => {
                const balance = data.balances.categories[c.id] ?? 0;
                const isOpenCat = isOpen(c);
                return (
                  <button key={c.id} type="button" className={cx("choice", "budget-choice")} aria-pressed={category === c.id} onClick={() => setCategory(c.id)}>
                    {c.name}
                    {isOpenCat ? (
                      <small>
                        صرفت <N>{egp(spentOf(c.id))}</N>
                      </small>
                    ) : (
                      <small className={balance < -0.005 ? "t-bad" : undefined}>
                        <N>{egp(balance)}</N>
                      </small>
                    )}
                  </button>
                );
              })}
              <button type="button" className="choice choice--add" aria-expanded={adding} aria-controls="spend-new-category" onClick={() => setAdding((on) => !on)}>
                <Plus aria-hidden /> فئة جديدة
              </button>
            </div>
            {adding ? (
              <div className="new-category" id="spend-new-category">
                <Field label="اسم الفئة الجديدة">
                  <Input
                    autoFocus
                    maxLength={40}
                    value={newName}
                    onChange={(event) => setNewName(event.target.value)}
                    // Enter here adds the category; it must not send the expense that is half written above
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        void addCategory();
                      }
                    }}
                  />
                </Field>
                <p className="t-small">من غير مبلغ شهري ثابت: المصروف بيتجمع عليها وبيتغطى من باقي الفئات وقت الإقفال. لو عاوز لها مبلغ ثابت ضبطه من الإعداد.</p>
                <div className="row">
                  <Button type="button" size="sm" variant="ink" icon={<Plus />} disabled={creating || !cleanName} onClick={() => void addCategory()}>
                    {creating ? "جاري الإضافة…" : "أضف واختارها"}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      setAdding(false);
                      setNewName("");
                    }}
                  >
                    إلغاء
                  </Button>
                </div>
              </div>
            ) : null}
          </div>

          <div className="stack stack--sm">
            <span className="field__label" id="spend-account">
              اتدفع من
            </span>
            <div className="choices" role="group" aria-labelledby="spend-account">
              {accounts.map((a) => (
                <button key={a.id} type="button" className="choice" aria-pressed={account === a.id} onClick={() => setAccount(a.id)}>
                  {a.name}
                </button>
              ))}
            </div>
          </div>

          {category !== null && value > 0 && short > 0 ? (
            <Notice block>
              «{picked?.name}» فيها <N>{egp2(Math.max(0, held))}</N> والمصروف <N>{egp2(value)}</N>: ناقص <N>{egp2(short)}</N> جنيه.
              <Field label="الناقص يتغطى من">
                <Select value={borrow} onChange={(event) => setBorrow(event.target.value)}>
                  <option value="">من غير سلفة (الفئة تبقى بالسالب)</option>
                  {lenders.map((c) => (
                    <option key={c.id} value={c.id}>
                      سلفة من {c.name} ({egp(data.balances.categories[c.id] ?? 0)})
                    </option>
                  ))}
                </Select>
              </Field>
            </Notice>
          ) : null}

          {open && value > 0 ? (
            <Notice>
              «{picked?.name}» فئة مفتوحة: المصروف بيتجمع عليها (هتبقى <N>{egp2(spentOf(picked!.id) + value)}</N> الشهر ده) وبيتخصم من باقي الفئات وقت الإقفال.
            </Notice>
          ) : null}

          {picked?.kind === "buffer" ? null : (
            <div className="row row--between pill-row">
              <span className="t-small grow">مصروف عارض ماكانش في الحساب</span>
              <Switch checked={incidental} onChange={setIncidental} label="مصروف عارض" />
            </div>
          )}

          <div className="form-grid">
            <Field label="ملاحظة" optional="اختياري">
              <Input maxLength={200} value={note} onChange={(event) => setNote(event.target.value)} />
            </Field>
            <Field label="التاريخ">
              <Input type="date" dir="ltr" required max={data.today} value={date} onChange={(event) => setDate(event.target.value)} />
            </Field>
          </div>

          <Button type="submit" variant="ink" className="budget-submit" disabled={busy || category === null || account === null || !(value > 0)}>
            {busy ? "جاري الحفظ…" : category === null ? "اختار الفئة" : account === null ? "اختار منين اتدفع" : "سجّل المصروف"}
          </Button>
        </form>
      </Card>

      <div className="span-6 stack">
        <Card tone="soft">
          <CardHead title="الباقي في الفئات" hint="بيتحدّث بعد كل مصروف." />
          <div className="kv">
            {categories.map((c) => {
              const balance = data.balances.categories[c.id] ?? 0;
              if (isOpen(c)) {
                return (
                  <div key={c.id}>
                    <b>
                      <N>{egp(spentOf(c.id))}</N>
                    </b>
                    <span>{c.name} · صرفت الشهر ده</span>
                  </div>
                );
              }
              return (
                <div key={c.id}>
                  <b className={balance < -0.005 ? "t-bad" : undefined}>
                    <N>{egp(balance)}</N>
                  </b>
                  <span>{c.name}</span>
                </div>
              );
            })}
          </div>
        </Card>
      </div>

      <Entries data={data} budget={budget} limit={8} />
    </div>
  );
}
