import css from './tooltip.css?inline'
import { el } from './ui.ts'

type ActiveTip = {
  target: HTMLElement
  tip: HTMLElement
  timer: number
  observer?: MutationObserver
}
let active: ActiveTip | undefined

export function closeTooltip() {
  if (!active) return
  clearTimeout(active.timer)
  active.observer?.disconnect()
  active.tip.remove()
  active = undefined
}

function render({ target, tip }: ActiveTip) {
  if (!target.isConnected || !target.getClientRects().length) return closeTooltip()
  const text = target.getAttribute(target.dataset.tip!) || ''
  if (!text) return closeTooltip()
  tip.textContent = text
  if (!tip.matches(':popover-open')) tip.showPopover()
  const rect = target.getBoundingClientRect()
  const x = rect.left + (rect.width - tip.offsetWidth) / 2
  const below = rect.bottom + 5
  const y = below + tip.offsetHeight <= innerHeight - 4 ? below : rect.top - tip.offsetHeight - 5
  tip.style.left = Math.max(6, Math.min(x, innerWidth - tip.offsetWidth - 6)) + 'px'
  tip.style.top = Math.max(4, Math.min(y, innerHeight - tip.offsetHeight - 4)) + 'px'
}

// Keep accessible text and the visible hint in sync as a lookup changes phase.
export function setTip(
  target: HTMLElement,
  text: string,
  attribute: 'aria-label' | 'aria-description' = 'aria-description',
) {
  target.dataset.tip = attribute
  target.setAttribute(attribute, text)
  if (active?.target === target && active.tip.isConnected) render(active)
}

export function installTooltips(root: ShadowRoot | HTMLElement) {
  root.prepend(el('style', css))
  function enter(event: Event) {
    const from = event.target
    if (!(from instanceof Element) || from.closest('[popover]')) return
    const target = from.closest<HTMLElement>('[data-tip]')
    if (!target || active?.target === target) return
    if (event.type === 'focusin' && !target.matches(':focus-visible')) return
    if (
      target instanceof HTMLButtonElement &&
      target.popoverTargetElement?.matches(':popover-open')
    )
      return
    closeTooltip()
    const tip = el('div', '', 'pylp-tip')
    tip.setAttribute('role', 'tooltip')
    tip.popover = 'manual'
    const timer = window.setTimeout(
      () => {
        if (!active || active.tip !== tip) return
        root.append(tip)
        // A rerender can remove a hovered price without sending pointerout.
        active.observer = new MutationObserver(() => {
          if (!target.isConnected || !target.getClientRects().length) closeTooltip()
        })
        active.observer.observe(root, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['hidden'],
        })
        render(active)
      },
      event.type === 'focusin' ? 0 : 200,
    )
    active = { target, tip, timer }
  }
  function leave(event: Event) {
    const next = (event as MouseEvent | FocusEvent).relatedTarget
    if (next instanceof Element && next.closest('[data-tip]') === active?.target) return
    closeTooltip()
  }
  root.addEventListener('pointerover', enter)
  root.addEventListener('pointerout', leave)
  root.addEventListener('focusin', enter)
  root.addEventListener('focusout', leave)
}

window.addEventListener('scroll', closeTooltip, true)
window.addEventListener('resize', closeTooltip)
window.addEventListener('blur', closeTooltip)
window.addEventListener('pointerdown', closeTooltip, true)
window.addEventListener(
  'keydown',
  (event) => {
    if (event.key === 'Escape' || event.key === 'Enter' || event.key === ' ') closeTooltip()
  },
  true,
)
