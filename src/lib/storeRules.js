// Store rules (Step 127, audit B2).
//
// When you give a place a category, the app remembers it as a rule ("Kroger → Groceries, Card A").
// Rules come first when you add a transaction or import a bank file, and can also tidy a messy bank
// name ("KROGER #123 CINCI OH" shows as "Kroger"). You can see, change and delete them on the
// Transactions page, and apply one to past transactions.
//
// Saved as budget.storeRules = [{ id, match, name, category, account }]:
//   match     the start of the place, simplified (lower case, no numbers or #), e.g. "kroger"
//   name      what to show instead of the bank's text ('' keeps the text as it is)

import { placeKey } from "./transactions";
import { makeId } from "./tasks";

export const MAX_RULES = 500;
const text = (v, max = 80) =>
  typeof v === "string" ? v.trim().slice(0, max) : "";

export function normalizeStoreRules(raw) {
  const out = [];
  const seen = new Set();
  for (const r of Array.isArray(raw) ? raw : []) {
    if (!r || typeof r !== "object") continue;
    const match = placeKey(r.match);
    if (!match || seen.has(match)) continue;
    seen.add(match);
    out.push({
      id: typeof r.id === "string" && r.id ? r.id : makeId(),
      match,
      name: text(r.name),
      category: text(r.category),
      account: text(r.account),
    });
  }
  return out.slice(-MAX_RULES);
}

/** The part of a place a rule matches on: its first word, or first two when the first is short. */
export function ruleMatchFor(description) {
  const words = placeKey(description).split(" ").filter(Boolean);
  if (!words.length) return "";
  return words[0].length >= 4 || words.length === 1
    ? words[0]
    : words.slice(0, 2).join(" ");
}

/** The rule for a place (the longest match wins), or null. */
export function findRule(rules, description) {
  const key = placeKey(description);
  if (!key) return null;
  let best = null;
  for (const r of rules ?? []) {
    if (
      (key === r.match || key.startsWith(`${r.match} `)) &&
      (!best || r.match.length > best.match.length)
    )
      best = r;
  }
  return best;
}

const looksMessy = (s) =>
  /[0-9#*]/.test(s) || (s === s.toUpperCase() && /[A-Z]{3}/.test(s));
const titleCase = (s) => s.replace(/\b[a-z]/g, (c) => c.toUpperCase());

/**
 * Remember (or update) the rule for a transaction you just saved. Only spending with a place and a
 * category teaches a rule; moves and money coming in don't.
 */
export function learnRule(rules, t) {
  if (!t || !t.category || t.amount >= 0 || t.type === "transfer" || t.back)
    return rules;
  const match = ruleMatchFor(t.description);
  if (!match) return rules;
  const old = findRule(rules, t.description);
  if (old) {
    if (
      old.category === t.category &&
      (!t.account || old.account === t.account)
    )
      return rules;
    return rules.map((r) =>
      r.id === old.id
        ? { ...r, category: t.category, account: t.account || r.account }
        : r,
    );
  }
  const name = looksMessy(t.description) ? titleCase(match) : "";
  return [
    ...rules,
    {
      id: makeId(),
      match,
      name,
      category: t.category,
      account: t.account ?? "",
    },
  ].slice(-MAX_RULES);
}

/** Fill a new transaction from its rule: category and account if empty, and the tidy name. */
export function applyRule(t, rule) {
  if (!rule) return t;
  return {
    ...t,
    description: rule.name || t.description,
    category: t.category || rule.category,
    account: t.account || rule.account,
  };
}

/** Past transactions a rule would change (spending at that place whose category, account or name differ). */
export function pastMatches(transactions, rule) {
  return transactions.filter((t) => {
    if (t.amount >= 0 || t.type === "transfer") return false;
    if (
      findRule([rule], t.description) !== rule &&
      placeKey(t.description) !== placeKey(rule.name)
    )
      return false;
    return (
      (rule.category && t.category !== rule.category) ||
      (rule.account && t.account !== rule.account) ||
      (rule.name && t.description !== rule.name)
    );
  });
}

/** Apply a rule to past transactions. Returns the new list of transactions. */
export function applyToPast(transactions, rule) {
  const ids = new Set(pastMatches(transactions, rule).map((t) => t.id));
  return transactions.map((t) =>
    ids.has(t.id)
      ? {
          ...t,
          category: rule.category || t.category,
          account: rule.account || t.account,
          description: rule.name || t.description,
        }
      : t,
  );
}
