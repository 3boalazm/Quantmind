/**
 * The crypto slice as the rest of the app sees it: its own monthly share, outside the core portfolio, and
 * what the paper books say so far. No real money is in it, so none of it is ever added to a total.
 */
import type { LabConfig, LabResult } from "./lab";

export interface CryptoSlice {
  /** The monthly share set aside for crypto, on top of the core portfolio's own amount. */
  monthly: number;
  /** Real purchases stay closed until the entry condition holds; the books are paper only. */
  locked: boolean;
  /** What the paper books hold: money "paid in" on paper and the lowest and highest book value. Null until a deposit day has closed. */
  paper: { asof: string; deposits: number; paid: number; low: number; high: number } | null;
}

export function cryptoSlice(cfg: Pick<LabConfig, "deposit">, locked: boolean, lab: Pick<LabResult, "asof" | "paid" | "books"> | null): CryptoSlice {
  const books = lab?.books ?? [];
  const paper =
    lab && lab.asof && books.length > 0
      ? {
          asof: lab.asof,
          deposits: Math.max(...books.map((b) => b.deposits)),
          paid: lab.paid,
          low: Math.min(...books.map((b) => b.value)),
          high: Math.max(...books.map((b) => b.value)),
        }
      : null;
  return { monthly: cfg.deposit, locked, paper };
}
