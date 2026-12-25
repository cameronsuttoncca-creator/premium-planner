// Telling from its name whether an event or a calendar is about money (Steps 223, 224).

/**
 * True for a Google event that's about money by its name, like "Test Card Statement Posts" (Step 223).
 * Google has no kinds, so this and the calendar's name (isMoneyCalendar) are all there is to go by.
 */
export const isMoneyEvent = (title) =>
  /\b(statements?|autopay|auto-pay|pay ?days?|paychecks?|payments?|(bill|rent|mortgage|loan|card|balance) (is )?due)\b/i.test(title ?? '') && !/\b(personal|mission|purpose|opening|closing|witness|artist'?s?) statement/i.test(title)

/** True for a Google calendar that only holds money, by its name: "Credit Card Due Dates", "Bills", "Paychecks" (Step 224). */
export const isMoneyCalendar = (name) => /\b(statements?|credit cards?|bills|bill (due|pay|payments?)|subscriptions?|paychecks?|pay ?days?|payments?|loans?|mortgage|budget|money|financ(e|es|ial))\b(?!['’])/i.test(name ?? '')
