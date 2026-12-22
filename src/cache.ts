import type { Checked } from './live.ts'
import type { Quote } from './prices.ts'
import type { Item } from './store.ts'

export type TimedCheck = Checked & { at: number }
type Records = {
  public: Extract<Quote, { state: 'ok' }> | { state: 'unknown'; at: number }
  live: TimedCheck
  wishlist: { at: number; items: Item[] }
}

const liveLifetime = 10 * 60 * 1000

export function fresh(kind: keyof Records, at: number, now = Date.now()) {
  if (!Number.isFinite(at) || at > now) return false
  if (kind === 'live') return now - at < liveLifetime
  return at >= new Date(now).setHours(0, 0, 0, 0)
}

export async function readCache<K extends keyof Records>(kind: K, id: string) {
  const key = kind + ':' + id
  const data = await chrome.storage.local.get(key).catch(() => undefined)
  const record = data?.[key] as Records[K] | undefined
  return record && fresh(kind, record.at) ? record : undefined
}

export async function writeCache<K extends keyof Records>(kind: K, id: string, record: Records[K]) {
  // A full or unavailable cache must not turn a successful lookup into an error.
  await chrome.storage.local.set({ [kind + ':' + id]: record }).catch(() => {})
}

export async function pruneCache() {
  const data = await chrome.storage.local.get(null)
  const expired = Object.keys(data).filter((key) => {
    const kind = key.split(':', 1)[0]
    return (
      (kind === 'public' || kind === 'live' || kind === 'wishlist') &&
      !fresh(kind, (data[key] as { at: number }).at)
    )
  })
  if (expired.length) await chrome.storage.local.remove(expired)
}
