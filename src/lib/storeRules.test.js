// Automatic checks for store rules (Step 127). Run with: npm test

import { describe, expect, it } from "vitest";
import {
  applyRule,
  applyToPast,
  findRule,
  learnRule,
  normalizeStoreRules,
  pastMatches,
  ruleMatchFor,
} from "./storeRules";
import { planBankImport } from "./transactions";
import { emptyBudget, normalizeBudget } from "./budget";

const spend = (description, category, extra = {}) => ({
  id: description + category,
  date: "2026-12-01",
  amount: -20,
  description,
  category,
  account: "",
  type: "expense",
  ...extra,
});

describe("store rules", () => {
  it("match on the start of the place", () => {
    expect(ruleMatchFor("KROGER #123 CINCI OH")).toBe("kroger");
    expect(ruleMatchFor("The Pizza Place")).toBe("the pizza");
    const rules = normalizeStoreRules([
      { match: "Kroger" },
      { match: "kroger fuel", category: "Gas" },
      { match: "" },
    ]);
    expect(rules.map((r) => r.match)).toEqual(["kroger", "kroger fuel"]);
    expect(findRule(rules, "KROGER FUEL #9").match).toBe("kroger fuel");
    expect(findRule(rules, "Kroger 44").match).toBe("kroger");
    expect(findRule(rules, "Krogers")).toBe(null);
  });

  it("learn from spending with a category, update when it changes, tidy messy names", () => {
    let rules = learnRule(
      [],
      spend("KROGER #123 CINCI", "Groceries", { account: "Card A" }),
    );
    expect(rules).toMatchObject([
      {
        match: "kroger",
        name: "Kroger",
        category: "Groceries",
        account: "Card A",
      },
    ]);
    const same = learnRule(rules, spend("Kroger", "Groceries"));
    expect(same).toBe(rules);
    rules = learnRule(rules, spend("Kroger", "Household"));
    expect(rules).toHaveLength(1);
    expect(rules[0]).toMatchObject({
      category: "Household",
      account: "Card A",
      name: "Kroger",
    });
    expect(learnRule([], spend("Target", "Shopping"))[0].name).toBe("");
    expect(
      learnRule([], { ...spend("Paycheck", "Income"), amount: 500 }),
    ).toEqual([]);
    expect(
      learnRule([], spend("Savings", "Moves", { type: "transfer" })),
    ).toEqual([]);
  });

  it("fill a new transaction, and apply to past ones", () => {
    const rule = {
      id: "r",
      match: "kroger",
      name: "Kroger",
      category: "Groceries",
      account: "Card A",
    };
    expect(
      applyRule({ description: "KROGER #1", category: "", account: "" }, rule),
    ).toEqual({
      description: "Kroger",
      category: "Groceries",
      account: "Card A",
    });
    expect(
      applyRule(
        { description: "KROGER #1", category: "Gifts", account: "Cash" },
        rule,
      ),
    ).toMatchObject({ category: "Gifts", account: "Cash" });
    const txs = [
      spend("KROGER #1", ""),
      spend("Kroger", "Groceries", { account: "Card A" }),
      spend("Target", "Shopping"),
    ];
    expect(pastMatches(txs, rule).map((t) => t.description)).toEqual([
      "KROGER #1",
    ]);
    expect(applyToPast(txs, rule)[0]).toMatchObject({
      description: "Kroger",
      category: "Groceries",
      account: "Card A",
    });
  });

  it("bank imports use rules first, and rules are saved with the budget", () => {
    const budget = {
      ...emptyBudget(),
      storeRules: [
        {
          id: "r",
          match: "kroger",
          name: "Kroger",
          category: "Groceries",
          account: "Card A",
        },
      ],
    };
    const plan = planBankImport(budget, [
      {
        date: "2026-12-02",
        amount: -45.1,
        description: "KROGER #77 DAYTON",
        account: "",
      },
    ]);
    expect(plan.fresh[0]).toMatchObject({
      description: "Kroger",
      category: "Groceries",
      account: "Card A",
    });
    expect(plan.guessed).toBe(1);
    expect(normalizeBudget(budget).storeRules).toHaveLength(1);
    expect(normalizeBudget({}).storeRules).toEqual([]);
  });
});
