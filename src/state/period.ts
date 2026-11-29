"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { PeriodView, Projection } from "@/lib/period-plan";
import { usePortfolio } from "./portfolio-provider";

export interface PeriodHandle {
  data: PeriodView | null;
  error: string | null;
  reload: () => Promise<void>;
  /** Picks the length of the next period; resolves to true when it was stored. */
  setMonths: (months: number) => Promise<boolean>;
  /** Fixes the proposal the person is looking at as the period; the server refuses it if the figures moved since. */
  confirm: (proposal: Projection) => Promise<boolean>;
}

/** The fixed period and the proposal for the next one, for the book on screen; reloads when the book or its numbers change. */
export function usePeriod(): PeriodHandle {
  const { book, data: app, send } = usePortfolio();
  const [data, setData] = useState<PeriodView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const request = useRef(0);
  const total = app?.summary.total;
  const rows = app?.ledger.length;

  const reload = useCallback(async () => {
    const id = ++request.current;
    try {
      const response = await fetch(`/api/period?book=${book}`, { cache: "no-store", credentials: "same-origin" });
      if (response.status === 401) {
        window.location.assign("/login");
        return;
      }
      const payload = await response.json().catch(() => null);
      if (id !== request.current) return;
      if (!response.ok) {
        setError(payload?.error ?? "تعذر تحميل خطة الفترة.");
        return;
      }
      setData(payload as PeriodView);
      setError(null);
    } catch {
      if (id === request.current) setError("مفيش اتصال بالخادم. اتأكد من الإنترنت وجرّب تاني.");
    }
  }, [book]);

  useEffect(() => {
    void reload();
  }, [reload, total, rows]);

  const setMonths = useCallback((months: number) => send("POST", "/api/period", { op: "months", book, months }, reload), [book, reload, send]);
  const confirm = useCallback(
    (proposal: Projection) => send("POST", "/api/period", { op: "confirm", book, months: proposal.months, total_after: proposal.total_after }, reload),
    [book, reload, send],
  );

  return { data: data && data.book === book ? data : null, error, reload, setMonths, confirm };
}
