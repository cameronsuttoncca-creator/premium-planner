// The sync file in Google Drive. Run with: npm test

import { afterEach, describe, expect, it, vi } from 'vitest'
import { writeFile } from './drive'

afterEach(() => vi.unstubAllGlobals())
const pretendGoogle = () => {
  const fetch = vi.fn(async () => new Response(JSON.stringify({ id: 'f', modifiedTime: 'm' }), { status: 200 }))
  vi.stubGlobal('fetch', fetch)
  return fetch
}

describe('writing the sync file (Step 179)', () => {
  it('makes and fills a new file in one request', async () => {
    const fetch = pretendGoogle()
    expect(await writeFile('t', null, '{"a":1}')).toEqual({ id: 'f', modifiedTime: 'm' })
    expect(fetch).toHaveBeenCalledTimes(1)
    const [url, { method, body }] = fetch.mock.calls[0]
    expect(method).toBe('POST')
    expect(url).toContain('uploadType=multipart')
    expect(body).toContain('"parents":["appDataFolder"]')
    expect(body).toContain('{"a":1}')
  })
  it('updates a file that exists', async () => {
    const fetch = pretendGoogle()
    await writeFile('t', 'f', '{"a":1}')
    const [url, { method, body }] = fetch.mock.calls[0]
    expect([method, body]).toEqual(['PATCH', '{"a":1}'])
    expect(url).toContain('/files/f?uploadType=media')
  })
})
