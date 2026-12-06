import AxeBuilder from '@axe-core/playwright'
import { expect } from '@playwright/test'

// Page checks are soft: one run reports every problem on a page, not just the first.

export const WIDTHS = [360, 768, 1440]
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']

// axe at WCAG 2.1 AA. One line per failing element, so CI output says what to fix where.
export async function checkAxe(page, label) {
  const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze()
  const lines = violations.flatMap((v) => v.nodes.map((n) => `${label}: ${v.id} (${v.impact}) — ${n.target.join(' ')}`))
  expect.soft(lines, lines.join('\n')).toEqual([])
}

export async function checkNoSideScroll(page, label) {
  const { scrollWidth, innerWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }))
  expect.soft(scrollWidth, `${label}: page is ${scrollWidth}px wide in a ${innerWidth}px window`).toBeLessThanOrEqual(innerWidth)
}

// WCAG 1.4.11: a control's border needs 3:1 against what is behind it. axe does not check this.
export async function checkFieldBorders(page, label) {
  const failures = await page.evaluate(() => {
    const parse = (c) => {
      const m = c.match(/rgba?\(([^)]+)\)/)
      if (!m) return null
      const [r, g, b, a = 1] = m[1].split(/[ ,/]+/).filter(Boolean).map(Number)
      return { r, g, b, a }
    }
    const lum = ({ r, g, b }) => {
      const ch = [r, g, b].map((v) => {
        const s = v / 255
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
      })
      return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2]
    }
    const ratio = (x, y) => {
      const [hi, lo] = [lum(x), lum(y)].sort((p, q) => q - p)
      return (hi + 0.05) / (lo + 0.05)
    }
    const backgroundBehind = (el) => {
      for (let node = el.parentElement; node; node = node.parentElement) {
        const bg = parse(getComputedStyle(node).backgroundColor)
        if (bg && bg.a === 1) return bg
      }
      return { r: 255, g: 255, b: 255, a: 1 }
    }
    const describe = (el) =>
      `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}[${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30)}]`
    const selector = 'input:not([type=hidden]), textarea, select, [role="radio"], [aria-pressed]'
    const out = []
    for (const el of document.querySelectorAll(selector)) {
      const style = getComputedStyle(el)
      const box = el.getBoundingClientRect()
      if (box.width === 0 || box.height === 0 || style.visibility === 'hidden') continue
      if (el.disabled || el.getAttribute('aria-disabled') === 'true') continue
      if (style.borderTopWidth === '0px' || style.borderTopStyle === 'none') continue
      const border = parse(style.borderTopColor)
      if (!border || border.a === 0) continue
      const r = ratio(border, backgroundBehind(el))
      if (r < 3) out.push(`${describe(el)} border ${r.toFixed(2)}:1`)
    }
    return out
  })
  const lines = failures.map((f) => `${label}: ${f}`)
  expect.soft(lines, lines.join('\n')).toEqual([])
}

// Under reduced motion nothing may keep moving: no endless animation, nothing longer than a blink.
export async function checkNoRunningMotion(page, label) {
  const moving = await page.evaluate(() =>
    document
      .getAnimations()
      .filter((a) => a.playState === 'running')
      .map((a) => ({ timing: a.effect?.getTiming(), target: a.effect?.target }))
      .filter(({ timing }) => timing && (timing.iterations === Infinity || Number(timing.duration) > 1))
      .map(({ target }) => (target ? `${target.tagName.toLowerCase()}.${String(target.getAttribute("class")).slice(0, 60)}` : 'unknown')),
  )
  const lines = moving.map((m) => `${label}: still animating ${m}`)
  expect.soft(lines, lines.join('\n')).toEqual([])
}

// Keeps matching requests pending until release(), so a loading state stays on screen without sleeping.
export async function holdRequest(page, urlGlob) {
  const held = []
  let released = false
  await page.route(urlGlob, (route) => (released ? route.continue() : held.push(route)))
  return async () => {
    released = true
    await Promise.all(held.map((route) => route.continue().catch(() => {})))
  }
}

export async function failRequest(page, urlGlob, status = 500) {
  await page.route(urlGlob, (route) =>
    route.fulfill({ status, contentType: 'application/json', body: JSON.stringify({ error: { code: 'E2E_FAILURE', message: 'e2e' } }) }),
  )
}

// The focused element must show a ring of its own: an outline with a visible colour, or a ring-style box-shadow
// (no blur, at least 1px spread, visible colour). Tailwind's outline-none leaves a transparent 2px outline, and
// cards have soft blurred shadows; neither counts.
export async function expectVisibleFocus(page) {
  const focus = await page.evaluate(() => {
    const el = document.activeElement
    if (!el || el === document.body) return { ok: false, what: 'nothing focused' }
    const alphaOf = (color) => {
      const m = color.match(/rgba?\(([^)]+)\)/)
      if (!m) return 0
      const parts = m[1].split(/[ ,/]+/).filter(Boolean)
      return parts.length > 3 ? Number(parts[3]) : 1
    }
    const s = getComputedStyle(el)
    const outline = s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0 && alphaOf(s.outlineColor) > 0
    const ring =
      s.boxShadow !== 'none' &&
      s.boxShadow.split(/,(?![^(]*\))/).some((layer) => {
        const color = layer.match(/rgba?\([^)]+\)/)?.[0] ?? ''
        const [, , blur, spread] = layer.replace(color, '').trim().split(/\s+/).map(parseFloat)
        return alphaOf(color) > 0 && blur === 0 && spread >= 1
      })
    const what = `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}[${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30)}]`
    return { ok: outline || ring, what }
  })
  expect(focus.ok, `no visible focus ring on ${focus.what}`).toBe(true)
}
