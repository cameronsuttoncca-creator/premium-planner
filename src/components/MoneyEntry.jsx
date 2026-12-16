// Entering money in the app (Step 102):
// - QA1 "keypad first": the add-a-transaction panel (type the amount, tap a category, save).
// - TL1 "Transactions page": every transaction by day, tap one to change it, and a gold
//   "need a category · Sort them" row.
// - IM1 "two-step import": pick a bank's downloaded file, check the columns, see what will be
//   added (already-in ones skipped, categories guessed), then add them all.
import { useMemo, useState } from "react";
import { fromDateKey } from "../lib/dates";
import { formatMoney } from "../lib/money";
import { monthOf, addMonths, TYPE_LABELS } from "../lib/budget";
import {
  KINDS,
  accountChoices,
  pairOf,
  flowTotals,
  isMoneyBack,
  TRANSFER_KINDS,
  byDay,
  categoryChoices,
  guessBankColumns,
  guessCategory,
  headerKey,
  needsCategory,
  planBankImport,
  readBankRows,
  pressKey,
  readCsv,
} from "../lib/transactions";
import { useNarrowScreen } from "../hooks/useNarrowScreen";
import { Modal } from "./Modal";
import { findRule, pastMatches } from "../lib/storeRules";
import { tripOf } from "../lib/tripSpending";

const monthLabel = (month) =>
  fromDateKey(`${month}-01`).toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
  });
const dayLabel = (key) =>
  fromDateKey(key).toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
const signed = (n) => (n > 0 ? `+${formatMoney(n)}` : formatMoney(n));

// ---------- QA1: the keypad panel ----------

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "⌫"];

export function TransactionForm({
  budget,
  tx = null,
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
  const [trip, setTrip] = useState(() => (tx ? (tripOf(trips, tx)?.id ?? "") : ""));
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
  const [amount, setAmount] = useState(tx ? String(Math.abs(tx.amount)) : "");
  const [back, setBack] = useState(
    tx ? isMoneyBack(tx) || (tx.type === "transfer" && tx.amount > 0) : false,
  );
  const [description, setDescription] = useState(
    tx?.pairId && /^Transfer (to|from) /.test(tx.description ?? "")
      ? ""
      : (tx?.description ?? ""),
  );
  const [category, setCategory] = useState(tx?.category ?? "");
  const [account, setAccount] = useState(tx?.account ?? accounts[0] ?? "");
  const [date, setDate] = useState(tx?.date ?? today);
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
  const [sure, setSure] = useState(false);
  const value = Number(amount) || 0;
  const choices = categoryChoices(budget, type, today);

  // Typing a place used before fills its category (and account) if they're still empty.
  const guess = () => {
    // Step 127: a store rule comes first, then the last time you used the place.
    const g =
      findRule(budget.storeRules, description) ??
      guessCategory(budget.transactions, description);
    if (!g) return;
    if (!category && type !== "transfer") setCategory(g.category);
    if (!account && g.account) setAccount(g.account);
  };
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
        setCategory("");
      setType(k);
      setBack(k === "transfer" ? back && type === "transfer" : false);
    }
  };
  const quick = choices.slice(0, 4);
  if (
    category &&
    !quick.some((c) => c.toLowerCase() === category.toLowerCase()) &&
    quick.length
  )
    quick[quick.length - 1] = category;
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
      title={tx ? "Change transaction" : "Add a transaction"}
      onClose={onClose}
      labelledBy="tx-form-title"
      width={480}
    >
      <form className="txf is-tf1" onSubmit={save} data-testid="tx-form">
        <div className="txf-kinds4" role="radiogroup" aria-label="Kind">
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
        </div>

        {narrow ? (
          <p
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
        <p className="txf-hint1">{hint || "\u00a0"}</p>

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
          <div className="txf-field">
            <label>
              <span>Category</span>
              <select
                aria-label="Category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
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
            {quick.length > 0 && (
              <div className="txf-quick" role="group" aria-label="Most used">
                {quick.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className={category === c ? "is-on" : ""}
                    aria-pressed={category === c}
                    onClick={() => setCategory(category === c ? "" : c)}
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
                onChange={(e) => setAccount(e.target.value)}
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
          <label className="txf-field">
            <span>Date</span>
            <input
              type="date"
              value={date}
              onChange={(e) => e.target.value && setDate(e.target.value)}
            />
          </label>
        </div>
        {type === "expense" && tripChoices.length > 0 && (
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
        {showMore ? (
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

// ---------- Step 127: store rules ----------

function RuleRow({ rule, budget, choices, accounts, actions }) {
  const [match, setMatch] = useState(rule?.match ?? "");
  const [name, setName] = useState(rule?.name ?? "");
  const [category, setCategory] = useState(rule?.category ?? "");
  const [account, setAccount] = useState(rule?.account ?? "");
  const isNew = !rule;
  const changed =
    isNew ||
    match !== rule.match ||
    name !== rule.name ||
    category !== rule.category ||
    account !== rule.account;
  const past = rule ? pastMatches(budget.transactions, rule).length : 0;
  const save = (e) => {
    e.preventDefault();
    if (!match.trim() || !category) return;
    actions.saveRule({ id: rule?.id, match, name, category, account });
    if (isNew) {
      setMatch("");
      setName("");
      setCategory("");
      setAccount("");
    }
  };
  const label = rule ? `"${rule.match}"` : "the new rule";
  return (
    <form
      className="rule-row"
      onSubmit={save}
      data-testid={isNew ? "rule-new" : "rule-row"}
    >
      <label className="field">
        <span className="field-label">Place starts with</span>
        <input
          value={match}
          onChange={(e) => setMatch(e.target.value)}
          placeholder="kroger"
          aria-label={`Place starts with, ${label}`}
        />
      </label>
      <label className="field">
        <span className="field-label">Show as</span>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="As the bank writes it"
          aria-label={`Show as, ${label}`}
        />
      </label>
      <label className="field">
        <span className="field-label">Category</span>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          aria-label={`Category, ${label}`}
        >
          <option value="">Choose…</option>
          {[...new Set([...choices, category].filter(Boolean))].map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      <label className="field">
        <span className="field-label">Account</span>
        <input
          value={account}
          onChange={(e) => setAccount(e.target.value)}
          list="rule-accounts"
          placeholder="Any"
          aria-label={`Account, ${label}`}
        />
      </label>
      <div className="rule-actions">
        {changed && (
          <button
            type="submit"
            className="button button-primary button-small"
            disabled={!match.trim() || !category}
          >
            {isNew ? "Add rule" : "Save"}
          </button>
        )}
        {!isNew && !changed && past > 0 && (
          <button
            type="button"
            className="button button-ghost button-small"
            onClick={() => actions.applyRule(rule.id)}
          >
            Apply to {past} past
          </button>
        )}
        {!isNew && (
          <button
            type="button"
            className="icon-button small danger"
            onClick={() => actions.deleteRule(rule.id)}
            aria-label={`Delete rule ${label}`}
          >
            ✕
          </button>
        )}
      </div>
      <datalist id="rule-accounts">
        {accounts.map((a) => (
          <option key={a} value={a} />
        ))}
      </datalist>
    </form>
  );
}

function StoreRules({ budget, today, moreAccounts, actions, onClose }) {
  const [q, setQ] = useState("");
  const rules = [...(budget.storeRules ?? [])].sort((a, b) =>
    a.match.localeCompare(b.match),
  );
  const shown = rules.filter(
    (r) =>
      !q.trim() ||
      [r.match, r.name, r.category, r.account].some((v) =>
        v.toLowerCase().includes(q.trim().toLowerCase()),
      ),
  );
  const choices = categoryChoices(budget, "expense", today);
  const accounts = [
    ...new Set(
      [...budget.transactions.map((t) => t.account), ...moreAccounts].filter(
        Boolean,
      ),
    ),
  ].sort();
  return (
    <Modal
      title="Store rules"
      onClose={onClose}
      labelledBy="tx-rules-title"
      width={760}
    >
      <p className="field-hint">
        When you give a place a category, it&apos;s remembered here and filled
        in next time, including on bank imports. &quot;Show as&quot; tidies a
        messy bank name.
      </p>
      <RuleRow
        budget={budget}
        choices={choices}
        accounts={accounts}
        actions={actions}
      />
      {rules.length > 8 && (
        <input
          className="rule-search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Find a rule"
          aria-label="Find a rule"
        />
      )}
      {rules.length > 0 && (
        <div className="rule-head" aria-hidden="true">
          <span>Place starts with</span>
          <span>Show as</span>
          <span>Category</span>
          <span>Account</span>
          <span />
        </div>
      )}
      <div className="rule-list" data-testid="rule-list">
        {shown.map((r) => (
          <RuleRow
            key={`${r.id}|${r.match}|${r.name}|${r.category}|${r.account}`}
            rule={r}
            budget={budget}
            choices={choices}
            accounts={accounts}
            actions={actions}
          />
        ))}
        {!rules.length && (
          <p className="field-hint">
            No rules yet. They appear as you add spending with a category.
          </p>
        )}
      </div>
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
    () => (read ? planBankImport(budget, read.transactions) : null),
    [budget, read],
  );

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
            <button
              type="button"
              className="button button-primary phone-wide-button"
              disabled={plan.fresh.length === 0}
              onClick={() =>
                onAdd(plan.fresh, file.key, {
                  ...map,
                  name: layout.name.trim(),
                  account: layout.account.trim(),
                  flip: layout.flip,
                })
              }
            >
              {plan.fresh.length
                ? `Add ${plan.fresh.length} ${plan.fresh.length === 1 ? "transaction" : "transactions"}`
                : "Nothing new to add"}
            </button>
          </section>
        )}
      </div>
    </Modal>
  );
}

// ---------- TL1: the Transactions page ----------

export function TransactionsView({
  budget,
  settings,
  today,
  actions,
  startAdding = false,
  moreAccounts = [],
  trips = [],
}) {
  const narrow = useNarrowScreen();
  const [span, setSpan] = useState("month");
  const [month, setMonth] = useState(monthOf(today));
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState(startAdding ? "new" : null); // null, 'new' or a transaction
  const [sorting, setSorting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [rules, setRules] = useState(false);
  const [added, setAdded] = useState("");
  const [limit, setLimit] = useState(60);
  // Step 108.4: Category, Account and Type filters, as on the Budget page's Transactions tab (computer).
  const [pick, setPick] = useState({ category: "", account: "", type: "" });

  const q = query.trim().toLowerCase();
  const inSpan = budget.transactions.filter(
    (t) => span === "all" || monthOf(t.date) === month,
  );
  const sorted = (values) =>
    [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const choices = {
    category: sorted(inSpan.map((t) => t.category)),
    account: sorted(inSpan.map((t) => t.account)),
  };
  const picked = !narrow && (pick.category || pick.account || pick.type);
  const list = inSpan.filter(
    (t) =>
      (!q ||
        [t.description, t.category, t.account, t.notes].some((v) =>
          (v ?? "").toLowerCase().includes(q),
        )) &&
      (narrow ||
        ((!pick.category || t.category === pick.category) &&
          (!pick.account || t.account === pick.account) &&
          (!pick.type || t.type === pick.type))),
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

  return (
    <div className="view tx-page" data-testid="tx-page">
      <header className="view-header tx-page-head">
        <div>
          <h1>Transactions</h1>
          <p className="view-subtitle">
            {span === "month" ? monthLabel(month) : "Everything"} ·{" "}
            {formatMoney(moneyOut)} out · {formatMoney(moneyIn)} in
          </p>
        </div>
        <div className="tx-page-buttons">
          <button
            type="button"
            className="button button-ghost"
            onClick={() => setImporting(true)}
          >
            Import bank file
          </button>
          <button
            type="button"
            className="button button-ghost"
            onClick={() => setRules(true)}
          >
            Store rules
          </button>
          <button
            type="button"
            className="button button-primary"
            onClick={() => setEditing("new")}
          >
            ＋ Add
          </button>
        </div>
      </header>

      {settings.moneySource !== "app" && (
        <p className="field-hint tx-sheet-note" data-testid="tx-sheet-note">
          Money still comes from your spreadsheet (Settings → Money). What you
          add here is kept alongside it, so it isn&apos;t lost when the
          spreadsheet is read again.
        </p>
      )}
      {added && (
        <p className="tx-added" role="status">
          {added}
        </p>
      )}

      <div className="tx-page-bar">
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
        {span === "month" && (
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
          placeholder="Search"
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
      </div>

      {unsorted > 0 && (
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

      {visibleDays.length === 0 ? (
        <p className="empty-state" data-testid="tx-page-empty">
          {q || picked
            ? "Nothing matches."
            : span === "month"
              ? `No transactions in ${monthLabel(month)} yet.`
              : "No transactions yet."}{" "}
          Tap ＋ Add to add one.
        </p>
      ) : (
        <div className="tx-days">
          {!narrow && (
            <div className="bill-table-wrap tx-card">
              <table
                className="bill-table tx-table tx-page-table"
                data-testid="tx-table"
              >
                <thead>
                  <tr>
                    <th scope="col">Description</th>
                    <th scope="col">Category</th>
                    <th scope="col">Account</th>
                    <th scope="col">Type</th>
                    <th scope="col" className="num">
                      Amount
                    </th>
                  </tr>
                </thead>
                {visibleDays.map((d) => (
                  <tbody key={d.date} data-testid="tx-day">
                    <tr className="tx-day-row">
                      <th scope="colgroup" colSpan={4}>
                        {dayLabel(d.date)}
                      </th>
                      <td className={`num ${d.total > 0 ? "is-in" : ""}`}>
                        {signed(d.total)}
                      </td>
                    </tr>
                    {d.items.map((t) => {
                      const open = () => setEditing(t);
                      const sortMe =
                        !t.category && t.type !== "transfer" && t.amount < 0;
                      return (
                        <tr
                          key={t.id}
                          className="tx-click-row"
                          data-testid="tx-item"
                          tabIndex={0}
                          aria-label={`Change ${t.description || t.category || "transaction"}`}
                          onClick={open}
                          onKeyDown={(e) =>
                            (e.key === "Enter" || e.key === " ") &&
                            (e.preventDefault(), open())
                          }
                        >
                          <td className="tx-desc-cell">
                            <span className="tx-desc">
                              {t.description || "—"}
                            </span>
                            {t.notes && (
                              <span className="tx-notes">{t.notes}</span>
                            )}
                          </td>
                          <td className={`tx-wrap ${sortMe ? "is-gold" : ""}`}>
                            {t.type === "transfer"
                              ? t.category || "Moved"
                              : t.category ||
                                (sortMe ? "Needs a category" : "—")}
                            {isMoneyBack(t) && (
                              <span className="tx-notes">Money back</span>
                            )}
                          </td>
                          <td className="tx-wrap muted">
                            {t.toAccount
                              ? `${t.account || "?"} → ${t.toAccount}`
                              : t.account || "—"}
                          </td>
                          <td>
                            <span className={`tx-type tx-type-${t.type}`}>
                              {TYPE_LABELS[t.type]}
                            </span>
                          </td>
                          <td className="num">
                            <span
                              className={`tx-amount ${t.amount > 0 ? "is-in" : ""}`}
                            >
                              {signed(t.amount)}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                ))}
              </table>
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
                        className="tx-item"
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
      {!narrow && (
        <p className="field-hint">
          Click a transaction to change or delete it. Money in shows with a +.
        </p>
      )}

      {editing && (
        <TransactionForm
          budget={budget}
          moreAccounts={moreAccounts}
          trips={trips}
          tx={editing === "new" ? null : editing}
          today={today}
          onClose={() => setEditing(null)}
          onSave={(fields) => {
            if (editing === "new") actions.add(fields);
            else actions.edit(editing.id, fields);
            setEditing(null);
          }}
          onDelete={() => {
            actions.remove(editing.id);
            setEditing(null);
          }}
        />
      )}
      {sorting && (
        <SortSheet
          budget={budget}
          today={today}
          onSet={(id, category) => actions.edit(id, { category })}
          onClose={() => setSorting(false)}
        />
      )}
      {rules && (
        <StoreRules
          budget={budget}
          today={today}
          moreAccounts={moreAccounts}
          actions={actions}
          onClose={() => setRules(false)}
        />
      )}
      {importing && (
        <BankImport
          budget={budget}
          onClose={() => setImporting(false)}
          onAdd={(fresh, key, layout) => {
            actions.addBank(fresh, key, layout);
            setImporting(false);
            setSpan("all");
            setAdded(
              `Added ${fresh.length} ${fresh.length === 1 ? "transaction" : "transactions"} from ${layout.name || "your bank file"}.`,
            );
          }}
        />
      )}
    </div>
  );
}
