// JARVIS's two addresses in the planner's service (Step 274). Set-up steps: JARVIS-SETUP.md.
//
//   POST /jarvis/ask    passes one question on to Claude, and gives back its answer
//   POST /jarvis/speak  turns one sentence into sound, in the Draco voice
//   { warm: true } to the first only checks the pass, so the first question doesn't wait for that (Step 279)
//
// Both need the planner's pass, like reminders do. What's asked and said is never stored or logged here: only how
// many questions there were today is counted, so that nothing gone wrong can keep asking all day.
//
// Settings in Cloudflare:
//   ANTHROPIC_API_KEY  a secret: your own key for Claude. The planner never sees it
//   AI                 a Workers AI binding, for the voice
//
// Claude is asked with plain requests instead of its own library, which would make the file that's pasted into
// Cloudflare several times as long. What may be asked is fixed here: the two models, how long an answer can be, and only
// tools the planner runs itself, so nobody could use the key for anything bigger. The one tool that Claude's side runs
// is searching the web (Step 277), when the planner asks for it: each search costs a cent, so those are counted too.

const CLAUDE = 'https://api.anthropic.com/v1/messages'
/** Who can be asked (Step 281), and how long the answer can be, in tokens and thinking included. Haiku, unless the planner says otherwise. */
const MODELS = { haiku: { model: 'claude-haiku-5-5', max_tokens: 2000 }, sonnet: { model: 'claude-sonnet-5-6', max_tokens: 4000 } }
const MOST_A_DAY = 300
const MOST_SEARCHES = 60 // a day
const WEB = { type: 'web_search_20260318', name: 'web_search', max_uses: 2, allowed_callers: ['direct'] } // straight away, with no code run on the results
const PATIENCE_MS = 60_000
const VOICE = '@cf/deepgram/aura-2-en'
const SPEAKER = 'draco'
const LONGEST_SENTENCE = 1200 // letters

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

/** Only what Claude needs of the question, or null when it isn't one. */
export function readQuestion({ system, tools, messages, web, model }) {
  const fine =
    typeof system === 'string' &&
    Array.isArray(tools) &&
    tools.length <= 30 &&
    tools.every((t) => isObj(t) && typeof t.name === 'string' && typeof t.description === 'string' && isObj(t.input_schema)) &&
    Array.isArray(messages) &&
    messages.length > 0 &&
    messages.length <= 60 &&
    messages.every((m) => isObj(m) && ['user', 'assistant'].includes(m.role) && (typeof m.content === 'string' || Array.isArray(m.content)))
  if (!fine) return null
  return {
    ...(model === 'sonnet' ? MODELS.sonnet : MODELS.haiku),
    output_config: { effort: 'low' },
    cache_control: { type: 'ephemeral' }, // the same rules and tools go along every time: that part is then cheaper
    system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral', ttl: '1h' } }], // (for an hour: talking comes in bursts)
    tools: [...tools.map(({ name, description, input_schema }) => ({ name, description, input_schema })), ...(web === true ? [WEB] : [])],
    messages: messages.map(({ role, content }) => ({ role, content })),
  }
}

/** Why Claude said no, in the planner's words. */
export function whyNot(status, message = '') {
  if (/usage limits/i.test(message)) return 'spend-limit'
  if (status === 400 && /web search/i.test(message)) return 'no-web'
  if (status === 402 || /credit balance/i.test(message)) return 'no-credit'
  if (status === 401 || status === 403) return 'wrong-key'
  if (status === 429 || status >= 500) return 'claude-busy'
  return 'claude-problem'
}

const NONE = { n: 0, web: 0 }
/** What was asked today: { n, web }, questions and web searches. The day starts at midnight UTC, like Cloudflare's own limits. */
async function askedToday(kv, day) {
  const was = await kv?.get('asked', 'json')
  return was?.day === day ? { n: was.n, web: was.web ?? 0 } : NONE
}
const keep = (kv, day, { n, web }) => kv?.put('asked', JSON.stringify({ day, n, web })).catch(() => {}) // too many at once: this one isn't counted

/** Passes the answer on as it's written, and at the end tells how many web searches it took. */
function counting(tell) {
  const decoder = new TextDecoder()
  let end = '' // the counts are in the last piece but one
  return new TransformStream({
    transform(piece, out) {
      out.enqueue(piece)
      end = (end + decoder.decode(piece, { stream: true })).slice(-4000)
    },
    async flush() {
      const n = Number([...end.matchAll(/"web_search_requests":\s*(\d+)/g)].at(-1)?.[1] ?? 0)
      if (n > 0) await tell(n)
    },
  })
}

/**
 * `Refused` and `letIn(pass)` come from worker.js. With stream: true the answer comes as Claude writes it, as a
 * Response; otherwise all at once.
 */
export async function ask(body, env, fetcher, { Refused, letIn }) {
  await letIn(body.pass)
  if (body.warm === true) return {}
  if (!env.ANTHROPIC_API_KEY) throw new Refused(503, 'no-key')
  const question = readQuestion(body)
  if (!question) throw new Refused(400, 'bad-request')
  const day = new Date().toISOString().slice(0, 10)
  const was = await askedToday(env.REMINDERS, day)
  if (was.n >= MOST_A_DAY) throw new Refused(429, 'enough-today')
  const now = { n: was.n + 1, web: was.web }
  const counted = keep(env.REMINDERS, day, now) // at the same time as Claude is asked: it needn't wait for this
  const searched = (n) => keep(env.REMINDERS, day, { ...now, web: now.web + n })
  // Only at the start of a question: in the middle of one, Claude wants the same tools as before.
  if (now.web >= MOST_SEARCHES && typeof question.messages.at(-1).content === 'string') question.tools = question.tools.filter((t) => t !== WEB)
  let res
  try {
    if (body.stream === true) question.stream = true
    res = await fetcher(CLAUDE, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY.trim(), 'anthropic-version': '2026-10-21' },
      body: JSON.stringify(question),
      signal: AbortSignal.timeout(PATIENCE_MS),
    })
  } catch {
    throw new Refused(502, 'claude-busy')
  }
  await counted
  if (res.ok && res.body && /event-stream/.test(res.headers.get('content-type') ?? '')) return new Response(res.body.pipeThrough(counting(searched)), { headers: { 'content-type': 'text/event-stream' } })
  const answer = await res.json().catch(() => null)
  if (!res.ok || !Array.isArray(answer?.content)) throw new Refused(502, whyNot(res.ok ? 500 : res.status, answer?.error?.message))
  const searches = answer.usage?.server_tool_use?.web_search_requests
  if (searches > 0) await searched(searches)
  return { content: answer.content, stop_reason: answer.stop_reason, usage: answer.usage, model: answer.model }
}

/** The sentence as sound (MP3). */
export async function speak({ pass, text }, env, fetcher, { Refused, letIn }) {
  await letIn(pass)
  if (!env.AI) throw new Refused(503, 'no-voice')
  if (typeof text !== 'string' || !text.trim() || text.length > LONGEST_SENTENCE) throw new Refused(400, 'bad-request')
  try {
    const out = await env.AI.run(VOICE, { text, speaker: SPEAKER, encoding: 'mp3' })
    const sound = out instanceof Response ? out.body : typeof out?.audio === 'string' ? new Blob([Uint8Array.from(atob(out.audio), (c) => c.charCodeAt(0))]).stream() : out
    if (sound instanceof ReadableStream) return sound
    throw new Error('not a sound')
  } catch (e) {
    // 3036 is Cloudflare's number for "today's free part is used up".
    throw new Refused(502, /3036|daily free allocation/i.test(`${e?.code ?? ''} ${e?.message ?? e}`) ? 'voice-used-up' : 'voice-problem')
  }
}

/** For the status page. */
export const jarvisStatus = (env) => ({ jarvis: env.ANTHROPIC_API_KEY ? 'ready' : 'no-key', voice: env.AI ? 'ready' : 'no-voice', web: 'ready', models: Object.keys(MODELS) })
