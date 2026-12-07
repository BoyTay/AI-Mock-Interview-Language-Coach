import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { uploadCv } from '@/api/profile'
import CvCard from './CvCard'

vi.mock('@/api/profile', () => ({ uploadCv: vi.fn() }))

const OLD_TEXT = 'PHAM QUOC BAO\nSKILLS'
const NEW_TEXT = 'ALEX NGUYEN\nJava Backend Developer'

const file = (name = 'cv.pdf', size) => {
  const f = new File(['%PDF-1.4'], name, { type: 'application/pdf' })
  if (size) Object.defineProperty(f, 'size', { value: size })
  return f
}
const apiError = (code) => ({ response: { status: 422, data: { error: { code, message: 'x' } } } })

function renderCard({ cvText = null, onUploaded = vi.fn().mockResolvedValue(NEW_TEXT) } = {}) {
  // applyAccept: false lets a .docx through the input, as a browser's "All files" option does.
  const user = userEvent.setup({ applyAccept: false })
  render(<CvCard cvText={cvText} onUploaded={onUploaded} />)
  return { user, onUploaded }
}

const pick = (user, f = file()) => user.upload(screen.getByLabelText('Choose PDF file'), f)
const extracted = () => screen.getByLabelText('Extracted CV text, scrollable')

beforeEach(() => {
  uploadCv.mockReset().mockResolvedValue({ char_count: 34, preview: 'ALEX NGUYEN' })
})

test('with no CV, asks for one', () => {
  renderCard()
  expect(screen.getByRole('heading', { name: 'Your CV' })).toBeInTheDocument()
  expect(screen.getByText('Drop your CV here')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Choose PDF' })).toBeInTheDocument()
})

test('a stored CV shows its text', () => {
  renderCard({ cvText: OLD_TEXT })
  expect(screen.getByText('Your CV', { selector: 'span' })).toBeInTheDocument()
  expect(screen.getByText('20 characters')).toBeInTheDocument()
  expect(screen.getByText('Text extracted')).toBeInTheDocument()
  expect(extracted()).toHaveTextContent('PHAM QUOC BAO SKILLS')
  expect(screen.getByRole('button', { name: 'Replace' })).toBeInTheDocument()
})

test('uploading shows progress, then the new text with the file name', async () => {
  let finish
  uploadCv.mockReturnValue(new Promise((resolve) => (finish = resolve)))
  const { user, onUploaded } = renderCard()
  await pick(user, file('alex-cv.pdf'))
  expect(screen.getByRole('status')).toHaveTextContent('Reading your CV. This takes a few seconds.')
  expect(screen.getByText('alex-cv.pdf')).toBeInTheDocument()
  finish({ char_count: 34, preview: 'ALEX NGUYEN' })
  expect(await screen.findByLabelText('Extracted CV text, scrollable')).toHaveTextContent('ALEX NGUYEN Java Backend Developer')
  expect(onUploaded).toHaveBeenCalledTimes(1)
  expect(screen.getByText('alex-cv.pdf')).toBeInTheDocument()
  expect(screen.getByText('34 characters')).toBeInTheDocument()
})

test('if reloading the profile fails, the upload reply is shown', async () => {
  const { user } = renderCard({ onUploaded: vi.fn().mockRejectedValue(new Error('offline')) })
  uploadCv.mockResolvedValue({ char_count: 2184, preview: 'ALEX NGUYEN preview' })
  await pick(user)
  expect(await screen.findByLabelText('Extracted CV text, scrollable')).toHaveTextContent('ALEX NGUYEN preview')
  expect(screen.getByText('2,184 characters')).toBeInTheDocument()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

test.each([
  ['cv.docx', undefined, 'Only PDF files are supported'],
  ['cv.pdf', 6 * 1024 * 1024, 'File is larger than 5 MB'],
])('%s is refused before sending', async (name, size, title) => {
  const { user } = renderCard()
  await pick(user, file(name, size))
  expect(screen.getByRole('alert')).toHaveTextContent(title)
  expect(uploadCv).not.toHaveBeenCalled()
})

test.each([
  ['CV_NO_TEXT_LAYER', 'No selectable text found'],
  ['CV_TOO_LONG', 'This CV is too long'],
  ['CV_UNREADABLE', "We couldn't open this PDF"],
  ['UNSUPPORTED_FILE_TYPE', 'Only PDF files are supported'],
  ['FILE_TOO_LARGE', 'File is larger than 5 MB'],
])('the server refusing with %s says why', async (code, title) => {
  uploadCv.mockRejectedValue(apiError(code))
  const { user } = renderCard()
  await pick(user)
  expect(await screen.findByRole('alert')).toHaveTextContent(title)
  expect(screen.getByRole('button', { name: 'Choose another PDF' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
})

test('a network error offers to send the same file again', async () => {
  uploadCv.mockRejectedValueOnce(new Error('Network Error'))
  const { user } = renderCard()
  const f = file()
  await pick(user, f)
  expect(await screen.findByRole('alert')).toHaveTextContent('Upload failed')
  await user.click(screen.getByRole('button', { name: 'Try again' }))
  expect(uploadCv).toHaveBeenCalledTimes(2)
  expect(uploadCv).toHaveBeenLastCalledWith(f)
  expect(await screen.findByLabelText('Extracted CV text, scrollable')).toBeInTheDocument()
})

test('Keep current CV goes back to the stored text', async () => {
  uploadCv.mockRejectedValue(apiError('CV_NO_TEXT_LAYER'))
  const { user } = renderCard({ cvText: OLD_TEXT })
  await pick(user)
  await user.click(await screen.findByRole('button', { name: 'Keep current CV' }))
  expect(extracted()).toHaveTextContent('PHAM QUOC BAO SKILLS')
})

test('with no stored CV there is nothing to keep', async () => {
  uploadCv.mockRejectedValue(apiError('CV_NO_TEXT_LAYER'))
  const { user } = renderCard()
  await pick(user)
  await screen.findByRole('alert')
  expect(screen.queryByRole('button', { name: 'Keep current CV' })).not.toBeInTheDocument()
})

test('picking the same file twice in a row uploads it twice', async () => {
  uploadCv.mockRejectedValue(apiError('CV_UNREADABLE'))
  const { user } = renderCard()
  const f = file()
  await pick(user, f)
  await screen.findByRole('alert')
  await pick(user, f)
  await screen.findByRole('alert')
  expect(uploadCv).toHaveBeenCalledTimes(2)
})

const drop = (target, f) => fireEvent.drop(target, { dataTransfer: { files: [f], types: ['Files'] } })

test('a file dropped on the zone is uploaded', async () => {
  renderCard()
  const f = file()
  drop(screen.getByText('Drop your CV here'), f)
  expect(await screen.findByLabelText('Extracted CV text, scrollable')).toBeInTheDocument()
  expect(uploadCv).toHaveBeenCalledWith(f)
})

test('a file dropped on a stored CV replaces it instead of opening in the browser', async () => {
  renderCard({ cvText: OLD_TEXT })
  const f = file()
  const notCancelled = drop(extracted(), f)
  expect(notCancelled).toBe(false)
  expect(await screen.findByText('34 characters')).toBeInTheDocument()
  expect(screen.getByText('cv.pdf')).toBeInTheDocument()
  expect(uploadCv).toHaveBeenCalledWith(f)
})

test('a file dropped while uploading is ignored, not opened', async () => {
  uploadCv.mockReturnValue(new Promise(() => {}))
  const { user } = renderCard()
  await pick(user)
  expect(drop(screen.getByRole('region', { name: 'Your CV' }), file('other.pdf'))).toBe(false)
  expect(uploadCv).toHaveBeenCalledTimes(1)
})

test('progress and success are announced', async () => {
  let finish
  uploadCv.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)))
  const { user } = renderCard()
  const status = screen.getByRole('status')
  expect(status).toHaveTextContent('')
  await pick(user)
  expect(status).toHaveTextContent('Reading your CV. This takes a few seconds.')
  expect(screen.getByRole('progressbar', { name: 'Reading your CV' })).toBeInTheDocument()
  await act(async () => finish({ char_count: 34, preview: 'ALEX' }))
  expect(status).toHaveTextContent('CV uploaded. 34 characters.')
})

test('focus follows the card when its view changes', async () => {
  uploadCv.mockRejectedValueOnce(apiError('CV_NO_TEXT_LAYER'))
  const { user } = renderCard({ cvText: OLD_TEXT })
  await pick(user)
  expect(await screen.findByRole('alert')).toHaveFocus()
  await user.click(screen.getByRole('button', { name: 'Keep current CV' }))
  expect(extracted()).toHaveFocus()
  await pick(user)
  expect(await screen.findByLabelText('Extracted CV text, scrollable')).toHaveFocus()
})

test('nothing takes focus on first render', () => {
  renderCard({ cvText: OLD_TEXT })
  expect(document.body).toHaveFocus()
})
