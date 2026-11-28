import "server-only";
import { PriceStore, type Config, type LedgerRow } from "@/lib/engine";
import type { OpState } from "@/lib/ops";
import { emergencyStatus, withEmergencyGate, type EmergencyStatus } from "@/lib/emergency";
import { loadBudget, readBudgetSettings } from "./budget";
import { buildConfig, LINKED_BOOK, OVERRIDES_KEY, today, type Overrides } from "./config";
import { readLedger, readPrices, readSetting, type StoredPrice } from "./db";

type Queryable = Parameters<typeof readLedger>[0];

export interface Loaded extends OpState {
  config: Config;
  ledger: LedgerRow[];
  priceRows: StoredPrice[];
  /** Where the emergency fund stands: set only for the real book and only once a number of months is chosen. */
  emergency: EmergencyStatus | null;
}

export async function loadState(q: Queryable, book: string): Promise<Loaded> {
  // One after another: inside a transaction all three run on the same connection, which takes one query at a time.
  const overrides = await readSetting<Overrides>(q, OVERRIDES_KEY);
  const ledger = await readLedger(q, book);
  const priceRows = await readPrices(q, book);
  let config = buildConfig(overrides);
  let emergency: EmergencyStatus | null = null;
  if (book === LINKED_BOOK) {
    // Until the emergency fund is full the stock buckets wait in cash; the engine just sees a closed gate.
    const settings = await readBudgetSettings(q);
    if (settings.emergency_months && settings.emergency_months > 0) {
      const budget = await loadBudget(q);
      emergency = emergencyStatus(budget.categories, budget.entries, settings.payday ?? null, today(), settings.emergency_months);
      config = withEmergencyGate(config, emergency);
    }
  }
  return { config, ledger, priceRows, prices: new PriceStore(priceRows), book, emergency };
}
