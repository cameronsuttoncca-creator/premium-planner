// The planner's service with the connector for Claude in it (Step 266): what runs on Cloudflare Workers.
// `npm run service:build` puts this file and everything it uses into service/paste-into-cloudflare.js.
// Set-up steps: service/SETUP.md.
//
// They share one Worker because both need the same two secrets, and Google lets an app have only two at a time
// and shows each just once. The connector answers its own addresses; everything else goes to service/worker.js
// exactly as before.

import service from '../service/worker'
import { GOOGLE_CLIENT_ID } from '../src/lib/googleApi'
import { driveStore } from './driveStore'
import { handle, isForConnector } from './server'

const VERSION = 5 // shown on the status page, to see which code is in place

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url)
    if (isForConnector(pathname)) {
      // Only these settings are passed on, so what's meant for trying things out can't be switched on there.
      // The same Google app as the planner itself: another one would get its own, empty hidden folder.
      return handle(request, { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET: env.GOOGLE_CLIENT_SECRET, ALLOWED_EMAIL: env.ALLOWED_EMAIL }, { storeFor: driveStore })
    }
    const res = await service.fetch(request, env)
    if (request.method !== 'GET' || pathname !== '/') return res
    const status = await res.json()
    return new Response(JSON.stringify({ ...status, version: VERSION, claude: status.ready ? 'ready' : 'not-set-up' }), res)
  },
  scheduled: service.scheduled,
}
