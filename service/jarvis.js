// JARVIS's two addresses in the planner's service (Step 274). Set-up steps: JARVIS-SETUP.md.
//
//   POST /jarvis/ask    passes one question on to Claude, and gives back its answer
//   POST /jarvis/speak  turns one sentence into sound, in the Draco voice
//
// Both need the planner's pass, like reminders do. What's asked and said is never stored or logged here: only how
// many questions there were today is counted, so that nothing gone wrong can keep asking all day.
//
// Settings in Cloudflare:
//   ANTHROPIC_API_KEY  a secret: your own key for Claude. The planner never sees it
//   AI                 a Workers AI binding, for the voice
//
// Claude is asked with plain requests instead of its own library, which would make the file that's pasted into
// Cloudflare several times as long. What may be asked is fixed here: the model, how long an answer can be, and only
// tools the planner runs itself, so nobody could use the key for anything bigger.

const CLAUDE = 'https://api.anthropic.com/v1/messages'
const MODEL = 'claude-haiku-5-5'
const LONGEST_ANSWER = 2000 // tokens, thinking included
const MOST_A_DAY = 300
const PATIENCE_MS = 60_000
const VOICE = '@cf/deepgram/aura-2-en'
const SPEAKER = 'draco'
const LONGEST_SENTENCE = 1200 // letters

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

/** Only what Claude needs of the question, or null when it isn't one. */
export function readQuestion({ system, tools, messages }) {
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
    model: MODEL,
    max_tokens: LONGEST_ANSWER,
    output_config: { effort: 'low' },
    cache_control: { type: 'ephemeral' }, // the same rules and tools go along every time: that part is then cheaper
    system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
    tools: tools.map(({ name, description, input_schema }) => ({ name, description, input_schema })),
    messages: messages.map(({ role, content }) => ({ role, content })),
  }
}

/** Why Claude said no, in the planner's words. */
export function whyNot(status, message = '') {
  if (/usage limits/i.test(message)) return 'spend-limit'
  if (status === 402 || /credit balance/i.test(message)) return 'no-credit'
  if (status === 401 || status === 403) return 'wrong-key'
  if (status === 429 || status >= 500) return 'claude-busy'
  return 'claude-problem'
}

/** Counts today's questions (the day starts at midnight UTC, like Cloudflare's own limits). False when that's enough for one day. */
async function countOne(kv, now) {
  if (!kv) return true
  const today = now.toISOString().slice(0, 10)
  const was = await kv.get('asked', 'json')
  const n = was?.day === today ? was.n : 0
  if (n >= MOST_A_DAY) return false
  await kv.put('asked', JSON.stringify({ day: today, n: n + 1 })).catch(() => {}) // too many at once: this one isn't counted
  return true
}

/** `Refused` and `letIn(pass)` come from worker.js. */
export async function ask(body, env, fetcher, { Refused, letIn }) {
  await letIn(body.pass)
  if (!env.ANTHROPIC_API_KEY) throw new Refused(503, 'no-key')
  const question = readQuestion(body)
  if (!question) throw new Refused(400, 'bad-request')
  if (!(await countOne(env.REMINDERS, new Date()))) throw new Refused(429, 'enough-today')
  let res
  try {
    res = await fetcher(CLAUDE, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY.trim(), 'anthropic-version': '2026-10-21' },
      body: JSON.stringify(question),
      signal: AbortSignal.timeout(PATIENCE_MS),
    })
  } catch {
    throw new Refused(502, 'claude-busy')
  }
  const answer = await res.json().catch(() => null)
  if (!res.ok || !Array.isArray(answer?.content)) throw new Refused(502, whyNot(res.ok ? 500 : res.status, answer?.error?.message))
  return { content: answer.content, stop_reason: answer.stop_reason, usage: answer.usage }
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
export const jarvisStatus = (env) => ({ jarvis: env.ANTHROPIC_API_KEY ? 'ready' : 'no-key', voice: env.AI ? 'ready' : 'no-voice' })
