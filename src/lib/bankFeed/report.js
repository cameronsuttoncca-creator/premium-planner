// Reads what SimpleFIN sends (https://www.simplefin.org/protocol.html) into plain rows for feed.js.
// Asking for it is the service's job (bankfeed/simplefin.js), because the address it asks is a secret.

const DAY = 86400

/** A moment (seconds) as a day where you live. Banks that only know the day send midnight in Greenwich: that day is kept. */
export function dayOf(seconds, zone) {
  if (!Number.isFinite(seconds) || seconds <= 0) return null
  const at = new Date(seconds * 1000)
  return seconds % DAY === 0 ? at.toISOString().slice(0, 10) : new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at)
}

/** Amounts come as text ("-12.34"). Anything else is refused, not guessed. */
const money = (v) => (/^[-+]?\d+(\.\d+)?$/.test(String(v ?? '').trim()) ? Math.round(Number(v) * 100) / 100 : null)
/** The same connection is sometimes written with "MX-" before it and sometimes without. */
const sameConnection = (a, b) => String(a).replace(/^MX-/, '') === String(b).replace(/^MX-/, '')
const text = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '')

/**
 * One report: {
 *   accounts  [{ id, name, bank, balance, on }],
 *   rows      [{ bankAccount, bankId, date, description, amount, pending }] (money out is negative),
 *   reached   the accounts whose bank answered,
 *   problems  what to tell you, in the service's words,
 *   unsure    a bank failed, but which one isn't clear,
 *   skipped   rows that made no sense
 * }
 */
export function readReport(json, { zone, today }) {
  const connections = new Map((json?.connections ?? []).map((c) => [c.conn_id, c]))
  const errors = (json?.errlist ?? []).filter((e) => e && typeof e === 'object')
  const problems = [...new Set([...errors.map((e) => text(e.msg, 300)), ...(json?.errors ?? []).map((e) => text(e, 300))])].filter(Boolean)
  const about = (e, a) => (e.account_id ? e.account_id === a.id : e.conn_id && sameConnection(e.conn_id, a.conn_id))
  const accounts = []
  const rows = []
  const reached = []
  let skipped = 0
  for (const a of json?.accounts ?? []) {
    if (!a || typeof a.id !== 'string' || !a.id) continue
    if (a.currency && a.currency !== 'USD') {
      problems.push(`${text(a.name, 80)} isn't in US dollars, so it was left out.`)
      continue
    }
    const bank = text(connections.get(a.conn_id)?.name ?? a.org?.name ?? a.org?.domain, 80)
    accounts.push({ id: a.id, name: text(a.name, 80), bank, balance: money(a.balance), on: dayOf(a['balance-date'], zone) })
    const broken = errors.some((e) => about(e, a))
    // The older form names no account. A broken bank then shows by the bank's name in the message.
    const named = !json.errlist && bank && problems.some((p) => p.toLowerCase().includes(bank.toLowerCase()))
    if (!broken && !named) reached.push(a.id)
    for (const t of a.transactions ?? []) {
      const pending = t?.pending === true || t?.posted === 0
      const amount = money(t?.amount)
      const date = dayOf(t?.transacted_at, zone) ?? dayOf(t?.posted, zone) ?? (pending ? today : null)
      if (typeof t?.id !== 'string' || !t.id || amount === null || !date) {
        skipped++
        continue
      }
      // A number is only sure to be one of a kind within its account.
      rows.push({ bankAccount: a.id, bankId: `${a.id}/${t.id}`, date, description: text(t.description, 120) || text(t.payee, 120) || 'No description', amount, pending })
    }
  }
  const failed = errors.filter((e) => /^(con|act)\./.test(e.code ?? ''))
  const unsure = failed.some((e) => !(json.accounts ?? []).some((a) => about(e, a)))
  return { accounts, rows, reached, problems, skipped, unsure }
}
