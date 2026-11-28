"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { LinkView } from "@/lib/link";

export interface LinkHandle {
  data: LinkView | null;
  error: string | null;
  reload: () => Promise<void>;
}

/** What the budget and the portfolio know about each other; loads once and again on `reload`. */
export function useLink(): LinkHandle {
  const [data, setData] = useState<LinkView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const request = useRef(0);

  const reload = useCallback(async () => {
    const id = ++request.current;
    try {
      const response = await fetch("/api/link", { cache: "no-store", credentials: "same-origin" });
      if (response.status === 401) {
        window.location.assign("/login");
        return;
      }
      const payload = await response.json().catch(() => null);
      if (id !== request.current) return;
      if (!response.ok) {
        setError(payload?.error ?? "تعذر تحميل ملخص الميزانية.");
        return;
      }
      setData(payload as LinkView);
      setError(null);
    } catch {
      if (id === request.current) setError("مفيش اتصال بالخادم. اتأكد من الإنترنت وجرّب تاني.");
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { data, error, reload };
}
