import type { Category, Entry, EntryType } from "../src/lib/budget";

export const cat = (id: number, name: string, monthly: number, kind: Category["kind"], archived = false): Category => ({ id, name, monthly, kind, position: id, archived });

export const CATEGORIES: Category[] = [cat(1, "أكل", 3000, "spend"), cat(2, "مواصلات", 1000, "spend"), cat(3, "طوارئ", 500, "buffer"), cat(4, "استثمار", 2000, "invest")];

let next = 1;
export function line(type: EntryType, date: string, amount: number, rest: Partial<Entry> = {}): Entry {
  return { id: next++, date, type, amount, category: null, to_category: null, account: null, to_account: null, source: "", incidental: false, reconcile: false, batch: "", note: "", op: null, ...rest };
}

/** One salary month: the pay, the split into the four categories, and some spending. */
export function month(start: string, opts: { salary?: number; invest?: number; food?: number; transport?: number } = {}): Entry[] {
  const { salary = 10000, invest = 2000, food = 2500, transport = 800 } = opts;
  const out: Entry[] = [line("income", start, salary, { account: 1, source: "salary" })];
  out.push(line("allocate", start, 3000, { to_category: 1 }), line("allocate", start, 1000, { to_category: 2 }), line("allocate", start, 500, { to_category: 3 }));
  if (invest > 0) out.push(line("allocate", start, invest, { to_category: 4 }));
  const day = (n: number) => `${start.slice(0, 8)}${String(Math.min(28, Number(start.slice(8)) + n)).padStart(2, "0")}`;
  if (food > 0) out.push(line("expense", day(2), food, { category: 1, account: 1 }));
  if (transport > 0) out.push(line("expense", day(3), transport, { category: 2, account: 1 }));
  return out;
}
