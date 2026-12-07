import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import { fetchProfile, uploadCv } from '@/api/profile'
import { routes } from '@/routes'

vi.mock('@/api/profile', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchProfile: vi.fn(),
  updateProfile: vi.fn(),
  uploadCv: vi.fn(),
}))

const PROFILE = {
  id: 1,
  full_name: 'Pham Quoc Bao',
  target_role: 'Java Backend Developer',
  english_target: 'IELTS 7.0',
  cv_text: null,
  has_cv: false,
}

function renderPage() {
  const router = createMemoryRouter(routes, { initialEntries: ['/profile'] })
  render(<RouterProvider router={router} />)
  return userEvent.setup()
}

beforeEach(() => {
  fetchProfile.mockReset().mockResolvedValue(PROFILE)
  uploadCv.mockReset()
})

test('shows a loading status first', () => {
  fetchProfile.mockReturnValue(new Promise(() => {}))
  renderPage()
  expect(screen.getByRole('heading', { level: 1, name: 'CV & JD Profile' })).toBeInTheDocument()
  expect(screen.getByRole('status')).toHaveTextContent('Loading profile')
})

test('shows both cards with the saved profile', async () => {
  renderPage()
  expect(await screen.findByRole('region', { name: 'Your details' })).toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'Your CV' })).toBeInTheDocument()
  expect(screen.getByLabelText('Full name')).toHaveValue('Pham Quoc Bao')
  expect(
    screen.getByText('The interviewer reads your CV and target role before it writes each question. Keep both current.'),
  ).toBeInTheDocument()
})

test('a failed load offers to try again', async () => {
  fetchProfile.mockReset().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(PROFILE)
  const user = renderPage()
  expect(await screen.findByRole('alert')).toHaveTextContent(
    "Couldn't load your profile. Check your connection and try again.",
  )
  await user.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByRole('region', { name: 'Your details' })).toBeInTheDocument()
})

test('after an upload the profile is loaded again for the whole text', async () => {
  uploadCv.mockResolvedValue({ char_count: 5, preview: 'ALEX' })
  fetchProfile
    .mockResolvedValueOnce(PROFILE)
    .mockResolvedValueOnce({ ...PROFILE, cv_text: 'ALEX NGUYEN\nJava Backend Developer', has_cv: true })
  const user = renderPage()
  await screen.findByRole('region', { name: 'Your CV' })
  await user.upload(screen.getByLabelText('Choose PDF file'), new File(['%PDF-1.4'], 'cv.pdf', { type: 'application/pdf' }))
  expect(await screen.findByLabelText('Extracted CV text, scrollable')).toHaveTextContent('ALEX NGUYEN Java Backend Developer')
  expect(fetchProfile).toHaveBeenCalledTimes(2)
})
