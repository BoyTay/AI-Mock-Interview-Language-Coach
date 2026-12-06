import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useRef, useState } from 'react'
import useDialogFocus from './useDialogFocus'

function Dialog({ onEscape = () => {}, canEscape = true, disabled = false, autoFocusLast = false }) {
  const ref = useRef(null)
  useDialogFocus(ref, { onEscape, canEscape })
  return (
    <div ref={ref} role="dialog" aria-label="Test dialog" tabIndex={-1}>
      <button type="button" disabled={disabled}>
        First
      </button>
      <button type="button" disabled={disabled} autoFocus={autoFocusLast}>
        Last
      </button>
    </div>
  )
}

function Harness(props) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open
      </button>
      <button type="button">Outside</button>
      {open && <Dialog {...props} onEscape={() => setOpen(false)} />}
    </>
  )
}

test('focuses the first button on open', async () => {
  const user = userEvent.setup()
  render(<Harness />)
  await user.click(screen.getByRole('button', { name: 'Open' }))
  expect(screen.getByRole('button', { name: 'First' })).toHaveFocus()
})

test('wraps Tab and Shift+Tab inside the dialog', async () => {
  const user = userEvent.setup()
  render(<Harness />)
  await user.click(screen.getByRole('button', { name: 'Open' }))
  await user.tab()
  expect(screen.getByRole('button', { name: 'Last' })).toHaveFocus()
  await user.tab()
  expect(screen.getByRole('button', { name: 'First' })).toHaveFocus()
  await user.tab({ shift: true })
  expect(screen.getByRole('button', { name: 'Last' })).toHaveFocus()
})

test('keeps focus inside when every button is disabled', async () => {
  const user = userEvent.setup()
  render(<Dialog disabled />)
  const dialog = screen.getByRole('dialog')
  expect(dialog).toHaveFocus()
  await user.tab()
  expect(dialog).toHaveFocus()
})

test('calls onEscape only when canEscape', async () => {
  const user = userEvent.setup()
  const onEscape = vi.fn()
  const { rerender } = render(<Dialog onEscape={onEscape} canEscape={false} />)
  await user.keyboard('{Escape}')
  expect(onEscape).not.toHaveBeenCalled()
  rerender(<Dialog onEscape={onEscape} canEscape />)
  await user.keyboard('{Escape}')
  expect(onEscape).toHaveBeenCalledTimes(1)
})

test('returns focus to the opener on close', async () => {
  const user = userEvent.setup()
  render(<Harness />)
  const opener = screen.getByRole('button', { name: 'Open' })
  await user.click(opener)
  await user.keyboard('{Escape}')
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(opener).toHaveFocus()
})

test('restores nothing when the opener is gone', () => {
  const opener = document.createElement('button')
  document.body.appendChild(opener)
  opener.focus()
  const { unmount } = render(<Dialog />)
  opener.remove()
  expect(() => unmount()).not.toThrow()
  expect(document.activeElement).not.toBe(opener)
})

test('returns focus to the opener even when a dialog button autofocuses', async () => {
  const user = userEvent.setup()
  render(<Harness autoFocusLast />)
  const opener = screen.getByRole('button', { name: 'Open' })
  await user.click(opener)
  expect(screen.getByRole('button', { name: 'Last' })).toHaveFocus()
  await user.keyboard('{Escape}')
  expect(opener).toHaveFocus()
})

test('Shift+Tab from the dialog container stays inside', async () => {
  const user = userEvent.setup()
  const { rerender } = render(<Dialog disabled />)
  const dialog = screen.getByRole('dialog')
  expect(dialog).toHaveFocus()
  rerender(<Dialog disabled={false} />)
  await user.tab({ shift: true })
  expect(dialog).toContainElement(document.activeElement)
  expect(document.activeElement).not.toBe(dialog)
})

// The opener stays disabled after the dialog closes, like Start session during a retry countdown.
function FallbackHarness() {
  const [open, setOpen] = useState(false)
  const [locked, setLocked] = useState(false)
  const fallbackRef = useRef(null)
  return (
    <>
      <button
        type="button"
        disabled={locked}
        onClick={() => {
          setOpen(true)
          setLocked(true)
        }}
      >
        Open
      </button>
      <p ref={fallbackRef} tabIndex={-1}>
        Fallback
      </p>
      {open && <FallbackDialog fallbackRef={fallbackRef} onClose={() => setOpen(false)} />}
    </>
  )
}

function FallbackDialog({ fallbackRef, onClose }) {
  const ref = useRef(null)
  useDialogFocus(ref, { onEscape: onClose, fallbackRef })
  return (
    <div ref={ref} role="dialog" aria-label="Test dialog" tabIndex={-1}>
      <button type="button">Inside</button>
    </div>
  )
}

test('falls back when the opener cannot take focus on close', async () => {
  const user = userEvent.setup()
  render(<FallbackHarness />)
  await user.click(screen.getByRole('button', { name: 'Open' }))
  await user.keyboard('{Escape}')
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(screen.getByText('Fallback')).toHaveFocus()
})
