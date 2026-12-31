// Big files that only some devices need, kept on the device once they're downloaded (Steps 273 and 291).

/** Read a file from the copy kept on the device, or fetch it once and keep it. */
async function read(cache, url) {
  const kept = await cache?.match(url)
  if (kept) return new Uint8Array(await kept.arrayBuffer())
  const got = await fetch(url)
  if (!got.ok) throw new Error(`${got.status} for ${url}`)
  await cache?.put(url, got.clone()).catch(() => {})
  return new Uint8Array(await got.arrayBuffer())
}

/** The files at these addresses, in order. What an older version of the app kept is thrown away. */
export async function readKept(name, addresses) {
  const files = addresses.map((f) => new URL(f, self.location.href).href)
  const cache = await self.caches?.open(name).catch(() => null)
  const out = await Promise.all(files.map((f) => read(cache, f)))
  for (const old of (await cache?.keys()) ?? []) if (!files.includes(old.url)) await cache.delete(old)
  return out
}
