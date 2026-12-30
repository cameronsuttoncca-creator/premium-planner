// Runs the connector on this computer only, with a made-up planner and a pretend Google, to try it out.
// Started by try.mjs. Nothing is saved: stopping it forgets everything.

import { Buffer } from 'node:buffer'
import { createServer } from 'node:http'
import { env as settings } from 'node:process'
import { madeUpPlanner } from './madeUp'
import { applyNotes, makeWindow } from '../src/lib/claudeNotes'
import { handle } from './server'
import { todayIn } from './tools'

const PORT = Number(settings.PORT) || 4320
const AT = `http://localhost:${PORT}`
const ZONE = 'America/Chicago'
const today = () => todayIn(ZONE, new Date())
const env = { GOOGLE_CLIENT_ID: 'made-up', GOOGLE_CLIENT_SECRET: crypto.randomUUID(), ALLOWED_EMAIL: 'made-up@example.com', ALLOW_THIS_COMPUTER: 'yes', GOOGLE_PAGE: `${AT}/pretend-google` }

let planner = madeUpPlanner(today())
let notes = []
const store = {
  readWindow: async () => makeWindow(planner, { today: today(), zone: ZONE }),
  readNotes: async () => notes,
  addNote: async (note) => void (notes = [...notes, note]),
}
const pretendGoogle = async () => Response.json({ access_token: 'made-up', refresh_token: 'made-up', scope: 'https://www.googleapis.com/auth/drive.appdata', id_token: `x.${btoa(JSON.stringify({ aud: 'made-up', email: 'made-up@example.com', email_verified: true }))}.x` })

async function reply(request) {
  const url = new URL(request.url)
  if (url.pathname === '/pretend-google') return Response.redirect(`${url.searchParams.get('redirect_uri')}?${new URLSearchParams({ code: 'made-up', state: url.searchParams.get('state') })}`, 303)
  // Stands in for opening the planner: it makes the waiting changes and shows what it now holds.
  if (url.pathname === '/pretend-planner') {
    if (request.method === 'POST') [planner, notes] = [applyNotes(planner, notes), []]
    return Response.json({ waiting: notes, tasks: planner.tasks, events: planner.calendar.events, fromClaude: planner.fromClaude })
  }
  return handle(request, env, { storeFor: async () => store, fetcher: pretendGoogle })
}

createServer(async (req, res) => {
  const chunks = []
  for await (const c of req) chunks.push(c)
  const answer = await reply(new Request(AT + req.url, { method: req.method, headers: req.headers, ...(chunks.length ? { body: Buffer.concat(chunks) } : {}) }))
  res.writeHead(answer.status, Object.fromEntries(answer.headers))
  res.end(Buffer.from(await answer.arrayBuffer()))
}).listen(PORT, '127.0.0.1', () => console.log(`Trying the connector at ${AT}/mcp (made-up data)`))
