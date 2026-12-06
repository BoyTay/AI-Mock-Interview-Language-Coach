// A matchMedia stand-in for jsdom that answers min-width queries from a width tests can change.
// The default width, 1440, is the wide band, so tests that ignore it see the desktop layout.
const DEFAULT_WIDTH = 1440
let width = DEFAULT_WIDTH
const lists = new Set()

const matchesAt = (query) => {
  const min = query.match(/min-width:\s*(\d+)px/)
  return min ? width >= Number(min[1]) : false
}

export function installMatchMedia() {
  window.matchMedia = (query) => {
    const listeners = new Set()
    const list = {
      media: query,
      get matches() {
        return matchesAt(query)
      },
      onchange: null,
      addEventListener: (_type, fn) => listeners.add(fn),
      removeEventListener: (_type, fn) => listeners.delete(fn),
      addListener: (fn) => listeners.add(fn),
      removeListener: (fn) => listeners.delete(fn),
      dispatchEvent: () => true,
      listeners,
    }
    lists.add(list)
    return list
  }
}

// Wrap in act() when components are mounted: listeners update React state.
export function setViewportWidth(px) {
  const before = new Map([...lists].map((list) => [list, list.matches]))
  width = px
  for (const list of lists) {
    if (list.matches !== before.get(list)) for (const fn of list.listeners) fn({ matches: list.matches, media: list.media })
  }
}

export function resetViewport() {
  width = DEFAULT_WIDTH
  lists.clear()
}
