import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { updateProfile } from '@/api/profile'
import DetailsCard from './DetailsCard'

vi.mock('@/api/profile', () => ({ updateProfile: vi.fn() }))

const PROFILE = {
  id: 1,
  full_name: 'Pham Quoc Bao',
  target_role: 'Java Backend Developer',
  english_target: 'IELTS 7.0',
  cv_text: null,
  has_cv: false,
}

function renderCard(profile = PROFILE, onSaved = vi.fn()) {
  render(<DetailsCard profile={profile} onSaved={onSaved} />)
  return { onSaved, user: userEvent.setup() }
}

const save = () => screen.getByRole('button', { name: /Save changes|Saving/ })
const name = () => screen.getByLabelText('Full name')
const role = () => screen.getByLabelText('Target role')

beforeEach(() => {
  updateProfile.mockReset().mockImplementation(async ({ fullName, targetRole, englishTarget }) => ({
    ...PROFILE,
    full_name: fullName,
    target_role: targetRole,
    english_target: englishTarget,
  }))
})

test('shows the saved details with nothing to save', () => {
  renderCard()
  expect(screen.getByRole('heading', { name: 'Your details' })).toBeInTheDocument()
  expect(name()).toHaveValue('Pham Quoc Bao')
  expect(role()).toHaveValue('Java Backend Developer')
  expect(screen.getByRole('radio', { name: 'IELTS 7.0' })).toHaveAttribute('aria-checked', 'true')
  expect(screen.getByText('All changes saved')).toBeInTheDocument()
  expect(save()).toBeDisabled()
})

test('saves the trimmed fields and reports it', async () => {
  const { user, onSaved } = renderCard()
  await user.clear(name())
  await user.type(name(), '  Bao  ')
  expect(screen.getByText('Unsaved changes')).toBeInTheDocument()
  await user.click(save())
  expect(updateProfile).toHaveBeenCalledWith({
    fullName: 'Bao',
    targetRole: 'Java Backend Developer',
    englishTarget: 'IELTS 7.0',
  })
  expect(await screen.findByText('Saved just now')).toBeInTheDocument()
  expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ full_name: 'Bao' }))
  expect(save()).toBeDisabled()
})

test('shows Saving… and sends one request for two quick clicks', async () => {
  let finish
  updateProfile.mockReturnValue(new Promise((resolve) => (finish = resolve)))
  const { user } = renderCard()
  await user.type(name(), '!')
  const button = save()
  await user.click(button)
  await user.click(button)
  expect(button).toHaveTextContent('Saving…')
  expect(updateProfile).toHaveBeenCalledTimes(1)
  finish({ ...PROFILE, full_name: 'Pham Quoc Bao!' })
  expect(await screen.findByText('Saved just now')).toBeInTheDocument()
})

test('a failed save keeps the edits and says so', async () => {
  updateProfile.mockRejectedValue(new Error('offline'))
  const { user } = renderCard()
  await user.clear(name())
  await user.type(name(), 'Bao')
  await user.click(save())
  expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't save your changes. Try again.")
  expect(name()).toHaveValue('Bao')
  expect(screen.getByText('Unsaved changes')).toBeInTheDocument()
})

test('a blank name or role blocks saving', async () => {
  const { user } = renderCard()
  await user.clear(name())
  expect(screen.getByText('Enter your name so reports can address you.')).toBeInTheDocument()
  expect(save()).toBeDisabled()
  await user.type(name(), 'Bao')
  await user.clear(role())
  await user.type(role(), '   ')
  expect(screen.getByText('Enter the role you are preparing for.')).toBeInTheDocument()
  expect(save()).toBeDisabled()
})

test('typing the old value back leaves nothing to save', async () => {
  const { user } = renderCard()
  await user.type(name(), 'x')
  expect(screen.getByText('Unsaved changes')).toBeInTheDocument()
  await user.type(name(), '{Backspace}')
  expect(screen.getByText('All changes saved')).toBeInTheDocument()
  expect(save()).toBeDisabled()
})

test('a missing name shows no error until the field is edited', () => {
  renderCard({ ...PROFILE, full_name: null })
  expect(name()).toHaveValue('')
  expect(screen.queryByText('Enter your name so reports can address you.')).not.toBeInTheDocument()
})

test('a role suggestion fills the field', async () => {
  const { user } = renderCard()
  await user.click(screen.getByRole('button', { name: 'Python Backend Intern' }))
  expect(role()).toHaveValue('Python Backend Intern')
  expect(screen.getByText('Unsaved changes')).toBeInTheDocument()
})

test('the goal chips move with the arrow keys', async () => {
  const { user } = renderCard()
  screen.getByRole('radio', { name: 'IELTS 7.0' }).focus()
  await user.keyboard('{ArrowRight}')
  const next = screen.getByRole('radio', { name: 'IELTS 7.5' })
  expect(next).toHaveAttribute('aria-checked', 'true')
  expect(next).toHaveFocus()
})

test('a stored goal outside the four shows as a fifth chip', () => {
  renderCard({ ...PROFILE, english_target: 'IELTS 6.0' })
  expect(screen.getAllByRole('radio')).toHaveLength(5)
  expect(screen.getByRole('radio', { name: 'IELTS 6.0' })).toHaveAttribute('aria-checked', 'true')
})

test('with no goal stored, the first chip is the Tab stop', () => {
  renderCard({ ...PROFILE, english_target: null })
  expect(screen.getByRole('radio', { name: 'IELTS 6.5' })).toHaveAttribute('tabindex', '0')
})
