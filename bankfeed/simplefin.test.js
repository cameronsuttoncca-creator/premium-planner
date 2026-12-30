// Asking SimpleFIN, with a pretend one. Run with: npm test

import { expect, it } from 'vitest'
import { bankSays, ZONE } from '../src/lib/bankFeed/madeUpBank'
import { claim, getReport } from './simplefin'

const at = { zone: ZONE, today: '2027-03-09' }

it('swaps a token once and asks with the secret in a header, not in the address', async () => {
  const asked = []
  const fetcher = async (url, init) => (asked.push([url, init]), url.includes('claim') ? new Response('https://me:pass@beta-bridge.simplefin.org/simplefin') : Response.json(bankSays(1)))
  const access = await claim(btoa('https://beta-bridge.simplefin.org/simplefin/claim/abc'), fetcher)
  const r = await getReport(access, { ...at, fetcher })
  expect(r.rows).toHaveLength(3)
  expect(r.since).toBe('2027-02-08')
  expect(asked[1][0]).toMatch(/^https:\/\/beta-bridge\.simplefin\.org\/simplefin\/accounts\?version=2&pending=1&start-date=\d+$/)
  expect(asked[1][1].headers.authorization).toBe(`Basic ${btoa('me:pass')}`)
  for (const bad of ['nonsense!', btoa('https://simplefin.org.evil.test/x'), btoa('http://beta-bridge.simplefin.org/x')]) await expect(claim(bad, fetcher)).rejects.toThrow('SimpleFIN address')
  for (const [status, says] of [[403, 'new setup token'], [402, 'needs paying'], [500, '500']]) await expect(getReport(access, { ...at, fetcher: async () => new Response('', { status }) })).rejects.toThrow(says)
})
