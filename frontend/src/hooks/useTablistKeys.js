/**
 * Keyboard support for a tablist (WAI-ARIA tabs pattern, automatic activation):
 * ArrowRight/ArrowLeft move with wrap-around, Home/End jump to the ends; each move selects the tab and focuses it.
 * Roving tabindex: only the active tab is in the Tab order.
 * `domIdFor` maps a tab id to its button's DOM id, when the two differ.
 * `upDown` also maps ArrowDown/ArrowUp to next/previous, as a radio group expects.
 */
export default function useTablistKeys(ids, activeId, onSelect, domIdFor = (id) => id, { upDown = false } = {}) {
  const onKeyDown = (event) => {
    const index = ids.indexOf(activeId)
    const last = ids.length - 1
    const forward = index === last ? 0 : index + 1
    const back = index <= 0 ? last : index - 1
    const next = {
      ArrowRight: forward,
      ArrowLeft: back,
      ...(upDown && { ArrowDown: forward, ArrowUp: back }),
      Home: 0,
      End: last,
    }[event.key]
    if (next === undefined) return
    event.preventDefault()
    onSelect(ids[next])
    document.getElementById(domIdFor(ids[next]))?.focus()
  }
  const tabIndexFor = (id) => (id === activeId ? 0 : -1)
  return { onKeyDown, tabIndexFor }
}
