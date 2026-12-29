// Entering money in the app (Step 102):
// - QA1 "keypad first": the add-a-transaction panel (type the amount, tap a category, save).
// - TL1 "Transactions page": every transaction by day, tap one to change it, and a gold
//   "need a category · Sort them" row. On a computer, a quick-add row on top, and sorting as its own view.
// - IM1 "two-step import": pick a bank's downloaded file, check the columns, see what will be
//   added (already-in ones skipped, categories guessed), then add them all.
import { useEffect, useMemo, useRef, useState } from "react";
import { fromDateKey } from "../lib/dates";
import { formatMoney } from "../lib/money";
import { budgetMonth, monthOf, addMonths, TYPE_LABELS } from "../lib/budget";
import {
  KINDS,
  accountChoices,
  pairOf,
  flowTotals,
  isMoneyBack,
  monthFigures,
  topPlaces,
  TRANSFER_KINDS,
  byDay,
  categoryChoices,
  guessBankColumns,
  guessCategory,
  headerKey,
  needsCategory,
  placeKey,
  readBankRows,
  pressKey,
  readCsv,
} from "../lib/transactions";
import { planBankImport } from "../lib/bankImport";
import {
  lastSpendingAccount,
  placesFor,
  placesUsed,
} from "../lib/usualPlaces";
import { useNarrowScreen } from "../hooks/useNarrowScreen";
import { ChargeAlerts } from "./ChargeAlerts";
import { Modal } from "./Modal";
import { SkippedRows } from "./SkippedRows";
import { tripOf } from "../lib/tripSpending";
import { budgetEffect } from "../lib/moneyViews";
import { bringIntoView } from "../lib/fitPages";
import { ArrowIcon } from "./Icons";
import { PageEyebrow } from "./PageEyebrow";

const monthNames = new Intl.DateTimeFormat(undefined, {
    month: "long",
    year: "numeric",
  }); // made once (Step 221): the month list asks for years of them
const monthLabel = (month) => monthNames.format(fromDateKey(`${month}-01`));
const dayLabel = (key) =>
  fromDateKey(key).toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
const signed = (n) => (n > 0 ? `+${formatMoney(n)}` : formatMoney(n));

// ---------- QA1: the keypad panel ----------

const wholeMoney = (n) => formatMoney(Math.abs(n), { whole: true });

/** "Leaves $142 in Groceries": what this spending does to its category's plan (null without a plan). */
function leftInCategory(budget, date, category, value) {
  const m = budgetMonth(budget, monthOf(date));
  const row = m.groups
    .flatMap((g) => g.rows)
    .find((r) => r.name.toLowerCase() === category.toLowerCase());
  if (!(row?.planned > 0)) return null;
  const left = row.planned - row.spent - value;
  return left < 0
    ? { over: true, text: `${wholeMoney(left)} over in ${row.name}` }
    : { over: false, text: `Leaves ${wholeMoney(left)} in ${row.name}` };
}

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "⌫"];

export function TransactionForm({
  budget,
  tx = null,
  start = null, // typed in the quick-add row already: { amount, description, category, account, date }
  today,
  onSave,
  onDelete,
  onClose,
  moreAccounts = [],
  trips = [],
}) {
  const narrow = useNarrowScreen();
  // Step 129: the trip this spending was for (trips remember it by day, amount and place).
  const tripChoices = trips
    .filter((t) => t.status !== "cancelled")
    .sort((a, b) =>
      (b.startDate ?? "") < (a.startDate ?? "")
        ? -1
        : (b.startDate ?? "") > (a.startDate ?? "")
          ? 1
          : 0,
    );
  const [trip, setTrip] = useState(() => (tx ? (tripOf(trips, tx, budget.transactions)?.id ?? "") : ""));
  const accounts = accountChoices(budget);
  // Step 114: where a move went — your accounts plus the names on paycheck Savings lines.
  const toChoices = [
    ...accounts,
    ...moreAccounts.filter(
      (n) => !accounts.some((a) => a.toLowerCase() === n.toLowerCase()),
    ),
  ];
  const [type, setType] = useState(
    tx ? (tx.type === "bill" ? "expense" : tx.type) : "expense",
  );
  const [amount, setAmount] = useState(tx ? String(Math.abs(tx.amount)) : (start?.amount ?? ""));
  const [back, setBack] = useState(
    tx ? isMoneyBack(tx) || (tx.type === "transfer" && tx.amount > 0) : false,
  );
  const [description, setDescription] = useState(
    tx?.pairId && /^Transfer (to|from) /.test(tx.description ?? "")
      ? ""
      : (tx?.description ?? start?.description ?? ""),
  );
  const [category, setCategory] = useState(tx?.category ?? start?.category ?? "");
  // Step 190: new spending starts on the account you last typed spending for (often a card).
  const startAccount = (t) =>
    t === "expense" ? lastSpendingAccount(budget, accounts) : (accounts[0] ?? "");
  const [account, setAccount] = useState(
    () => tx?.account ?? start?.account ?? startAccount("expense"),
  );
  // Step 190: what you chose yourself is never overwritten by a place's usual category or account.
  const [mine, setMine] = useState({
    category: Boolean(tx || start?.category),
    account: Boolean(tx || start?.account),
  });
  const pickCategory = (c) => (
    setCategory(c),
    setMine((m) => ({ ...m, category: c !== "" }))
  );
  const places = useMemo(
    () => (tx ? [] : placesUsed(budget, today)),
    [tx, budget, today],
  );
  const amountBox = useRef(null);
  const [date, setDate] = useState(tx?.date ?? start?.date ?? today);
  const [notes, setNotes] = useState(tx?.notes ?? "");
  const [toAccount, setToAccount] = useState(tx?.toAccount ?? "");
  // Step 116: a move entered in the app is one From → To entry saved as two linked rows. Moves
  // copied from the spreadsheet or a bank file are single rows and keep the old one-sided form.
  const single = tx?.type === "transfer" && !tx.pairId;
  const pair = tx?.pairId ? pairOf(budget, tx) : null;
  const [from, setFrom] = useState(
    pair
      ? pair[0].account
      : tx?.type === "transfer"
        ? ""
        : (tx?.account ?? accounts[0] ?? ""),
  );
  const [to, setTo] = useState(
    pair ? pair[0].toAccount || pair[1]?.account || "" : "",
  );
  const pairMode = type === "transfer" && !single;
  const [noTo, setNoTo] = useState(false);
  const [showMore, setShowMore] = useState(Boolean(tx));
  // Step 206: on a phone, new spending is just the amount, a category, the place and the account;
  // "More options" shows the rest (money back, income, moves, the date, a trip and a note).
  const [more, setMore] = useState(!narrow || Boolean(tx));
  const simple = !more;
  const [sure, setSure] = useState(false);
  const value = Number(amount) || 0;
  const choices = categoryChoices(budget, type, today);

  // A place used before fills its category and account, unless you've picked your own.
  const fill = (g) => {
    if (type === "transfer") return;
    if (!mine.category && g.category) setCategory(g.category);
    if (!mine.account && g.account) setAccount(g.account);
  };
  const guess = () => {
    if (tx) {
      // Changing one: only what's empty.
      const g = guessCategory(budget.transactions, description);
      if (!g || type === "transfer") return;
      if (!category) setCategory(g.category);
      if (!account && g.account) setAccount(g.account);
      return;
    }
    const known =
      type === "expense" &&
      places.find((p) => p.key === placeKey(description));
    // Batch 1 (item 14): store rules are retired; the last time you used the place fills it.
    const g = known || guessCategory(budget.transactions, description);
    if (g) return fill(g);
    // Nowhere you've been: don't keep what another place filled in.
    if (type === "transfer") return;
    if (!mine.category) setCategory("");
    if (!mine.account) setAccount(startAccount(type));
  };
  const pickPlace = (p) => {
    const off = p.key === placeKey(description);
    setDescription(off ? "" : p.name);
    // A different place replaces what the last one filled in.
    if (!mine.category) setCategory(off ? "" : p.category);
    if (!mine.account)
      setAccount((!off && p.account) || startAccount("expense"));
    if (!value) amountBox.current?.focus();
  };
  const offered =
    !tx && type === "expense" ? placesFor(places, description) : [];
  const save = (e) => {
    e?.preventDefault();
    if (value <= 0) return;
    if (pairMode) {
      if (!from || !to || from.toLowerCase() === to.toLowerCase())
        return setNoTo(true);
      return onSave({
        type: "transfer",
        pair: true,
        amount: value,
        from,
        to,
        description,
        category,
        date,
        notes,
      });
    }
    onSave({
      type: tx?.type === "bill" && type === "expense" ? "bill" : type,
      back: (type === "expense" || type === "transfer") && back,
      amount: value,
      description,
      category,
      account,
      toAccount: type === "transfer" && !back ? toAccount : "",
      date,
      notes,
      ...(trips.length ? { trip: type === "expense" && trip ? trip : null } : {}),
    });
  };

  // Step 108.5 (TF1): one row picks the kind; "Money back" is an expense that comes back.
  const kind = type === "expense" && back ? "back" : type;
  const pickKind = (k) => {
    if (k === "back") {
      setType("expense");
      setBack(true);
    } else {
      if (k !== type && (k === "transfer" || type === "transfer"))
        pickCategory("");
      if (k !== type && !mine.account) setAccount(startAccount(k));
      setType(k);
      setBack(k === "transfer" ? back && type === "transfer" : false);
    }
  };
  const quick = choices.slice(0, simple ? 10 : 4);
  if (
    category &&
    !quick.some((c) => c.toLowerCase() === category.toLowerCase()) &&
    quick.length
  )
    quick[quick.length - 1] = category;
  const leaves = simple && category ? leftInCategory(budget, date, category, value) : null;
  const moveKinds = [
    ...new Set([
      ...TRANSFER_KINDS,
      ...(type === "transfer" && category ? [category] : []),
    ]),
  ];
  const hint =
    kind === "transfer"
      ? "Between your own accounts · not counted as spending or income"
      : kind === "back"
        ? "A refund or pay-back · takes this much off what you spent"
        : "";

  return (
    <Modal
      title={tx ? "Change transaction" : simple ? "Expense" : "Add a transaction"}
      onClose={onClose}
      labelledBy="tx-form-title"
      width={480}
    >
      <form className={`txf is-tf1 ${simple ? "is-quick" : ""}`} onSubmit={save} data-testid="tx-form">
        {!simple && <div className="txf-kinds4" role="radiogroup" aria-label="Kind">
          {[
            ["expense", "Spent"],
            ["back", "Money back"],
            ["income", "Came in"],
            ["transfer", "Moved"],
          ].map(([id, label]) => (
            <label key={id} className={kind === id ? "is-selected" : ""}>
              <input
                type="radio"
                name="tx-kind"
                checked={kind === id}
                onChange={() => pickKind(id)}
              />
              {label}
            </label>
          ))}
        </div>}

        {narrow ? (
          <p
            data-typed
            className={`txf-amount ${value ? "" : "is-empty"}`}
            aria-live="polite"
            data-testid="tx-amount"
          >
            {formatMoney(value)}
          </p>
        ) : (
          <label className="txf-amount-field">
            <span aria-hidden="true">$</span>
            <input
              ref={amountBox}
              autoFocus
              inputMode="decimal"
              aria-label="Amount"
              placeholder="0.00"
              value={amount}
              onChange={(e) =>
                setAmount(e.target.value.replace(/[^0-9.]/g, ""))
              }
              data-testid="tx-amount"
            />
          </label>
        )}
        <p className={`txf-hint1 ${leaves?.over ? "is-over" : leaves ? "is-good" : ""}`}>
          {leaves?.text || hint || "\u00a0"}
        </p>

        <label className="txf-field">
          <span>What</span>
          <input
            aria-label="Where or what"
            placeholder="Where or what (e.g. Corner Grocer)"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            onBlur={guess}
          />
        </label>
        {offered.length > 0 && (
          <div
            className="txf-quick txf-places"
            role="group"
            aria-label="Your usual places"
            data-testid="tx-places"
          >
            {offered.map((p) => {
              const on = p.key === placeKey(description);
              return (
                <button
                  key={p.key}
                  type="button"
                  className={on ? "is-on" : ""}
                  aria-pressed={on}
                  // Keeps the typing box from closing (and guessing) before the tap lands.
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pickPlace(p)}
                >
                  {p.name}
                </button>
              );
            })}
          </div>
        )}

        {type === "transfer" ? (
          <>
            <label className="txf-field">
              <span>Kind of move</span>
              <select
                aria-label="Kind of move"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                <option value="">Choose…</option>
                {moveKinds.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            {pairMode ? (
              <div className="txf-two">
                <label className="txf-field">
                  <span>From</span>
                  <select
                    aria-label="From"
                    value={from}
                    onChange={(e) => (setFrom(e.target.value), setNoTo(false))}
                    data-testid="tx-from"
                  >
                    <option value="">Choose…</option>
                    {from &&
                      !toChoices.some(
                        (a) => a.toLowerCase() === from.toLowerCase(),
                      ) && <option value={from}>{from}</option>}
                    {toChoices.map((a) => (
                      <option key={a} value={a}>
                        {a}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="txf-field">
                  <span>To</span>
                  <select
                    aria-label="To"
                    value={to}
                    onChange={(e) => (setTo(e.target.value), setNoTo(false))}
                    data-testid="tx-to"
                  >
                    <option value="">Choose…</option>
                    {to &&
                      !toChoices.some(
                        (a) => a.toLowerCase() === to.toLowerCase(),
                      ) && <option value={to}>{to}</option>}
                    {toChoices
                      .filter((a) => a.toLowerCase() !== from.toLowerCase())
                      .map((a) => (
                        <option key={a} value={a}>
                          {a}
                        </option>
                      ))}
                  </select>
                </label>
                {noTo && (
                  <p className="field-error" role="alert">
                    Pick two different accounts.
                  </p>
                )}
              </div>
            ) : (
              <>
                <div
                  className="txf-dir"
                  role="radiogroup"
                  aria-label="Out of or into this account"
                  data-testid="tx-direction"
                >
                  {[
                    [false, "Out of this account"],
                    [true, "Into this account"],
                  ].map(([v, label]) => (
                    <label
                      key={label}
                      className={back === v ? "is-selected" : ""}
                    >
                      <input
                        type="radio"
                        name="tx-direction"
                        checked={back === v}
                        onChange={() => setBack(v)}
                      />
                      {label}
                    </label>
                  ))}
                </div>
                {!back && (
                  <label className="txf-field">
                    <span>To account</span>
                    <select
                      aria-label="To account"
                      value={toAccount}
                      onChange={(e) => setToAccount(e.target.value)}
                      data-testid="tx-to-account"
                    >
                      <option value="">Not set</option>
                      {toAccount &&
                        !toChoices.some(
                          (a) => a.toLowerCase() === toAccount.toLowerCase(),
                        ) && <option value={toAccount}>{toAccount}</option>}
                      {toChoices
                        .filter(
                          (a) => a.toLowerCase() !== account.toLowerCase(),
                        )
                        .map((a) => (
                          <option key={a} value={a}>
                            {a}
                          </option>
                        ))}
                    </select>
                  </label>
                )}
              </>
            )}
          </>
        ) : (
          <div className="txf-field txf-cat">
            <label className={simple ? "visually-hidden" : undefined}>
              <span>Category</span>
              <select
                aria-label="Category"
                tabIndex={simple ? -1 : undefined}
                value={category}
                onChange={(e) => pickCategory(e.target.value)}
              >
                <option value="">Choose…</option>
                {category &&
                  !choices.some(
                    (c) => c.toLowerCase() === category.toLowerCase(),
                  ) && <option value={category}>{category}</option>}
                {choices.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            {quick.length > 0 && (tx || simple || !category || mine.category) && (
              <div className="txf-quick" role="group" aria-label="Most used">
                {quick.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className={category === c ? "is-on" : ""}
                    aria-pressed={category === c}
                    onClick={() => pickCategory(category === c ? "" : c)}
                  >
                    {c}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <div className={pairMode ? "txf-one" : "txf-two"}>
          {!pairMode && (
            <label className="txf-field">
              <span>Account</span>
              <select
                value={account}
                onChange={(e) => (
                  setAccount(e.target.value),
                  setMine((m) => ({ ...m, account: true }))
                )}
                data-testid="tx-account"
              >
                <option value="">No account</option>
                {account &&
                  !accounts.some(
                    (a) => a.toLowerCase() === account.toLowerCase(),
                  ) && <option value={account}>{account}</option>}
                {accounts.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </label>
          )}
          {!simple && (
            <label className="txf-field">
              <span>Date</span>
              <input
                type="date"
                value={date}
                onChange={(e) => e.target.value && setDate(e.target.value)}
              />
            </label>
          )}
        </div>
        {!simple && type === "expense" && tripChoices.length > 0 && (
          <label className="txf-field">
            <span>Trip</span>
            <select
              value={trip}
              onChange={(e) => setTrip(e.target.value)}
              data-testid="tx-trip"
            >
              <option value="">Not for a trip</option>
              {tripChoices.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {simple ? (
          <button
            type="button"
            className="text-button txf-more"
            onClick={() => setMore(true)}
          >
            More options
          </button>
        ) : showMore ? (
          <label className="txf-field">
            <span>Note</span>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional"
            />
          </label>
        ) : (
          <button
            type="button"
            className="text-button txf-add-note"
            onClick={() => setShowMore(true)}
          >
            ＋ Add a note
          </button>
        )}
        {tx?.origin === "bill" && (
          <p className="field-hint">Added when you marked this bill paid.</p>
        )}
        {pairMode && (
          <p className="field-hint">
            Saved as two rows, one under each account; changing or deleting
            either changes both.
          </p>
        )}
        {single && (
          <p className="field-hint">
            One side of a move, as copied or imported. Only this row is changed.
          </p>
        )}
        {tx?.origin === "sheet" && (
          <p className="field-hint">
            Copied from your spreadsheet. Changes are kept in the app only.
          </p>
        )}

        {narrow && (
          <div className="txf-pad" role="group" aria-label="Number pad">
            {KEYS.map((k) => (
              <button
                key={k}
                type="button"
                className="txf-key"
                aria-label={k === "⌫" ? "Delete last digit" : k}
                onClick={() => setAmount((a) => pressKey(a, k))}
              >
                {k}
              </button>
            ))}
          </div>
        )}

        <div className="txf-actions">
          {tx && onDelete && (
            <button
              type="button"
              className={
                sure ? "button button-danger" : "text-button txf-delete"
              }
              onClick={() => (sure ? onDelete() : setSure(true))}
            >
              {sure ? "Delete for sure" : "Delete"}
            </button>
          )}
          <button
            type="submit"
            className="button button-primary txf-save"
            disabled={value <= 0}
          >
            {value > 0 ? `Save ${formatMoney(value)}` : "Save"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ---------- Sorting ones without a category ----------

function SortSheet({ budget, today, onSet, onClose }) {
  const [skipped, setSkipped] = useState([]);
  const left = needsCategory(budget.transactions).filter(
    (t) => !skipped.includes(t.id),
  );
  const t = left[left.length - 1];
  const choices = categoryChoices(budget, "expense", today);
  return (
    <Modal
      title="Sort them"
      onClose={onClose}
      labelledBy="tx-sort-title"
      width={460}
    >
      {t ? (
        <div className="tx-sort" data-testid="tx-sort">
          <p className="tx-sort-count">{left.length} left</p>
          <p className="tx-sort-what">
            <b>{t.description || "No description"}</b>
            <span>
              {dayLabel(t.date)}
              {t.account ? ` · ${t.account}` : ""}
            </span>
          </p>
          <p className="tx-sort-amount">{formatMoney(Math.abs(t.amount))}</p>
          <div className="txf-chips" role="group" aria-label="Category">
            {choices.map((c) => (
              <button
                key={c}
                type="button"
                className="txf-chip"
                onClick={() => onSet(t.id, c)}
              >
                {c}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="text-button"
            onClick={() => setSkipped((s) => [...s, t.id])}
          >
            Skip for now
          </button>
        </div>
      ) : (
        <div className="tx-sort" data-testid="tx-sort">
          <p className="tx-sort-what">
            <b>All sorted ✓</b>
          </p>
          <button
            type="button"
            className="button button-primary"
            onClick={onClose}
          >
            Done
          </button>
        </div>
      )}
    </Modal>
  );
}

// ---------- IM1: importing a bank file ----------

function BankImport({ budget, onAdd, onClose }) {
  const [file, setFile] = useState(null); // { name, rows, headerAt, header, key }
  const [map, setMap] = useState(null);
  const [layout, setLayout] = useState({ name: "", account: "", flip: false });
  const [remembered, setRemembered] = useState(false);
  const [error, setError] = useState("");
  // Step 180: rows you said are not a move or a bill payment (their place in the file).
  const [ordinary, setOrdinary] = useState(() => new Set());
  const toggle = (row) =>
    setOrdinary((was) => {
      const next = new Set(was);
      if (!next.delete(row)) next.add(row);
      return next;
    });

  const pick = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    setError("");
    const rows = readCsv(await f.text());
    const g = guessBankColumns(rows);
    if (g.error) {
      setFile(null);
      return setError(g.error);
    }
    const key = headerKey(g.header);
    const saved = budget.bankMaps?.[key];
    setFile({
      name: f.name,
      rows,
      headerAt: g.headerAt,
      header: g.header,
      key,
    });
    setMap(
      saved
        ? {
            date: saved.date,
            amount: saved.amount,
            out: saved.out,
            in: saved.in,
            description: saved.description,
          }
        : g.map,
    );
    setLayout(
      saved
        ? { name: saved.name, account: saved.account, flip: saved.flip }
        : { name: "", account: "", flip: false },
    );
    setRemembered(Boolean(saved));
    setOrdinary(new Set());
  };

  const read = useMemo(() => {
    if (
      !file ||
      !map ||
      map.date < 0 ||
      (map.amount < 0 && map.out < 0 && map.in < 0)
    )
      return null;
    return readBankRows(file.rows, file.headerAt, map, {
      account: layout.account.trim(),
      flip: layout.flip,
    });
  }, [file, map, layout.account, layout.flip]);
  const plan = useMemo(
    () =>
      read ? planBankImport(budget, read.transactions, ordinary) : null,
    [budget, read, ordinary],
  );
  // Unticked rows stay in the list, so they can be ticked again.
  const matches = useMemo(() => {
    if (!read || !plan) return [];
    const rows = [
      ...plan.links.map((l) => ({
        row: l.row,
        t: l.t,
        on: true,
        text: `Your payment of ${l.name} on ${dayLabel(l.date)}: won't be added again`,
      })),
      ...plan.moves.map((m) => ({
        row: m.row,
        t: m.t,
        on: true,
        text: m.other
          ? `Moved ${m.t.amount < 0 ? "to" : "from"} ${m.other}: not income or spending`
          : "Moved between your accounts: not income or spending",
      })),
      ...[...ordinary].map((row) => ({
        row,
        t: read.transactions[row],
        on: false,
        text:
          read.transactions[row]?.amount > 0
            ? "Added as income"
            : "Added as spending",
      })),
    ];
    return rows.filter((m) => m.t).sort((a, b) => a.row - b.row);
  }, [read, plan, ordinary]);

  const column = (label, key, { allowNone = false } = {}) => (
    <label className="bank-col">
      <span>{label}</span>
      <select
        value={map[key]}
        onChange={(e) => setMap({ ...map, [key]: Number(e.target.value) })}
      >
        {allowNone && <option value={-1}>—</option>}
        {file.header.map((h, i) => (
          <option key={i} value={i}>
            {h || `Column ${i + 1}`}
          </option>
        ))}
      </select>
    </label>
  );
  const twoColumns = map && map.amount < 0;

  return (
    <Modal
      title="Import a bank file"
      onClose={onClose}
      labelledBy="bank-title"
      width={560}
    >
      <div className="bank-import" data-testid="bank-import">
        <section className="bank-step">
          <h3>
            <span className="bank-num">1</span> The file
          </h3>
          <label className="button button-ghost bank-pick">
            {file ? "Pick another file" : "Pick a .csv file"}
            <input
              type="file"
              accept=".csv,text/csv"
              className="visually-hidden"
              onChange={pick}
              aria-label="Bank file"
            />
          </label>
          <p className="field-hint">
            Download your transactions from your bank&apos;s website as a CSV
            file. Nothing is sent anywhere: the file is read on this device.
          </p>
          {error && (
            <p className="tx-error" role="alert">
              {error}
            </p>
          )}
          {file && (
            <>
              <p className="bank-file" data-testid="bank-file">
                <b>{file.name}</b>
                {remembered
                  ? ` · looks like ${layout.name || "a bank you used before"} (remembered)`
                  : " · new layout"}
              </p>
              <div className="bank-cols">
                {column("Date", "date")}
                <label className="bank-col">
                  <span>Amount</span>
                  <select
                    value={twoColumns ? "two" : map.amount}
                    onChange={(e) =>
                      e.target.value === "two"
                        ? setMap({
                            ...map,
                            amount: -1,
                            out: map.out >= 0 ? map.out : 0,
                            in: map.in >= 0 ? map.in : 0,
                          })
                        : setMap({
                            ...map,
                            amount: Number(e.target.value),
                            out: -1,
                            in: -1,
                          })
                    }
                  >
                    {file.header.map((h, i) => (
                      <option key={i} value={i}>
                        {h || `Column ${i + 1}`}
                      </option>
                    ))}
                    <option value="two">Two columns: money out and in</option>
                  </select>
                </label>
                {twoColumns && column("Money out", "out", { allowNone: true })}
                {twoColumns && column("Money in", "in", { allowNone: true })}
                {column("What", "description", { allowNone: true })}
              </div>
              <div className="bank-cols">
                <label className="bank-col">
                  <span>Bank name</span>
                  <input
                    value={layout.name}
                    onChange={(e) =>
                      setLayout({ ...layout, name: e.target.value })
                    }
                    placeholder="e.g. Bank A"
                  />
                </label>
                <label className="bank-col">
                  <span>Account</span>
                  <input
                    list="tx-accounts-bank"
                    value={layout.account}
                    onChange={(e) =>
                      setLayout({ ...layout, account: e.target.value })
                    }
                    placeholder="e.g. Checking"
                  />
                  <datalist id="tx-accounts-bank">
                    {accountChoices(budget).map((a) => (
                      <option key={a} value={a} />
                    ))}
                  </datalist>
                </label>
              </div>
              {!twoColumns && (
                <label className="tx-check">
                  <input
                    type="checkbox"
                    checked={layout.flip}
                    onChange={(e) =>
                      setLayout({ ...layout, flip: e.target.checked })
                    }
                  />
                  Spending shows as a positive number (most credit card files)
                </label>
              )}
            </>
          )}
        </section>

        {plan && (
          <section className="bank-step" data-testid="bank-plan">
            <h3>
              <span className="bank-num">2</span> What will be added
            </h3>
            <ul className="bank-counts">
              <li>
                <span>New</span>
                <b>{plan.fresh.length}</b>
              </li>
              <li>
                <span>Already in the app (skipped)</span>
                <b>{plan.already}</b>
              </li>
              <li>
                <span>Category guessed</span>
                <b>{plan.guessed}</b>
              </li>
              <li className={plan.missing ? "is-gold" : ""}>
                <span>Need a category</span>
                <b>{plan.missing}</b>
              </li>
              {read.skipped > 0 && (
                <li>
                  <span>Rows without a date or amount (left out)</span>
                  <b>{read.skipped}</b>
                </li>
              )}
            </ul>
            <SkippedRows rows={read.skippedRows} />
            {matches.length > 0 && (
              <div className="bank-matches" data-testid="bank-matches">
                <h4>Check these</h4>
                <p className="field-hint">
                  Untick a row if it isn&apos;t a match, and it counts as
                  ordinary spending or income.
                </p>
                <ul>
                  {matches.map((m) => (
                    <li key={m.row}>
                      <label>
                        <input
                          type="checkbox"
                          checked={m.on}
                          onChange={() => toggle(m.row)}
                        />
                        <span className="bank-match-what">
                          <b>{m.t.description || "No description"}</b>
                          <small>
                            {dayLabel(m.t.date)} · {m.text}
                          </small>
                        </span>
                        <span className="bank-match-amount">
                          {signed(m.t.amount)}
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <button
              type="button"
              className="button button-primary phone-wide-button"
              disabled={plan.fresh.length + plan.links.length === 0}
              onClick={() =>
                onAdd(plan, file.key, {
                  ...map,
                  name: layout.name.trim(),
                  account: layout.account.trim(),
                  flip: layout.flip,
                })
              }
            >
              {plan.fresh.length
                ? `Add ${plan.fresh.length} ${plan.fresh.length === 1 ? "transaction" : "transactions"}`
                : plan.links.length
                  ? `Link ${plan.links.length} bill ${plan.links.length === 1 ? "payment" : "payments"}`
                  : "Nothing new to add"}
            </button>
          </section>
        )}
      </div>
    </Modal>
  );
}

// ---------- The computer's quick-add row and sorting view ----------

/**
 * The quick-add row on top of the list: amount, what, category, account and date on one line; Enter
 * adds it as spending. "More" opens the full form (money back, income, a move, a trip, a note) with
 * what was typed. The line underneath says what it does to that category's budget.
 */
function QuickAdd({ budget, today, trips, onAdd, onFull }) {
  const accounts = accountChoices(budget);
  const usual = () => lastSpendingAccount(budget, accounts);
  const [amount, setAmount] = useState("");
  const [what, setWhat] = useState("");
  const [category, setCategory] = useState("");
  const [account, setAccount] = useState(usual);
  const [date, setDate] = useState(today);
  // What you chose yourself is never overwritten by a place's usual category or account.
  const [mine, setMine] = useState({ category: false, account: false });
  const amountBox = useRef(null);
  const value = Number(amount) || 0;
  const choices = categoryChoices(budget, "expense", today);
  // A place used before gives its usual category and account.
  const usualFor = () => {
    const g =
      placesUsed(budget, today).find((p) => p.key === placeKey(what)) ||
      guessCategory(budget.transactions, what);
    return {
      category: mine.category ? category : g?.category || "",
      account: mine.account ? account : g?.account || usual(),
    };
  };
  const guess = () => {
    const g = usualFor();
    setCategory(g.category);
    setAccount(g.account);
  };
  const effect = budgetEffect(budget, { category, amount: value, date });
  const reset = () => {
    setAmount("");
    setWhat("");
    setCategory("");
    setAccount(usual());
    setMine({ category: false, account: false });
  };
  return (
    <form
      className="mt-quick"
      data-testid="tx-quick"
      aria-label="Add spending"
      onSubmit={(e) => {
        e.preventDefault();
        if (value <= 0) return;
        // Enter in the What box: it hasn't been left yet, so look the place up now.
        const g = usualFor();
        onAdd({
          type: "expense",
          back: false,
          amount: value,
          description: what,
          ...g,
          toAccount: "",
          date,
          notes: "",
          ...(trips.length ? { trip: null } : {}),
        });
        reset();
        amountBox.current?.focus();
      }}
    >
      <div className="mt-quick-row">
        <span className="mt-quick-amount">
          <span aria-hidden="true">$</span>
          <input
            ref={amountBox}
            inputMode="decimal"
            placeholder="0.00"
            aria-label="Quick add amount"
            value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))}
          />
        </span>
        <input
          className="mt-quick-what"
          placeholder="Where or what"
          aria-label="Quick add where or what"
          value={what}
          onChange={(e) => setWhat(e.target.value)}
          onBlur={guess}
        />
        <select
          aria-label="Quick add category"
          value={category}
          onChange={(e) => (
            setCategory(e.target.value),
            setMine((m) => ({ ...m, category: e.target.value !== "" }))
          )}
        >
          <option value="">Category</option>
          {category && !choices.includes(category) && (
            <option value={category}>{category}</option>
          )}
          {choices.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select
          aria-label="Quick add account"
          value={account}
          onChange={(e) => (
            setAccount(e.target.value),
            setMine((m) => ({ ...m, account: true }))
          )}
        >
          <option value="">No account</option>
          {account && !accounts.includes(account) && (
            <option value={account}>{account}</option>
          )}
          {accounts.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
        <input
          type="date"
          aria-label="Quick add date"
          value={date}
          onChange={(e) => e.target.value && setDate(e.target.value)}
        />
        <button
          type="submit"
          className="button button-primary button-small"
          disabled={value <= 0}
        >
          Add
        </button>
        <button
          type="button"
          className="desk-link mt-link"
          title="Money back, income, a move, a trip or a note"
          onClick={() => {
            onFull({ amount, description: what, category, account, date });
            reset();
          }}
        >
          More
        </button>
      </div>
      {effect && (
        <p
          className={`mt-quick-effect ${effect.planned > 0 && effect.left < 0 ? "is-bad" : ""}`}
          data-testid="tx-quick-effect"
        >
          {effect.planned > 0
            ? effect.left < 0
              ? `Puts ${effect.name} ${formatMoney(-effect.left)} over plan`
              : `Leaves ${formatMoney(effect.left)} in ${effect.name}`
            : `${effect.name} has no plan that month`}
        </p>
      )}
    </form>
  );
}

/**
 * Sorting the ones without a category: one at a time on the left with the categories as buttons,
 * the whole list on the right. Keys 1 to 9 pick a category, Enter takes the suggestion, Escape goes
 * back to the list.
 */
function SortDesk({ budget, today, fromSheet, onSet, onClose }) {
  const [skipped, setSkipped] = useState([]);
  const [done, setDone] = useState([]); // sorted here, newest last: [{ t, category }]
  const waiting = needsCategory(budget.transactions);
  const left = waiting.filter((t) => !skipped.includes(t.id));
  const t = left[left.length - 1];
  const choices = categoryChoices(budget, "expense", today);
  const suggested = t
    ? (guessCategory(budget.transactions, t.description)?.category ?? null)
    : null;
  const total = done.length + waiting.length;
  const box = useRef(null);
  const set = (category) => {
    if (!t) return;
    setDone((d) => [...d, { t, category }]);
    onSet(t.id, category);
    // Off the button just clicked, so Enter takes the next one's suggestion.
    box.current?.focus();
  };
  const undo = () => {
    const last = done.at(-1);
    if (!last) return;
    onSet(last.t.id, "");
    setDone((d) => d.slice(0, -1));
    box.current?.focus();
  };
  const keys = useRef({});
  useEffect(() => {
    keys.current = { set, onClose, choices, suggested };
  });
  useEffect(() => {
    box.current?.focus();
    const onKey = (e) => {
      if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target?.tagName ?? "")) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (document.querySelector('[role="dialog"]')) return;
      const k = keys.current;
      if (e.key === "Escape") k.onClose();
      else if (/^[1-9]$/.test(e.key) && k.choices[Number(e.key) - 1]) {
        e.preventDefault();
        k.set(k.choices[Number(e.key) - 1]);
      } else if (
        e.key === "Enter" &&
        k.suggested &&
        e.target?.tagName !== "BUTTON"
      ) {
        e.preventDefault();
        k.set(k.suggested);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  return (
    <div className="txl-grid mt-sort" data-testid="tx-sort">
      <section
        ref={box}
        tabIndex={-1}
        className="txl-card mt-sort-main"
        aria-label="Sort this one"
      >
        <div className="mt-sort-top">
          <span className="txl-eyebrow">
            {t ? `${done.length + 1} of ${total}` : `${done.length} sorted`}
          </span>
          <span className="mt-bar" aria-hidden="true">
            <i
              style={{
                width: `${total ? Math.round((done.length / total) * 100) : 100}%`,
              }}
            />
          </span>
          {done.length > 0 && (
            <button type="button" className="desk-link mt-link" onClick={undo}>
              Undo last
            </button>
          )}
        </div>
        {t ? (
          <>
            <p className="mt-sort-what">
              <b>{t.description || "No description"}</b>
              <span>{formatMoney(Math.abs(t.amount))}</span>
            </p>
            <p className="mt-sort-sub">
              {[dayLabel(t.date), t.account, t.origin === "bank" && "from a bank file"]
                .filter(Boolean)
                .join(" · ")}
            </p>
            <div className="mt-chips" role="group" aria-label="Category">
              {choices.map((c, i) => (
                <button
                  key={c}
                  type="button"
                  className={`mt-chip ${suggested === c ? "is-on" : ""}`}
                  onClick={() => set(c)}
                >
                  {i < 9 && <kbd aria-hidden="true">{i + 1}</kbd>}
                  {c}
                </button>
              ))}
            </div>
            {fromSheet && (!t.origin || t.origin === "sheet") && (
              <p className="mt-sort-sub" data-testid="tx-sort-sheet">
                This one comes from your spreadsheet. Set its category there too,
                or it goes back to none the next time the spreadsheet is read.
              </p>
            )}
            <div className="mt-sort-actions">
              <span className="mt-sort-sub">
                {suggested ? "Enter takes the suggestion, 1 to 9 picks" : "Keys 1 to 9 pick"}
              </span>
              <button
                type="button"
                className="button button-ghost button-small"
                onClick={() => (
                  setSkipped((s) => [...s, t.id]),
                  box.current?.focus()
                )}
              >
                Skip for now
              </button>
              {suggested && (
                <button
                  type="button"
                  className="button button-primary button-small"
                  onClick={() => set(suggested)}
                >
                  Use {suggested}
                </button>
              )}
            </div>
          </>
        ) : (
          <>
            <p className="mt-sort-what">
              <b>{waiting.length ? "The rest were skipped" : "All sorted ✓"}</b>
            </p>
            <div className="mt-sort-actions">
              <button
                type="button"
                className="button button-primary button-small"
                onClick={onClose}
              >
                Done
              </button>
            </div>
          </>
        )}
      </section>
      <aside className="txl-side">
        <section className="txl-panel" aria-label="Waiting">
          <h2>{waiting.length ? `${waiting.length} to sort` : "Nothing left"}</h2>
          <ul className="mt-queue">
            {[...waiting].reverse().map((w) => (
              <li key={w.id} className={w.id === t?.id ? "is-now" : ""}>
                <span>
                  {w.description || "No description"}
                  <small>
                    {dayLabel(w.date)}
                    {skipped.includes(w.id) ? " · skipped" : ""}
                  </small>
                </span>
                <b>{signed(w.amount)}</b>
              </li>
            ))}
            {[...done].reverse().map(({ t: d, category }) => (
              <li key={d.id} className="is-done">
                <span>
                  {d.description || "No description"}
                  <small>✓ {category}</small>
                </span>
                <b>{signed(d.amount)}</b>
              </li>
            ))}
          </ul>
        </section>
      </aside>
    </div>
  );
}

// ---------- TL1: the Transactions page ----------

export function TransactionsView({
  budget,
  settings,
  today,
  actions,
  startAdding = false,
  alerts = [], // Step 212: charges worth a look, and what their buttons do
  alertActions = null,
  onlyShow = null, // { id, ids, title }: just these charges, from an alert
  onShowAll = null,
  fromBudget = null, // Step 224: { month, category }: opened from Budget, which goes back there
  onBackToBudget = null,
  openId = null, // Step 209: a transaction picked in Search: its month shows, with its details open
  moreAccounts = [],
  trips = [],
}) {
  const narrow = useNarrowScreen();
  const [found] = useState(() => (openId ? (budget.transactions.find((t) => t.id === openId) ?? null) : null));
  const [span, setSpan] = useState(onlyShow ? "all" : "month");
  const [month, setMonth] = useState(fromBudget?.month ?? monthOf(found?.date ?? today));
  const only = onlyShow ? new Set(onlyShow.ids) : null;
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState(startAdding ? "new" : found); // null, 'new' or a transaction
  const [draft, setDraft] = useState(null); // what the quick-add row hands to the full form
  const [sorting, setSorting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [added, setAdded] = useState("");
  const [limit, setLimit] = useState(found ? Infinity : 60); // the whole month, so the row picked is on the page
  const formOpen = Boolean(editing);
  const showFound = useRef(Boolean(found));
  useEffect(() => {
    // Once its details are closed, the row picked in Search is in the middle of the page.
    if (formOpen || !showFound.current) return;
    showFound.current = false;
    bringIntoView(document.querySelector("[data-found]"), { block: "center" });
  }, [formOpen]);
  // Step 108.4: Category, Account and Type filters. A phone has no menus for them, only the category Budget opened.
  const [pick, setPick] = useState({ category: fromBudget?.category ?? "", account: "", type: "" });
  const same = (a, b) => (a ?? "").toLowerCase() === b.toLowerCase();

  const closeForm = () => (setEditing(null), setDraft(null));
  const sortDesk = sorting && !narrow;

  const q = query.trim().toLowerCase();
  const inSpan = budget.transactions.filter(
    (t) =>
      (!only || only.has(t.id)) &&
      (span === "all" || monthOf(t.date) === month),
  );
  const sorted = (values) =>
    [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const choices = {
    // One picked on Budget may not be used in the month shown: still listed, so it can be cleared.
    category: sorted([
      ...inSpan.map((t) => t.category).filter((c) => !same(c, pick.category)),
      pick.category,
    ]),
    account: sorted(inSpan.map((t) => t.account)),
  };
  const picked = pick.category || pick.account || pick.type;
  const list = inSpan.filter(
    (t) =>
      (!q ||
        [t.description, t.category, t.account, t.notes].some((v) =>
          (v ?? "").toLowerCase().includes(q),
        )) &&
      (!pick.category || same(t.category, pick.category)) &&
      (!pick.account || t.account === pick.account) &&
      (!pick.type || t.type === pick.type),
  );
  const days = byDay(list);
  let shown = 0;
  const visibleDays = [];
  for (const d of days) {
    if (shown >= limit) break;
    visibleDays.push(d);
    shown += d.items.length;
  }
  const unsorted = needsCategory(budget.transactions).length;
  // Step 107: worked out like the Budget and the Financial Dashboard (money back takes spending down).
  const { moneyIn, moneyOut } = flowTotals(list);
  // Step 157 (TR1): the headline and side panel use the whole month (or all time), whatever the filters.
  const headFlow = flowTotals(inSpan);
  const figures = monthFigures(inSpan);
  const places = topPlaces(inSpan);
  const monthChoices = [
    ...new Set([
      monthOf(today),
      month,
      ...budget.transactions.map((t) => monthOf(t.date)),
    ]),
  ]
    .sort()
    .reverse();

  const empty = (
    <p className="empty-state" data-testid="tx-page-empty">
      {q || picked
        ? "Nothing matches."
        : span === "month"
          ? `No transactions in ${monthLabel(month)} yet.`
          : "No transactions yet."}{" "}
      {narrow ? "Tap" : "Click"} ＋ Transaction to add one.
    </p>
  );

  return (
    <div
      className={`view tx-page ${narrow ? "" : "is-wide txl-page"}`}
      data-testid="tx-page"
    >
      {narrow ? (
        <>
      <header className="view-header">
        <h1>Transactions</h1>
      </header>
      <div className="phone-line">
        <p className="view-subtitle">
          {formatMoney(moneyOut)} out · {formatMoney(moneyIn)} in
        </p>
        <button
          type="button"
          className="text-button"
          onClick={() => setImporting(true)}
        >
          Import bank file
        </button>
      </div>

      {narrow && settings.moneySource !== "app" && (
        <p className="field-hint tx-sheet-note" data-testid="tx-sheet-note">
          Money still comes from your spreadsheet (Settings → Money). What you
          add here is kept alongside it, so it isn&apos;t lost when the
          spreadsheet is read again.
        </p>
      )}
        </>
      ) : (
        <header className="page-head txl-head">
          <div className="txl-head-text">
            <PageEyebrow className="txl-eyebrow" section="Wealth" page="Transactions" />
            {sortDesk ? <h1>Sort by category</h1> : <h1 data-testid="tx-headline">
              {span === "month"
                ? fromDateKey(`${month}-01`).toLocaleDateString(undefined, {
                    month: "long",
                  })
                : "All time"}
              : {formatMoney(headFlow.moneyOut, { whole: true })} out,{" "}
              {formatMoney(headFlow.moneyIn, { whole: true })} in
            </h1>}
          </div>
          {sortDesk ? (
            <button
              type="button"
              className="button button-ghost button-small"
              onClick={() => setSorting(false)}
            >
              <ArrowIcon dir="left" size={14} /> All transactions
            </button>
          ) : (
          <div className="page-tools txl-head-right">
            <div className="bd-month">
              <button
                type="button"
                className="bd-month-step"
                aria-label="Previous month"
                disabled={span !== "month"}
                onClick={() => setMonth((m) => addMonths(m, -1))}
              >
                ‹
              </button>
              <select
                className="desk-month"
                aria-label="Show month"
                value={span === "all" ? "all" : month}
                onChange={(e) => {
                  if (e.target.value === "all") setSpan("all");
                  else {
                    setSpan("month");
                    setMonth(e.target.value);
                  }
                }}
              >
                {monthChoices.map((m) => (
                  <option key={m} value={m}>
                    {monthLabel(m)}
                  </option>
                ))}
                <option value="all">All time</option>
              </select>
              <button
                type="button"
                className="bd-month-step"
                aria-label="Next month"
                disabled={span !== "month"}
                onClick={() => setMonth((m) => addMonths(m, 1))}
              >
                ›
              </button>
            </div>
            <button
              type="button"
              className="button button-ghost button-small"
              onClick={() => setImporting(true)}
            >
              Import bank file
            </button>
            <button
              type="button"
              className="button button-primary button-small"
              onClick={() => setEditing("new")}
            >
              ＋ Transaction
            </button>
          </div>
          )}
        </header>
      )}
      {added && (
        <p className="tx-added" role="status">
          {added}
        </p>
      )}

      {!sortDesk && (fromBudget || (narrow && picked)) && (
        <div className="tx-from" data-testid="tx-from">
          {fromBudget && (
            <button
              type="button"
              className="text-button"
              onClick={() => onBackToBudget(span === "month" ? month : fromBudget.month)}
            >
              ‹ Back to Budget
            </button>
          )}
          {narrow && picked && (
            <button
              type="button"
              className="tx-from-pick"
              aria-label="Show every category"
              onClick={() => setPick({ category: "", account: "", type: "" })}
            >
              {[pick.category, pick.account, TYPE_LABELS[pick.type]].filter(Boolean).join(" · ")} ×
            </button>
          )}
        </div>
      )}
      {onlyShow && !sortDesk && (
        <p className="tx-added tx-only" role="status" data-testid="tx-only">
          <span>
            Showing the charges for <b>{onlyShow.title}</b>
          </span>
          <button type="button" className="text-button" onClick={onShowAll}>
            Show everything
          </button>
        </p>
      )}
      {narrow && (
        <ChargeAlerts
          alerts={
            onlyShow ? alerts.filter((a) => a.id === onlyShow.id) : alerts
          }
          actions={alertActions}
          openId={onlyShow?.id}
        />
      )}

      {sortDesk ? (
        <SortDesk
          budget={budget}
          today={today}
          fromSheet={settings.moneySource !== "app"}
          onSet={(id, category) => actions.edit(id, { category })}
          onClose={() => setSorting(false)}
        />
      ) : (
      <>
      <div className={narrow ? "tx-page-bar" : "txl-bar"}>
        {narrow && (
        <div className="look-pills" role="radiogroup" aria-label="Show">
          {[
            ["month", "Month"],
            ["all", "All"],
          ].map(([id, label]) => (
            <label
              key={id}
              className={`look-pill ${span === id ? "is-selected" : ""}`}
            >
              <input
                type="radio"
                name="tx-span"
                checked={span === id}
                onChange={() => setSpan(id)}
              />
              {label}
            </label>
          ))}
        </div>
        )}
        {narrow && span === "month" && (
          <div className="tx-month-nav">
            <button
              type="button"
              className="icon-button"
              aria-label="Previous month"
              onClick={() => setMonth((m) => addMonths(m, -1))}
            >
              ‹
            </button>
            <span>{monthLabel(month)}</span>
            <button
              type="button"
              className="icon-button"
              aria-label="Next month"
              onClick={() => setMonth((m) => addMonths(m, 1))}
            >
              ›
            </button>
          </div>
        )}
        <input
          type="search"
          className="tx-search"
          placeholder={narrow ? "Search" : "Search descriptions, amounts…"}
          aria-label="Search transactions"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {!narrow && (
          <div className="tx-filters tx-page-filters">
            <select
              aria-label="Category"
              value={pick.category}
              onChange={(e) =>
                setPick((p) => ({ ...p, category: e.target.value }))
              }
            >
              <option value="">All categories</option>
              {choices.category.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select
              aria-label="Account"
              value={pick.account}
              onChange={(e) =>
                setPick((p) => ({ ...p, account: e.target.value }))
              }
            >
              <option value="">All accounts</option>
              {choices.account.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
            <select
              aria-label="Type"
              value={pick.type}
              onChange={(e) => setPick((p) => ({ ...p, type: e.target.value }))}
            >
              <option value="">All types</option>
              {Object.entries(TYPE_LABELS).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
            {picked && (
              <button
                type="button"
                className="button button-ghost button-small"
                onClick={() => setPick({ category: "", account: "", type: "" })}
              >
                Clear filters
              </button>
            )}
          </div>
        )}
        {!narrow && unsorted > 0 && (
          <button
            type="button"
            className="txl-unsorted"
            onClick={() => setSorting(true)}
            data-testid="tx-unsorted"
          >
            {unsorted} {unsorted === 1 ? "needs" : "need"} a category · Sort{" "}
            {unsorted === 1 ? "it" : "them"}
          </button>
        )}
      </div>

      {narrow && unsorted > 0 && (
        <button
          type="button"
          className="tx-unsorted"
          onClick={() => setSorting(true)}
          data-testid="tx-unsorted"
        >
          <span>
            <b>{unsorted}</b> need a category
          </span>
          <span className="tx-unsorted-go">Sort them ›</span>
        </button>
      )}

      {!narrow && (
        <QuickAdd
          budget={budget}
          today={today}
          trips={trips}
          onAdd={(fields) => {
            actions.add(fields);
            setAdded(
              `Added ${formatMoney(fields.amount)}${fields.description.trim() ? ` at ${fields.description.trim()}` : ""}, ${dayLabel(fields.date)}.`,
            );
          }}
          onFull={(d) => (setDraft(d), setEditing("new"))}
        />
      )}

      {visibleDays.length === 0 ? (
        // Alerts look back 30 days, so a new month with nothing in it yet still has them (Step 258).
        narrow || alerts.length === 0 ? (
          empty
        ) : (
          <div className="txl-grid">
            {empty}
            <aside className="txl-side">
              <ChargeAlerts alerts={alerts} actions={alertActions} openId={onlyShow?.id} />
            </aside>
          </div>
        )
      ) : (
        <div className="tx-days">
          {!narrow && (
            <div className="txl-grid">
              <section
                className="txl-card"
                aria-label="Transactions by day"
                data-testid="tx-table"
              >
                {visibleDays.map((d) => (
                  <div key={d.date} className="txl-day" data-testid="tx-day">
                    <h2 className="txl-day-head">
                      <span>{dayLabel(d.date)}</span>
                      <span className={d.total > 0 ? "is-in" : ""}>
                        {signed(d.total)}
                      </span>
                    </h2>
                    <ul className="txl-list" data-of="transactions">
                      {d.items.map((t) => {
                        const sortMe =
                          !t.category && t.type !== "transfer" && t.amount < 0;
                        const name = t.description || t.category || "—";
                        const sub = [
                          t.type === "transfer"
                            ? t.category || "Transfer"
                            : t.category ||
                              (sortMe ? "— needs a category" : null),
                          isMoneyBack(t) && "money back",
                          t.notes,
                        ]
                          .filter(Boolean)
                          .join(" · ");
                        return (
                          <li key={t.id}>
                            <button
                              type="button"
                              className={`txl-row ${t.type === "transfer" ? "is-transfer" : ""} ${t.id === found?.id ? "is-found" : ""}`}
                              data-found={t.id === found?.id ? "" : undefined}
                              data-testid="tx-item"
                              aria-label={`Change ${t.description || t.category || "transaction"}`}
                              onClick={() => setEditing(t)}
                            >
                              <span
                                className={`txl-initial ${t.amount > 0 && t.type !== "transfer" ? "is-in" : ""}`}
                                aria-hidden="true"
                              >
                                {name.trim().charAt(0).toUpperCase() || "·"}
                              </span>
                              <span className="txl-text">
                                <span className="txl-name">{name}</span>
                                {sub && (
                                  <span
                                    className={`txl-sub ${sortMe ? "is-gold" : ""}`}
                                    title={sub}
                                  >
                                    {sub}
                                  </span>
                                )}
                              </span>
                              <span className="txl-account">
                                {t.toAccount
                                  ? `${t.account || "?"} → ${t.toAccount}`
                                  : t.account || ""}
                              </span>
                              <span
                                className={`txl-amount ${t.amount > 0 && t.type !== "transfer" ? "is-in" : ""}`}
                              >
                                {signed(t.amount)}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </section>
              <aside className="txl-side">
                <ChargeAlerts
                  alerts={alerts}
                  actions={alertActions}
                  openId={onlyShow?.id}
                />
                <section className="txl-panel" data-testid="tx-figures">
                  <h2>{span === "month" ? "This month" : "All time"}</h2>
                  <dl>
                    <div>
                      <dt>Money in</dt>
                      <dd className="is-in">+{formatMoney(figures.moneyIn)}</dd>
                    </div>
                    <div>
                      <dt>Spending</dt>
                      <dd>{formatMoney(-figures.spending)}</dd>
                    </div>
                    <div>
                      <dt>Money back</dt>
                      <dd className="is-in">+{formatMoney(figures.moneyBack)}</dd>
                    </div>
                    <div>
                      <dt>Bills</dt>
                      <dd>{formatMoney(-figures.bills)}</dd>
                    </div>
                    <div className="is-total">
                      <dt>Kept</dt>
                      <dd className={figures.kept < 0 ? "is-out" : "is-gold"}>
                        {formatMoney(figures.kept)}
                      </dd>
                    </div>
                  </dl>
                </section>
                {places.length > 0 && (
                  <section className="txl-panel" data-testid="tx-places">
                    <h2>Top places</h2>
                    <dl>
                      {places.map((pl) => (
                        <div key={pl.name}>
                          <dt>{pl.name}</dt>
                          <dd className="muted">
                            {formatMoney(pl.amount, { whole: true })}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </section>
                )}
              </aside>
            </div>
          )}
          {narrow &&
            visibleDays.map((d) => (
              <section key={d.date} className="tx-day" data-testid="tx-day">
                <h2 className="tx-day-head">
                  <span>{dayLabel(d.date)}</span>
                  <span className={d.total > 0 ? "is-in" : ""}>
                    {signed(d.total)}
                  </span>
                </h2>
                <ul className="tx-day-list">
                  {d.items.map((t) => (
                    <li key={t.id}>
                      <button
                        type="button"
                        className={`tx-item ${t.id === found?.id ? "is-found" : ""}`}
                        data-found={t.id === found?.id ? "" : undefined}
                        onClick={() => setEditing(t)}
                        data-testid="tx-item"
                      >
                        <span className="tx-item-text">
                          <span className="tx-item-name">
                            {t.description || t.category || "No description"}
                          </span>
                          <span
                            className={`tx-item-sub ${!t.category && t.type !== "transfer" && t.amount < 0 ? "is-gold" : ""}`}
                          >
                            {[
                              t.type === "transfer"
                                ? t.category || "Moved"
                                : t.category || "Needs a category",
                              isMoneyBack(t) && "Money back",
                              t.toAccount
                                ? `${t.account || "?"} → ${t.toAccount}`
                                : t.account,
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                        </span>
                        <span
                          className={`tx-item-amount ${t.amount > 0 ? "is-in" : ""}`}
                        >
                          {signed(t.amount)}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          {shown < list.length && (
            <button
              type="button"
              className="button button-ghost phone-wide-button"
              onClick={() => setLimit((l) => l + 100)}
            >
              Show more ({list.length - shown} left)
            </button>
          )}
        </div>
      )}
      </>
      )}

      {editing && (
        <TransactionForm
          start={draft}
          budget={budget}
          moreAccounts={moreAccounts}
          trips={trips}
          tx={editing === "new" ? null : editing}
          today={today}
          onClose={closeForm}
          onSave={(fields) => {
            if (editing === "new") actions.add(fields);
            else actions.edit(editing.id, fields);
            closeForm();
          }}
          onDelete={() => {
            actions.remove(editing.id);
            closeForm();
          }}
        />
      )}
      {sorting && narrow && (
        <SortSheet
          budget={budget}
          today={today}
          onSet={(id, category) => actions.edit(id, { category })}
          onClose={() => setSorting(false)}
        />
      )}
      {importing && (
        <BankImport
          budget={budget}
          onClose={() => setImporting(false)}
          onAdd={(plan, key, layout) => {
            const added = plan.fresh.length;
            const linked = plan.links.length;
            actions.addBank(plan, key, layout);
            setImporting(false);
            setSpan("all");
            setAdded(
              `Added ${added} ${added === 1 ? "transaction" : "transactions"} from ${layout.name || "your bank file"}.${linked ? ` Linked ${linked} bill ${linked === 1 ? "payment" : "payments"}.` : ""}`,
            );
          }}
        />
      )}
    </div>
  );
}
