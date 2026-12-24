import type { Entry } from './live.ts'

export const gapLabels = { clear: '明显断层', extreme: '极端断层' }

// Compare integer cents before rounding percentages for presentation.
export function priceGap(entry?: Entry | null) {
  if (!entry) return
  const { amount, second } = entry
  if (second == null || !Number.isSafeInteger(second) || !Number.isSafeInteger(amount) ||
      amount <= 0 || second < amount) return
  const difference = second - amount
  const meets = (percent: number, cents: number) =>
    difference >= cents && difference * 100 >= second * percent
  const level = meets(35, 50) || meets(20, 1000) ? 'extreme' as const
    : meets(20, 30) || meets(10, 500) ? 'clear' as const : undefined
  return { second, difference, percent: (100 * difference / second).toFixed(1), level }
}
