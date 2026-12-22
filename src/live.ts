import { cents } from './prices.ts'

export type Entry = { amount: number }
export type Checked = { key: Entry | null }
export type CheckResult = Checked | 'error' | 'login' | 'closed' | 'timeout'

// CDKeys are sorted by price. Stop at the first page with confirmed CNY stock.
export class Lowest {
  private onlyEmpty = true
  add(rows: Record<string, unknown>[], last: boolean): Entry | null | undefined {
    let first: Entry | undefined,
      previous = 0
    for (const r of rows) {
      if (String(r.stock) === '0') continue
      this.onlyEmpty = false
      const amount = cents(r.keyPrice)
      if (!amount || !/^[1-9]\d*$/.test(String(r.stock)) || r.ccy !== 'CNY') continue
      if (amount < previous) throw Error('Unsorted CDKeys')
      previous = amount
      first ??= { amount }
    }
    if (first) return first
    if (!last) return
    if (!this.onlyEmpty) throw Error('No verifiable offers')
    return null
  }
}
