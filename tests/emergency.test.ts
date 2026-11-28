import { describe, expect, it } from "vitest";
import type { Config } from "../src/lib/engine";
import { emergencyStatus, monthlySpend, withEmergencyGate } from "../src/lib/emergency";
import { CATEGORIES, cat, month } from "./_budget-fixture";

// payday 25; three finished months (25 Aug – 24 Nov) and today inside the fourth
const ENTRIES = [...month("2026-08-25"), ...month("2026-09-25", { food: 2700 }), ...month("2026-10-25", { food: 2900 })];
const TODAY = "2026-11-29";

describe("what a month of living costs", () => {
  it("is the average of the finished months, not of the one still running", () => {
    const spend = monthlySpend(CATEGORIES, [...ENTRIES, ...month("2026-11-25", { food: 9000 })], 25, TODAY);
    // 2500+800, 2700+800, 2900+800 -> 3300, 3500, 3700
    expect(spend).toEqual({ amount: 3500, basis: "actual", months: 3 });
  });

  it("uses at most the last three finished months", () => {
    const spend = monthlySpend(CATEGORIES, [...month("2026-07-25", { food: 9000 }), ...ENTRIES], 25, TODAY);
    expect(spend.months).toBe(3);
    expect(spend.amount).toBe(3500);
  });

  it("falls back to the plan until a month has finished", () => {
    const spend = monthlySpend(CATEGORIES, month("2026-11-25"), 25, TODAY);
    expect(spend).toEqual({ amount: 4000, basis: "planned", months: 0 });
  });

  it("is none when there is neither spending nor a plan", () => {
    expect(monthlySpend([cat(1, "أكل", 0, "spend")], [], 25, TODAY)).toEqual({ amount: 0, basis: "none", months: 0 });
  });
});

describe("the emergency fund", () => {
  it("holds what the buffer categories hold and is measured in months of spending", () => {
    const status = emergencyStatus(CATEGORIES, ENTRIES, 25, TODAY, 3);
    expect(status).toMatchObject({ enabled: true, months: 3, target: 10500, held: 1500, pct: 14, met: false, missing: 9000 });
  });

  it("is met once the buffer reaches the target", () => {
    const rich = [cat(1, "أكل", 3000, "spend"), cat(3, "طوارئ", 500, "buffer")];
    const status = emergencyStatus(rich, [...ENTRIES, { ...ENTRIES[0], id: 99, type: "allocate", date: "2026-11-01", amount: 20000, to_category: 3, account: null, source: "" }], 25, TODAY, 3);
    expect(status).toMatchObject({ met: true, pct: 100, missing: 0 });
  });

  it("is off without a number of months: nothing to hold back", () => {
    for (const months of [null, 0]) {
      const status = emergencyStatus(CATEGORIES, ENTRIES, 25, TODAY, months);
      expect(status).toMatchObject({ enabled: false, months: 0, target: 0, met: true });
    }
  });

  it("cannot hold anything back when there is no spending to measure against", () => {
    const status = emergencyStatus([cat(3, "طوارئ", 500, "buffer")], [], 25, TODAY, 6);
    expect(status).toMatchObject({ enabled: true, target: 0, met: true, pct: 100 });
  });

  it("ignores archived buffers and a buffer that went negative", () => {
    const cats = [...CATEGORIES.slice(0, 2), cat(3, "طوارئ", 500, "buffer", true), cat(5, "احتياطي ٢", 0, "buffer")];
    expect(emergencyStatus(cats, ENTRIES, 25, TODAY, 3).held).toBe(0);
  });
});

const config = {
  buckets: {
    index: { label: "المؤشر", gate: { closed: true, reason: "في انتظار قرار" } },
    active: { label: "النشط" },
    gold: { label: "الذهب" },
  },
  rules: { review_buckets: ["index", "active"] },
} as unknown as Config;

describe("the emergency gate", () => {
  const open = emergencyStatus(CATEGORIES, ENTRIES, 25, TODAY, 3);

  it("closes the stock buckets only and leaves the config it was given alone", () => {
    const gated = withEmergencyGate(config, open);
    expect(gated.buckets.index.gate?.closed).toBe(true);
    expect(gated.buckets.active.gate?.closed).toBe(true);
    expect(gated.buckets.gold.gate).toBeUndefined();
    expect(config.buckets.active.gate).toBeUndefined();
  });

  it("keeps a bucket's own reason and adds the fund's", () => {
    const reason = withEmergencyGate(config, open).buckets.index.gate?.reason ?? "";
    expect(reason).toContain("في انتظار قرار");
    expect(reason).toContain("صندوق الطوارئ");
    expect(withEmergencyGate(config, open).buckets.active.gate?.reason).toMatch(/^صندوق الطوارئ/);
  });

  it("changes nothing when the fund is complete or the gate is off", () => {
    expect(withEmergencyGate(config, { ...open, met: true })).toBe(config);
    expect(withEmergencyGate(config, { ...open, enabled: false })).toBe(config);
  });
});
