import "server-only";
import * as budget from "@/lib/budget";
import { valuation } from "@/lib/engine";
import { commitments } from "@/lib/commitments";
import { emergencyStatus } from "@/lib/emergency";
import { checkLink, placeOf, transferred, withdrawn, type LinkView } from "@/lib/link";
import { netWorth } from "@/lib/networth";
import { readCryptoSlice } from "./crypto-slice";
import { loadBudget, readBudgetSettings, readCloses, readLinkedRows } from "./budget";
import { LINKED_BOOK, today } from "./config";
import type { Queryable } from "./db";
import { loadState } from "./state";

export { LINKED_BOOK };

/** The budget's own view, as the budget screens see it. */
async function budgetView(q: Queryable) {
  const state = await loadBudget(q);
  const settings = await readBudgetSettings(q);
  const closes = await readCloses(q);
  const payday = settings.payday ?? null;
  return { state, payday, view: budget.view(state, payday, today(), closes.map((c) => c.start)) };
}

/** What is waiting in the investment category, for the plan's preview of the next deposit. */
export async function investReady(q: Queryable): Promise<number> {
  return (await budgetView(q)).view.invest.ready;
}

export async function readLink(q: Queryable): Promise<LinkView> {
  const { state, payday, view } = await budgetView(q);
  const now = today();
  const portfolio = await loadState(q, LINKED_BOOK);
  const val = valuation(portfolio.config, portfolio.ledger, portfolio.prices, now);
  const settings = await readBudgetSettings(q);
  const target = settings.invest_target && settings.invest_target > 0 ? settings.invest_target : null;
  // The first day either side has anything: the monthly line starts there.
  const days = [...state.entries.map((e) => e.date), ...portfolio.ledger.map((r) => r.date)].sort();
  return {
    budget: {
      ready: view.ready,
      invest_ready: view.invest.ready,
      pending: view.pending_close ? { cycle: view.pending_close.cycle, to_invest: view.pending_close.to_invest } : null,
      cycle: view.cycle,
    },
    portfolio: {
      value: val.total,
      wallet: val.wallet,
      contributions: val.contributions,
      planned: portfolio.config.monthly_contribution,
      place: placeOf(val.total, val.wallet),
      transferred: transferred(state.entries, payday, now),
      withdrawn: withdrawn(state.entries, payday, now),
    },
    check: checkLink(state.entries, await readLinkedRows(q, LINKED_BOOK)),
    networth: netWorth(state.entries, (asof) => valuation(portfolio.config, portfolio.ledger, portfolio.prices, asof).total, days[0] ?? null, now),
    emergency:
      portfolio.emergency ?? emergencyStatus(state.categories, state.entries, payday, now, settings.emergency_months ?? null),
    commitments: { ...commitments(state.categories, state.entries, payday, now, target), target },
    crypto: await readCryptoSlice(q, portfolio.config),
  };
}
