import { describe, expect, it } from "vitest";
import { activeNavHref, MODE_ORDER, MODES, modeOf } from "../src/lib/navigation";

const items = (mode: keyof typeof MODES) => MODES[mode].sections.flatMap((section) => section.items);

describe("navigation", () => {
  it("keeps four entries on the bottom bar of each interface, each with a short name", () => {
    for (const mode of MODE_ORDER) {
      const primary = items(mode).filter((item) => item.primary);
      expect(primary).toHaveLength(4);
      for (const item of primary) expect(item.short, item.id).toBeTruthy();
    }
  });

  it("loses no screen: every route is still in the menu, on the bar or behind «المزيد»", () => {
    const routes = MODE_ORDER.flatMap((mode) => items(mode).map((item) => item.href)).sort();
    expect(routes).toEqual(["/", "/budget", "/budget/close", "/budget/income", "/budget/setup", "/budget/spend", "/follow-up", "/lab", "/ledger", "/plan", "/prices", "/settings"].sort());
  });

  it("lights up the most specific entry, so a sub-page does not also light up its parent", () => {
    const budget = items("budget");
    expect(activeNavHref("/budget", budget)).toBe("/budget");
    expect(activeNavHref("/budget/spend", budget)).toBe("/budget/spend");
    expect(activeNavHref("/budget/close", budget)).toBe("/budget/close");
    expect(activeNavHref("/", items("invest"))).toBe("/");
    expect(activeNavHref("/plan", items("invest"))).toBe("/plan");
    expect(activeNavHref("/nowhere", items("invest"))).toBeUndefined();
  });

  it("tells which interface a path belongs to", () => {
    expect(modeOf("/budget/spend")).toBe("budget");
    expect(modeOf("/plan")).toBe("invest");
  });
});
