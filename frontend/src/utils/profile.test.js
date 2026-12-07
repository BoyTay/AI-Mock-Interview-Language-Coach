import {
  ENGLISH_GOALS,
  MAX_CV_BYTES,
  checkCvFile,
  describeCvError,
  formatCharCount,
  goalOptions,
} from './profile'

const pdf = (name, size) => {
  const file = new File(['%PDF-1.4'], name, { type: 'application/pdf' })
  Object.defineProperty(file, 'size', { value: size })
  return file
}

test('goalOptions keeps the four goals and appends a stored one outside them', () => {
  expect(ENGLISH_GOALS).toEqual(['IELTS 6.5', 'IELTS 7.0', 'IELTS 7.5', 'Tech standup'])
  for (const stored of ['IELTS 7.0', null, '']) expect(goalOptions(stored)).toEqual(ENGLISH_GOALS)
  expect(goalOptions('IELTS 6.0')).toEqual([...ENGLISH_GOALS, 'IELTS 6.0'])
})

test('checkCvFile accepts a PDF up to 5 MB', () => {
  expect(MAX_CV_BYTES).toBe(5 * 1024 * 1024)
  expect(checkCvFile(pdf('cv.docx', 10))).toBe('UNSUPPORTED_FILE_TYPE')
  expect(checkCvFile(pdf('CV.PDF', 10))).toBeNull()
  expect(checkCvFile(pdf('cv.pdf', MAX_CV_BYTES + 1))).toBe('FILE_TOO_LARGE')
  expect(checkCvFile(pdf('cv.pdf', MAX_CV_BYTES))).toBeNull()
})

test.each([
  ['UNSUPPORTED_FILE_TYPE', 'Only PDF files are supported', 'Convert your .docx or image file to PDF, then upload it again.'],
  ['FILE_TOO_LARGE', 'File is larger than 5 MB', 'Compress the PDF or remove embedded images, then try again.'],
  [
    'CV_NO_TEXT_LAYER',
    'No selectable text found',
    'This PDF looks like a scan, so there is no text to read. Export your CV from Word or Google Docs as a PDF and upload it again.',
  ],
  [
    'CV_TOO_LONG',
    'This CV is too long',
    'The file has more than 20 pages or 50,000 characters. Upload a shorter version, ideally one or two pages.',
  ],
  [
    'CV_UNREADABLE',
    "We couldn't open this PDF",
    'The file may be damaged or password-protected. Export it again without a password and upload it.',
  ],
])('describeCvError(%s)', (code, title, message) => {
  expect(describeCvError(code)).toEqual({ title, message, canRetry: false })
})

test('describeCvError reads the code from an API error', () => {
  const error = { response: { status: 422, data: { error: { code: 'CV_TOO_LONG', message: 'x' } } } }
  expect(describeCvError(error).title).toBe('This CV is too long')
})

test('describeCvError treats anything else as a failed upload worth retrying', () => {
  const failed = { title: 'Upload failed', message: 'Check your connection and try again.', canRetry: true }
  expect(describeCvError(new Error('Network Error'))).toEqual(failed)
  expect(describeCvError({ response: { status: 500 } })).toEqual(failed)
})

test('formatCharCount', () => {
  expect(formatCharCount(2184)).toBe('2,184 characters')
  expect(formatCharCount(1)).toBe('1 character')
})
