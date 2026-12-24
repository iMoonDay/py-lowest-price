import { gapLabels, priceGap } from './gap.ts'
import type { TimedCheck } from './cache.ts'
import { movement, timeline } from './history.ts'
import type { Point } from './history.ts'
import type { Product } from './prices.ts'
import { el, money } from './ui.ts'

function svg(tag: string, attrs: Record<string, string | number>) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag)
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value))
  return node
}

const pad = (n: number) => String(n).padStart(2, '0')
function stamp(at: number) {
  const d = new Date(at)
  return (
    d.getFullYear() +
    '/' +
    pad(d.getMonth() + 1) +
    '/' +
    pad(d.getDate()) +
    ' ' +
    pad(d.getHours()) +
    ':' +
    pad(d.getMinutes()) +
    ':' +
    pad(d.getSeconds())
  )
}

function plot(card: HTMLElement, points: Point[], current?: TimedCheck) {
  const last = points.length - 1
  const width = 296,
    height = 84,
    inset = 6
  const { x, low, high, visible, nearest } = timeline(points, width - 2 * inset)
  const min = points[low].amount,
    max = points[high].amount
  const px = (i: number) => inset + x(i)
  const py = (value: number) =>
    min === max ? height / 2 : inset + ((height - 2 * inset) * (max - value)) / (max - min)
  const row = el('div', '', 'history-value')
  const amount = el('strong'),
    change = el('span')
  row.append(amount, change)
  const graph = svg('svg', {
    viewBox: '0 0 ' + width + ' ' + height,
    class: 'history-plot',
    'aria-hidden': 'true',
  })
  if (last) {
    const gradient = svg('linearGradient', { id: 'pylp-area', x1: 0, x2: 0, y1: 0, y2: 1 })
    for (const [offset, opacity] of [
      [0, 0.18],
      [1, 0.01],
    ])
      gradient.append(svg('stop', { offset, 'stop-color': '#b0d6ec', 'stop-opacity': opacity }))
    const line = 'M' + visible.map((i) => px(i) + ',' + py(points[i].amount)).join(' L')
    graph.append(
      gradient,
      svg('path', { d: line + ' V' + height + ' H' + px(0) + ' Z', fill: 'url(#pylp-area)' }),
      svg('path', {
        d: line,
        fill: 'none',
        stroke: '#b0d6ec',
        'stroke-width': 2.2,
        'stroke-linejoin': 'round',
        'stroke-linecap': 'round',
      }),
    )
  }
  for (const i of visible) {
    if (points[i].amount === min)
      graph.append(
        svg('circle', {
          class: 'history-low',
          cx: px(i),
          cy: py(min),
          r: 4.6,
          fill: '#b6ed65',
          stroke: '#192936',
          'stroke-width': 1.8,
        }),
      )
  }
  const guide = svg('line', { y1: 1, y2: height, stroke: '#b4e5ff', 'stroke-dasharray': '2 3' })
  const dot = svg('circle', { r: 4, fill: '#b0d6ec' })
  graph.append(guide, dot)

  const summary = el('div', '', 'history-summary')
  const isLow = current?.key?.amount === min && current.at === points[last].at
  const label = el('span', isLow ? '当前史低 ' : '史低 ')
  label.append(el('b', money(min)))
  label.style.setProperty('--low-position', (px(low) / width) * 100 + '%')
  summary.append(label)
  const start = stamp(points[0].at),
    end = stamp(points[last].at)
  const axis = el('div', '', 'history-axis')
  if (start === end) axis.append(el('time', start))
  else {
    const sameDay = start.slice(0, 10) === end.slice(0, 10)
    const from = sameDay ? 11 : start.slice(0, 4) === end.slice(0, 4) ? 5 : 0
    const to = sameDay ? 19 : 10
    axis.append(el('time', start.slice(from, to)), el('time', end.slice(from, to)))
  }
  const reading = el('div', '', 'history-axis')
  const time = el('time'),
    delta = el('span')
  reading.append(time, delta)
  card.append(row, graph, summary, axis, reading)
  let selected = last
  function select(i: number, inspecting = true) {
    selected = i
    const point = points[i]
    const [whole, fraction] = money(point.amount).slice(1).split('.')
    amount.replaceChildren(el('i', '¥'), whole, el('small', '.' + fraction))
    axis.hidden = inspecting
    reading.hidden = !inspecting
    time.textContent = stamp(point.at)
    const diff = movement(points, i)
    delta.textContent = ''
    change.className = ''
    if (!diff) change.textContent = '首次记录'
    else if (!diff.delta) change.textContent = '持平'
    else {
      const up = diff.delta > 0
      change.className = delta.className = up ? 'history-up' : 'history-down'
      change.textContent = (up ? '↑ ' : '↓ ') + diff.percent + '%'
      delta.textContent = (up ? '+' : '−') + money(Math.abs(diff.delta))
    }
    guide.setAttribute('x1', String(px(i)))
    guide.setAttribute('x2', String(px(i)))
    guide.style.display = inspecting ? '' : 'none'
    dot.setAttribute('cx', String(px(i)))
    dot.setAttribute('cy', String(py(point.amount)))
    dot.style.display = point.amount === min ? 'none' : ''
  }
  select(last, false)
  graph.addEventListener('pointermove', (event) => {
    const rect = graph.getBoundingClientRect()
    select(nearest(((event.clientX - rect.left) * width) / rect.width - inset))
  })
  graph.addEventListener('pointerleave', () => select(last, false))
  return {
    lowAt: stamp(points[low].at),
    step: (direction: number) => select(Math.max(0, Math.min(last, selected + direction))),
  }
}

function position(card: HTMLElement, price: HTMLElement) {
  const r = price.getBoundingClientRect()
  // Leave the adjacent purchase link accessible in two-row layouts.
  const result = price.closest('.result')!.getBoundingClientRect()
  const below = innerHeight - result.bottom,
    above = result.top
  const top = below < card.scrollHeight + 18 && above > below
  card.style.maxHeight = Math.max(0, (top ? above : below) - 16) + 'px'
  card.style.left =
    Math.max(
      8,
      Math.min(r.left + (r.width - card.offsetWidth) / 2, innerWidth - card.offsetWidth - 8),
    ) + 'px'
  card.style.top = (top ? result.top - card.offsetHeight - 8 : result.bottom + 8) + 'px'
}

type Details = {
  checked?: TimedCheck
  status: string
  at: number
  amount?: number
  steam?: number
}

// Use a second top-layer box so the card's scroll and blur never clip the tip.
function positionTip(tip: HTMLElement, trigger: HTMLElement, { card, price }: Popup) {
  const anchor = trigger.getBoundingClientRect()
  const box = card.getBoundingClientRect()
  const width = tip.offsetWidth
  const height = tip.offsetHeight
  let x = box.right + 8
  let y = anchor.top
  if (x + width > innerWidth - 8) {
    x = anchor.right - width
    // Prefer free space outside the card, away from the price it belongs to.
    const abovePrice = box.bottom <= price.getBoundingClientRect().top
    if (box.bottom + height + 16 <= innerHeight && !abovePrice) y = box.bottom + 8
    else if (box.top >= height + 16 && abovePrice) y = box.top - height - 8
    else if (box.left >= width + 16) x = box.left - width - 8
    else {
      y = anchor.bottom + 5
      if (y + height > innerHeight - 8) y = anchor.top - height - 5
    }
  }
  tip.style.left = Math.max(8, x) + 'px'
  tip.style.top = Math.max(8, Math.min(y, innerHeight - height - 8)) + 'px'
}

type Popup = {
  price: HTMLElement
  card: HTMLElement
  timer?: number
  step?: (direction: number) => void
}
let active: Popup | undefined
export function closeHistory(scope?: Node) {
  if (!active || (scope && !scope.contains(active.price))) return
  clearTimeout(active.timer)
  const { card, price } = active
  active = undefined
  card.remove()
  price.removeAttribute('aria-describedby')
}
window.addEventListener('resize', () => closeHistory())
window.addEventListener(
  'scroll',
  (event) => {
    if (active && event.target !== active.card) closeHistory()
  },
  true,
)
window.addEventListener(
  'keydown',
  (event) => {
    if (event.key === 'Escape' && active) {
      if (active.card.matches(':focus-within')) active.price.focus({ preventScroll: true })
      closeHistory()
    }
  },
  true,
)

async function show(popup: Popup, product: Product, details: Details) {
  const { price, card } = popup
  let points: Point[] | null
  try {
    points = await chrome.runtime.sendMessage({ type: 'history', product })
  } catch {
    points = null
  }
  if (active !== popup) return
  if (!price.isConnected || !price.getClientRects().length) return closeHistory()
  const { checked, status, at, amount, steam } = details
  const root = price.getRootNode() as ShadowRoot
  root.append(card)
  price.setAttribute('aria-describedby', card.id)
  const stale = price.hasAttribute('data-stale')
  const more = el('span', '', 'history-more')
  more.tabIndex = 0
  more.setAttribute('role', 'img')
  more.setAttribute('aria-label', '报价详情')
  more.setAttribute('aria-describedby', 'pylp-details')
  const icon = svg('svg', {
    viewBox: '0 0 20 20',
    'aria-hidden': 'true',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': 1.45,
  })
  icon.append(
    svg('circle', { cx: 10, cy: 10, r: 8 }),
    svg('path', { d: 'M10 9v5' }),
    svg('circle', { cx: 10, cy: 6.3, r: 0.95, fill: 'currentColor', stroke: 'none' }),
  )
  more.append(icon)
  card.append(more)
  const tip = el('div', '', 'history-details')
  tip.id = 'pylp-details'
  tip.popover = 'manual'
  tip.setAttribute('role', 'tooltip')
  const unusual = price.classList.contains('warn')
  const gap = !stale && !unusual ? priceGap(checked?.key) : undefined
  if (gap) {
    const highlighted = gap.level && price.dataset.gap === gap.level
    const group = el('div', '', 'history-gap')
    if (highlighted && gap.level) {
      group.dataset.gap = gap.level
      group.append(el('b', gapLabels[gap.level] + '低价'))
    }
    const second = el('div', '', 'history-line')
    second.append(el('span', '第二低价'), el('strong', money(gap.second)))
    group.append(second)
    if (highlighted) {
      const diff = el('div', '', 'history-line')
      diff.append(el('span', '低于次价'), el('b', money(gap.difference) + ' · ' + gap.percent + '%'))
      group.append(diff)
    }
    tip.append(group)
  }
  if (amount && steam != null && !unusual) {
    const diff = steam - amount
    const comparison = diff === 0 ? '同价' : (diff > 0 ? '省 ' : '贵 ') + money(Math.abs(diff))
    const line = el('div', '', 'history-line')
    line.append(el('span', 'Steam ' + money(steam)), el('strong', comparison))
    tip.append(line)
  }
  if (!checked?.key || stale || checked.historyFailed || points?.at(-1)?.at !== checked.at) {
    const label = (stale ? '上次查询 · ' : '') + status
    const warning = unusual ? ' · 异常低价' : ''
    card.append(
      el('div', label + (amount ? ' ' + price.textContent : '') + warning, 'history-status warn'),
    )
  }
  if (points?.length) {
    const chart = plot(card, points, stale ? undefined : checked)
    popup.step = chart.step
    const stats = el('div', '', 'history-line')
    stats.append(
      el('span', points.length + ' 次记录'),
      el('time', '史低 ' + chart.lowAt.slice(0, 10)),
    )
    tip.append(stats)
  } else {
    card.append(el('div', points ? '暂无历史记录' : '暂时无法读取历史记录', 'history-empty'))
    if (points) tip.append(el('div', '0 次记录'))
  }
  if (checked?.historyFailed) card.append(el('div', '本次价格未能保存', 'warn'))
  tip.append(el('time', '查询 ' + stamp(at).slice(5, 16)))
  card.append(tip)
  function showTip() {
    clearTimeout(popup.timer)
    if (!tip.matches(':popover-open')) tip.showPopover()
    positionTip(tip, more, popup)
  }
  function hideTip() {
    if (tip.matches(':popover-open')) tip.hidePopover()
  }
  more.onpointerenter = showTip
  more.onpointerleave = hideTip
  more.onfocus = showTip
  more.onmousedown = (event) => event.preventDefault()
  card.onscroll = hideTip
  more.onblur = () => {
    hideTip()
    if (!card.matches(':hover') && !price.matches(':hover')) closeHistory(price)
  }
  more.onkeydown = (event) => {
    if (event.key === 'Tab' && event.shiftKey) {
      event.preventDefault()
      price.focus({ preventScroll: true })
    }
  }
  card.showPopover()
  position(card, price)
}

export function bindHistory(price: HTMLElement, { appId, type, subId }: Product, details: Details) {
  const { checked } = details
  if (checked) price.dataset.checked = String(checked.at)
  if (checked?.historyFailed) price.dataset.historyFailed = ''
  function leave() {
    if (active?.price !== price) return
    clearTimeout(active.timer)
    if (!active.card.isConnected) closeHistory()
    else active.timer = window.setTimeout(() => closeHistory(price), 200)
  }
  function enter(delay: number) {
    if (active?.price === price) {
      if (active.card.isConnected) clearTimeout(active.timer)
      return
    }
    closeHistory()
    const card = el('div', '', 'history')
    card.id = 'pylp-history'
    card.popover = 'manual'
    card.setAttribute('role', 'group')
    card.setAttribute('aria-label', 'CDKey 历史价格')
    const popup: Popup = { price, card }
    active = popup
    card.onpointerenter = () => clearTimeout(popup.timer)
    card.onpointerleave = leave
    popup.timer = window.setTimeout(() => void show(popup, { appId, type, subId }, details), delay)
  }
  price.onpointerenter = () => enter(200)
  price.onpointerleave = leave
  price.onfocus = () => {
    if (price.matches(':focus-visible')) enter(0)
  }
  price.onblur = leave
  price.onclick = () => closeHistory(price)
  price.onkeydown = (event) => {
    if (active?.price !== price) return
    if (event.key === 'Tab' && !event.shiftKey && active.card.isConnected) {
      event.preventDefault()
      active.card.querySelector<HTMLElement>('.history-more')?.focus({ preventScroll: true })
    }
    if (active.step && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
      event.preventDefault()
      active.step(event.key === 'ArrowLeft' ? -1 : 1)
    }
  }
}
