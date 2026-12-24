import { cents } from './prices.ts'

export type Entry = { amount: number; second?: number }
export type Checked = { key: Entry | null }
export type CheckResult = Checked | 'error' | 'login' | 'closed' | 'timeout'

// CDKeys are sorted by price. Each in-stock row counts once, even when prices tie.
export class Lowest {
  private onlyEmpty = true
  private first?: number
  add(rows: Record<string, unknown>[], last: boolean): Entry | null | undefined {
    let previous = this.first ?? 0
    let second: number | undefined
    for (const r of rows) {
      if (String(r.stock) === '0') continue
      this.onlyEmpty = false
      const amount = cents(r.keyPrice)
      if (!amount || !/^[1-9]\d*$/.test(String(r.stock)) || r.ccy !== 'CNY') continue
      if (amount < previous) throw Error('Unsorted CDKeys')
      previous = amount
      if (this.first === undefined) this.first = amount
      else second ??= amount
    }
    if (this.first !== undefined) {
      if (second !== undefined) return { amount: this.first, second }
      if (last) return { amount: this.first }
    }
    if (!last) return
    if (!this.onlyEmpty) throw Error('No verifiable offers')
    return null
  }
}
