import type { TimedCheck } from './cache.ts'
import type { Checked } from './live.ts'

export type Point = { at: number; amount: number; second?: number }

// Use the extension's database, independent of both the Steam origin and the
// short-lived quote cache. The generated key orders checks in the same millisecond.
function openHistory() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('pylp-history', 1)
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore('prices', { autoIncrement: true })
      store.createIndex('timeline', ['product', 'at'])
    }
    request.onerror = () => reject(request.error)
    request.onsuccess = () => resolve(request.result)
  })
}

async function append(product: string, point: Point) {
  const db = await openHistory()
  try {
    return await new Promise<boolean>((resolve, reject) => {
      const tx = db.transaction('prices', 'readwrite')
      // Read and update the running minimum atomically with the new observation.
      // Older profiles only need a full cursor scan on their first new write.
      const store = tx.objectStore('prices')
      const range = IDBKeyRange.bound([product, 0], [product, Infinity])
      const cursor = store.index('timeline').openCursor(range, 'prev')
      let previous = Infinity
      cursor.onsuccess = () => {
        const row = cursor.result
        if (row) {
          previous = Math.min(previous, row.value.amount)
          if (row.value.minimum == null) {
            row.continue()
            return
          }
          previous = Math.min(previous, row.value.minimum)
        }
        store.add({ product, ...point, minimum: Math.min(previous, point.amount) })
      }
      tx.oncomplete = () => resolve(previous !== Infinity && point.amount <= previous)
      tx.onabort = () => reject(tx.error)
    })
  } finally {
    db.close()
  }
}

export async function readHistory(product: string) {
  const db = await openHistory()
  try {
    return await new Promise<Point[]>((resolve, reject) => {
      const index = db.transaction('prices').objectStore('prices').index('timeline')
      const range = IDBKeyRange.bound([product, 0], [product, Infinity])
      const request = index.getAll(range)
      request.onerror = () => reject(request.error)
      request.onsuccess = () => resolve(request.result.map(({ at, amount, second }) => ({ at, amount, second })))
    })
  } finally {
    db.close()
  }
}

// All callers of a merged silentCheck receive the same result object. Separate
// real checks always count, even if price and wall-clock time are identical.
const recorded = new WeakMap<Checked, Map<string, Promise<TimedCheck>>>()
export function recordCheck(product: string, result: Checked, save: (product: string, point: Point) => Promise<boolean | void> = append) {
  let versions = recorded.get(result)
  if (!versions) recorded.set(result, (versions = new Map()))
  let pending = versions.get(product)
  if (!pending) {
    const at = Date.now()
    const checked: TimedCheck = { ...result, at }
    pending = result.key
      ? save(product, { at, ...result.key }).then(
          (matchesLow) => matchesLow ? { ...checked, matchesLow } : checked,
          () => ({ ...checked, historyFailed: true as const }),
        )
      : Promise.resolve(checked)
    versions.set(product, pending)
  }
  return pending
}

export function movement(points: Point[], index: number) {
  if (!index) return
  const previous = points[index - 1].amount
  const delta = points[index].amount - previous
  return { delta, percent: ((100 * Math.abs(delta)) / previous).toFixed(2) }
}

// Keep first, last and both extrema of each pixel column in chronological
// order. The original points remain available for inspecting individual prices.
export function timeline(points: Point[], width: number) {
  const start = points[0].at
  const span = points[points.length - 1].at - start
  const x = (i: number) => (span ? (width * (points[i].at - start)) / span : width / 2)
  let low = 0,
    high = 0
  const visible: number[] = []
  for (let i = 0; i < points.length;) {
    const pixel = Math.floor(x(i))
    let min = i,
      max = i,
      end = i
    while (end < points.length && Math.floor(x(end)) === pixel) {
      if (points[end].amount <= points[min].amount) min = end
      if (points[end].amount > points[max].amount) max = end
      end++
    }
    if (points[min].amount <= points[low].amount) low = min
    if (points[max].amount > points[high].amount) high = max
    visible.push(...new Set([i, Math.min(min, max), Math.max(min, max), end - 1]))
    i = end
  }
  function nearest(position: number) {
    let left = 0,
      right = points.length - 1
    while (left < right) {
      const mid = Math.floor((left + right) / 2)
      if (x(mid) < position) left = mid + 1
      else right = mid
    }
    return left && position - x(left - 1) < x(left) - position ? left - 1 : left
  }
  return { x, low, high, visible, nearest }
}
