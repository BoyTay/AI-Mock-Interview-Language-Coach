import { useEffect, useRef } from 'react'

const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

/**
 * Modal focus handling: on open, focus moves into the dialog; Tab and Shift+Tab stay inside; Escape calls
 * `onEscape` when `canEscape`; on close, focus goes back to whatever had it before, if that is still on the page.
 * The opener is read during the first render, before the DOM changes: by the time effects run, an autoFocus
 * button inside the dialog has taken focus, and a browser may have moved focus off an opener that became disabled.
 * The dialog element needs tabIndex={-1} so it can hold focus when none of its controls is enabled.
 */
export default function useDialogFocus(dialogRef, { onEscape, canEscape = true } = {}) {
  const latest = useRef({ onEscape, canEscape })
  latest.current = { onEscape, canEscape }
  const openerRef = useRef(undefined)
  if (openerRef.current === undefined) openerRef.current = typeof document === 'undefined' ? null : document.activeElement

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return undefined
    const opener = openerRef.current
    const focusables = () => [...dialog.querySelectorAll(FOCUSABLE)]

    if (!dialog.contains(document.activeElement)) (focusables()[0] ?? dialog).focus()

    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        if (latest.current.canEscape) latest.current.onEscape?.()
        return
      }
      if (event.key !== 'Tab') return
      const items = focusables()
      if (items.length === 0) {
        event.preventDefault()
        dialog.focus()
        return
      }
      const first = items[0]
      const last = items[items.length - 1]
      const active = document.activeElement
      if (event.shiftKey && (active === first || !dialog.contains(active))) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && (active === last || !dialog.contains(active))) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      if (opener instanceof HTMLElement && opener.isConnected && opener !== document.body) opener.focus()
    }
  }, [dialogRef])
}
