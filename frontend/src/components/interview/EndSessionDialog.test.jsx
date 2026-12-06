import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import EndSessionDialog from './EndSessionDialog'

test('Escape does nothing while busy', async () => {
  const user = userEvent.setup()
  const onCancel = vi.fn()
  render(<EndSessionDialog answeredAny busy onConfirm={vi.fn()} onCancel={onCancel} />)
  await user.keyboard('{Escape}')
  expect(onCancel).not.toHaveBeenCalled()
})

test('Escape cancels when idle, and focus starts inside the dialog', async () => {
  const user = userEvent.setup()
  const onCancel = vi.fn()
  render(<EndSessionDialog answeredAny busy={false} onConfirm={vi.fn()} onCancel={onCancel} />)
  expect(screen.getByRole('alertdialog')).toContainElement(document.activeElement)
  await user.keyboard('{Escape}')
  expect(onCancel).toHaveBeenCalledTimes(1)
})
