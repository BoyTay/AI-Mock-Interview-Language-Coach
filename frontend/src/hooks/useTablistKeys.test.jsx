import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import useTablistKeys from './useTablistKeys'

const IDS = ['one', 'two', 'three']

function Tabs({ upDown = false }) {
  const [active, setActive] = useState('one')
  const { onKeyDown, tabIndexFor } = useTablistKeys(IDS, active, setActive, undefined, { upDown })
  return (
    <div role="tablist" aria-label="Test tabs" onKeyDown={onKeyDown}>
      {IDS.map((id) => (
        <button
          key={id}
          type="button"
          role="tab"
          id={id}
          aria-selected={active === id}
          tabIndex={tabIndexFor(id)}
          onClick={() => setActive(id)}
        >
          {id}
        </button>
      ))}
    </div>
  )
}

const tab = (name) => screen.getByRole('tab', { name })

test('moves with arrow keys', async () => {
  const user = userEvent.setup()
  render(<Tabs />)
  await user.click(tab('one'))
  await user.keyboard('{ArrowRight}')
  expect(tab('two')).toHaveAttribute('aria-selected', 'true')
  expect(tab('two')).toHaveFocus()
  await user.keyboard('{ArrowLeft}')
  expect(tab('one')).toHaveAttribute('aria-selected', 'true')
  expect(tab('one')).toHaveFocus()
})

test('wraps and supports Home/End', async () => {
  const user = userEvent.setup()
  render(<Tabs />)
  await user.click(tab('one'))
  await user.keyboard('{ArrowLeft}')
  expect(tab('three')).toHaveFocus()
  await user.keyboard('{ArrowRight}')
  expect(tab('one')).toHaveFocus()
  await user.keyboard('{End}')
  expect(tab('three')).toHaveAttribute('aria-selected', 'true')
  await user.keyboard('{Home}')
  expect(tab('one')).toHaveAttribute('aria-selected', 'true')
})

test('only the active tab is in the tab order', async () => {
  const user = userEvent.setup()
  render(<Tabs />)
  expect(tab('one')).toHaveAttribute('tabindex', '0')
  expect(tab('two')).toHaveAttribute('tabindex', '-1')
  expect(tab('three')).toHaveAttribute('tabindex', '-1')
  await user.click(tab('two'))
  expect(tab('one')).toHaveAttribute('tabindex', '-1')
  expect(tab('two')).toHaveAttribute('tabindex', '0')
})

test('other keys are left alone', async () => {
  const user = userEvent.setup()
  render(<Tabs />)
  await user.click(tab('one'))
  await user.keyboard('{ArrowDown}a')
  expect(tab('one')).toHaveAttribute('aria-selected', 'true')
})

test('ArrowDown and ArrowUp move too when upDown is on, as radio groups expect', async () => {
  const user = userEvent.setup()
  render(<Tabs upDown />)
  await user.click(tab('one'))
  await user.keyboard('{ArrowDown}')
  expect(tab('two')).toHaveFocus()
  await user.keyboard('{ArrowUp}{ArrowUp}')
  expect(tab('three')).toHaveAttribute('aria-selected', 'true')
})
