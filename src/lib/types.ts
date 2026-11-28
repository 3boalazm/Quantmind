import type { Config, ISODate, LedgerRow, Summary } from "./engine";

export type Book = "paper" | "real";

export interface LatestPrice {
  instrument: string;
  date: ISODate;
  price: number;
  previous: number | null;
  points: number;
  source: string;
}

export interface StateResponse {
  book: Book;
  today: ISODate;
  asof: ISODate;
  add: number;
  /** Where `add` came from: asked for, cash already waiting, money the budget has ready, or the monthly amount. */
  add_source: "asked" | "wallet" | "budget" | "monthly";
  /** Real book only: deposits that came from the budget, by ledger row id. */
  budget_links: Record<number, { date: ISODate; cycle: { start: ISODate; end: ISODate }; kind: "to_portfolio" | "from_portfolio" }>;
  summary: Summary;
  ledger: LedgerRow[];
  prices: LatestPrice[];
  config: Pick<Config, "name" | "monthly_contribution" | "instruments" | "buckets" | "stages" | "crypto" | "rules"> & {
    macro: NonNullable<Config["macro"]>;
  };
}

export const BOOK_LABEL: Record<Book, string> = { paper: "دفتر تجريبي", real: "دفتر حقيقي" };
