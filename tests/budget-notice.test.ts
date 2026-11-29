import { describe, expect, it } from "vitest";
import type { Account, BudgetState } from "../src/lib/budget";
import { budgetNotice, SALARY_WINDOW_DAYS } from "../src/lib/budget-notice";
import { REMIND_AFTER_DAYS } from "../src/lib/review-notice";
import { CATEGORIES, month } from "./_budget-fixture";

const ACCOUNTS: Account[] = [{ id: 1, name: "بنك", kind: "bank", position: 1, archived: false }];
const PAYDAY = 25;

/** Three finished months (Aug, Sep, Oct cycles) and, when asked, the current November one. */
const state = (november = false): BudgetState => ({
  categories: CATEGORIES,
  accounts: ACCOUNTS,
  entries: [...month("2026-08-25"), ...month("2026-09-25"), ...month("2026-10-25"), ...(november ? month("2026-11-25") : [])],
});

const ALL_CLOSED = ["2026-08-25", "2026-09-25", "2026-10-25"];
const OCT_OPEN = ["2026-08-25", "2026-09-25"];

describe("budgetNotice", () => {
  it("on the salary day with last month still open, sends one message with both", () => {
    const n = budgetNotice(state(), PAYDAY, OCT_OPEN, null, "2026-11-25")!;
    expect(n.keys).toEqual(["close:2026-10-25", "payday:2026-11-25"]);
    expect(n.title).toBe("QuantMind · الميزانية");
    expect(n.body).toContain("ولسه مقفولش");
    expect(n.body).toContain("النهارده يوم المرتب");
    expect(n.url).toBe("/budget/close");
  });

  it("names what the close would hand to investing", () => {
    // one month on its own: 500 left of food and 200 of transport, so 700 goes to the investment category
    const october: BudgetState = { categories: CATEGORIES, accounts: ACCOUNTS, entries: month("2026-10-25") };
    const n = budgetNotice(october, PAYDAY, [], null, "2026-11-25")!;
    expect(n.body).toContain("للاستثمار 700 جنيه");
  });

  it("on the salary day with everything closed, only reminds about the salary", () => {
    const n = budgetNotice(state(), PAYDAY, ALL_CLOSED, null, "2026-11-25")!;
    expect(n.keys).toEqual(["payday:2026-11-25"]);
    expect(n.title).toBe("QuantMind · يوم المرتب");
    expect(n.body).not.toContain("مقفولش");
    expect(n.url).toBe("/budget/income");
  });

  it("only mentions the open month once the salary is in", () => {
    const n = budgetNotice(state(true), PAYDAY, OCT_OPEN, null, "2026-11-29")!;
    expect(n.keys).toEqual(["close:2026-10-25"]);
    expect(n.title).toBe("QuantMind · إقفال الشهر");
    expect(n.body).not.toContain("المرتب");
    expect(n.url).toBe("/budget/close");
  });

  it("says nothing when the salary is in and every finished month is closed", () => {
    expect(budgetNotice(state(true), PAYDAY, ALL_CLOSED, null, "2026-11-29")).toBeNull();
  });

  it("counts the days a missing salary has waited", () => {
    const body = (day: string) => budgetNotice(state(), PAYDAY, ALL_CLOSED, null, day)!.body;
    expect(body("2026-11-26")).toContain("عدّى يوم ");
    expect(body("2026-11-27")).toContain("عدّى يومين ");
    expect(body("2026-11-28")).toContain("عدّى 3 أيام ");
  });

  it("stops nudging about the salary after a week", () => {
    const last = `2026-12-0${SALARY_WINDOW_DAYS - 6}`; // six days after the 25th
    expect(budgetNotice(state(), PAYDAY, ALL_CLOSED, null, last)?.keys).toEqual(["payday:2026-11-25"]);
    expect(budgetNotice(state(), PAYDAY, ALL_CLOSED, null, "2026-12-02")).toBeNull();
  });

  describe("not repeating itself", () => {
    const sent = (n: ReturnType<typeof budgetNotice>, at: string) => ({ at, keys: n!.keys });

    it("keeps quiet the next days for the same wait, and reminds after a few", () => {
      const first = budgetNotice(state(true), PAYDAY, OCT_OPEN, null, "2026-11-25")!;
      const memory = sent(first, "2026-11-25");
      for (let i = 1; i < REMIND_AFTER_DAYS; i++) {
        expect(budgetNotice(state(true), PAYDAY, OCT_OPEN, memory, `2026-11-${25 + i}`)).toBeNull();
      }
      expect(budgetNotice(state(true), PAYDAY, OCT_OPEN, memory, `2026-11-${25 + REMIND_AFTER_DAYS}`)?.keys).toEqual(first.keys);
    });

    it("speaks again at once when something new waits", () => {
      const closeOnly = budgetNotice(state(true), PAYDAY, OCT_OPEN, null, "2026-11-25")!;
      // next month: its salary day arrives while the cycle that began on the 25th of November is open
      const december: BudgetState = { ...state(true), entries: [...state(true).entries] };
      const next = budgetNotice(december, PAYDAY, [...OCT_OPEN, "2026-10-25"], sent(closeOnly, "2026-11-26"), "2026-12-25")!;
      expect(next.keys).toEqual(["close:2026-11-25", "payday:2026-12-25"]);
    });
  });

  describe("a budget that is not in use", () => {
    it("is not nagged without a payday", () => {
      expect(budgetNotice(state(), null, [], null, "2026-11-25")).toBeNull();
    });

    it("is not nagged before any salary was ever recorded", () => {
      expect(budgetNotice({ categories: CATEGORIES, accounts: ACCOUNTS, entries: [] }, PAYDAY, [], null, "2026-11-25")).toBeNull();
    });

    it("is not nagged without an account or a category to work with", () => {
      expect(budgetNotice({ ...state(), accounts: [] }, PAYDAY, ALL_CLOSED, null, "2026-11-25")).toBeNull();
      expect(budgetNotice({ ...state(), categories: [] }, PAYDAY, ALL_CLOSED, null, "2026-11-25")).toBeNull();
    });
  });
});
