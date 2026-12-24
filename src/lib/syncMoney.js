// After merging two devices' changes (Step 187): put right what no single field can show, so money
// and habits aren't counted twice or lost when each device recorded its own half.

import { liveNetWorth } from "./accountsApp";
import { followTransactions } from "./accountBalances";
import { addBillPayment, planBankImport } from "./bankImport";
import { billTxId } from "./transactions";

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const byId = (list) => new Map((list ?? []).map((x) => [x.id, x]));

/** Glasses of water add up; "went to the gym today", ticked on both devices, is still once. */
const adds = (h) => Boolean(h.unit) || (h.period === "day" && h.target > 1);

function habitCounts(base, local, remote, habits) {
  const [B, L, R] = [base, local, remote].map((d) => byId(d?.habits));
  return habits.map((h) => {
    const [l, r] = [L.get(h.id), R.get(h.id)];
    if (!l?.log || !r?.log || same(l.log, r.log)) return h;
    const was = B.get(h.id)?.log ?? {};
    const log = { ...h.log };
    for (const day of new Set([...Object.keys(l.log), ...Object.keys(r.log)])) {
      const [b, x, y] = [was[day] ?? 0, l.log[day] ?? 0, r.log[day] ?? 0];
      if (x === y || x === b || y === b) continue; // the merge already has it right
      const n = adds(h)
        ? Math.max(0, Math.round((x + y - b) * 100) / 100)
        : Math.max(x, y);
      if (n) log[day] = n;
      else delete log[day];
    }
    return { ...h, log };
  });
}

/** Paid ahead on one device: the bill is next due after the last payment either of them made. */
function billDates(base, local, remote, bills) {
  const [B, L, R] = [base, local, remote].map((d) => byId(d?.bills));
  const paid = (x, b) =>
    (x?.payments ?? []).filter((p) => !p.partial).length >
    (b?.payments ?? []).filter((p) => !p.partial).length;
  return bills.map((x) => {
    const [b, l, r] = [B.get(x.id), L.get(x.id), R.get(x.id)];
    if (!x.repeat || !paid(l, b) || !paid(r, b) || !l.dueDate || !r.dueDate)
      return x;
    const dueDate = l.dueDate > r.dueDate ? l.dueDate : r.dueDate;
    return dueDate === x.dueDate ? x : { ...x, dueDate };
  });
}

function transactions(base, local, remote, data, twins) {
  const [B, L, R] = [base, local, remote].map((d) =>
    byId(d?.budget?.transactions),
  );
  let list = data.budget.transactions;
  const payments = new Map(
    (data.bills ?? []).flatMap((bill) =>
      (bill.payments ?? []).map((p) => [p.id, { bill, payment: p }]),
    ),
  );

  // A bill marked paid on both: its one transaction says what its one payment says.
  const matched = new Set([...twins.values()].map(billTxId));
  list = list.map((t) => {
    const p = matched.has(t.id)
      ? payments.get(t.id.slice(5))?.payment
      : undefined;
    if (!p || p.amount == null || Math.abs(t.amount) === p.amount) return t;
    return {
      ...t,
      amount: t.amount < 0 ? -p.amount : p.amount,
      date: p.paidOn,
      account: p.account ?? t.account,
    };
  });

  // The bank file was added on one device; the same spending was typed, or its bill marked paid, on the other.
  for (const [bankSide, other] of [
    [L, R],
    [R, L],
  ]) {
    const only = (t, x, y) => x.has(t.id) && !y.has(t.id) && !B.has(t.id);
    const rows = byId(
      list.filter(
        (t) => t.origin === "bank" && !t.pairId && only(t, bankSide, other),
      ),
    );
    if (!rows.size) continue;
    for (const t of list.filter(
      (x) => x.id.startsWith("bill-") && only(x, other, bankSide),
    )) {
      const paid = payments.get(t.id.slice(5));
      if (!paid) continue;
      const tried = addBillPayment(
        { ...data.budget, transactions: [...rows.values()] },
        paid.bill,
        paid.payment,
        t.category,
      ).transactions;
      const row = tried.find((x) => x.billPayment === paid.payment.id);
      if (!row) continue;
      rows.delete(row.id);
      list = list
        .filter((x) => x.id !== t.id)
        .map((x) => (x.id === row.id ? row : x));
    }
    let typed = list.filter(
      (t) =>
        t.origin !== "bank" &&
        !t.id.startsWith("bill-") &&
        only(t, other, bankSide),
    );
    for (const row of rows.values()) {
      if (!typed.length) break;
      const incoming = {
        ...row,
        date: row.bankDate || row.date,
        description: row.bankText || row.description,
      };
      const plan = planBankImport({ ...data.budget, transactions: typed }, [
        incoming,
      ]);
      if (!plan.already) continue;
      // Without a `known`, that spending already carries the bank's words, from an earlier merge.
      const id =
        plan.known[0]?.id ??
        typed.find(
          (t) =>
            t.bankText === incoming.description &&
            t.amount === row.amount &&
            (t.bankDate || t.date) === incoming.date,
        )?.id;
      if (!id) continue;
      typed = typed.filter((t) => t.id !== id);
      list = list
        .filter((x) => x.id !== row.id)
        .map((x) =>
          x.id === id
            ? { ...x, bankText: incoming.description, bankDate: incoming.date }
            : x,
        );
    }
  }

  // One payment never has both the bank's row and the app's own.
  const linked = new Set(
    list.filter((t) => t.billPayment).map((t) => billTxId(t.billPayment)),
  );
  return linked.size ? list.filter((t) => !linked.has(t.id)) : list;
}

/** Checked in on both devices: net worth follows the merged balances. */
function netWorth(local, remote, budget) {
  const nw = budget.netWorth;
  if (!nw?.history?.length || !budget.accounts?.list) return nw;
  if (same(local?.budget?.netWorth, remote?.budget?.netWorth)) return nw;
  const last = nw.history.at(-1);
  const live = last.checkIn ? liveNetWorth(followTransactions(budget, last.checkIn), last.checkIn) : nw;
  return {
    ...live,
    history: live.history.map((h, i) => {
      const before = live.history[i - 1];
      return before && h.netWorth != null && before.netWorth != null
        ? {
            ...h,
            change: Math.round((h.netWorth - before.netWorth) * 100) / 100,
          }
        : h;
    }),
  };
}

/** `twins` is what findTwins returned; `remote` already uses this device's ids. */
export function settle(base, local, remote, data, twins) {
  let out = data;
  if (Array.isArray(out.habits))
    out = { ...out, habits: habitCounts(base, local, remote, out.habits) };
  if (Array.isArray(out.bills))
    out = { ...out, bills: billDates(base, local, remote, out.bills) };
  if (Array.isArray(out.budget?.transactions)) {
    out = {
      ...out,
      budget: {
        ...out.budget,
        transactions: transactions(base, local, remote, out, twins),
      },
    };
    if (out.settings?.moneySource === "app")
      out.budget.netWorth = netWorth(local, remote, out.budget);
  }
  return out;
}
