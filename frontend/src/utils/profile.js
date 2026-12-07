// Matches the server's limit (routes_profile.MAX_CV_BYTES), so an oversized file is refused before it is sent.
export const MAX_CV_BYTES = 5 * 1024 * 1024

export const ROLE_SUGGESTIONS = ['Java Backend Intern', 'Python Backend Intern', 'Java/Python Backend Intern']

// Stored as this text in english_target; the Dashboard reads the band number from it.
export const ENGLISH_GOALS = ['IELTS 6.5', 'IELTS 7.0', 'IELTS 7.5', 'Tech standup']

// A stored goal outside the four is kept as an extra option, so saving the form never drops it.
export function goalOptions(stored) {
  return stored && !ENGLISH_GOALS.includes(stored) ? [...ENGLISH_GOALS, stored] : ENGLISH_GOALS
}

// The same two checks the server makes first, by name and size; the server still checks the content.
export function checkCvFile(file) {
  if (!file.name.toLowerCase().endsWith('.pdf')) return 'UNSUPPORTED_FILE_TYPE'
  if (file.size > MAX_CV_BYTES) return 'FILE_TOO_LARGE'
  return null
}

const CV_ERRORS = {
  UNSUPPORTED_FILE_TYPE: {
    title: 'Only PDF files are supported',
    message: 'Convert your .docx or image file to PDF, then upload it again.',
  },
  FILE_TOO_LARGE: {
    title: 'File is larger than 5 MB',
    message: 'Compress the PDF or remove embedded images, then try again.',
  },
  CV_NO_TEXT_LAYER: {
    title: 'No selectable text found',
    message:
      'This PDF looks like a scan, so there is no text to read. Export your CV from Word or Google Docs as a PDF and upload it again.',
  },
  CV_TOO_LONG: {
    title: 'This CV is too long',
    message: 'The file has more than 20 pages or 50,000 characters. Upload a shorter version, ideally one or two pages.',
  },
  CV_UNREADABLE: {
    title: "We couldn't open this PDF",
    message: 'The file may be damaged or password-protected. Export it again without a password and upload it.',
  },
}

const UPLOAD_FAILED = { title: 'Upload failed', message: 'Check your connection and try again.', canRetry: true }

// Takes an error code or an axios error. Only a failure the file did not cause is worth sending again.
export function describeCvError(codeOrError) {
  const code = typeof codeOrError === 'string' ? codeOrError : codeOrError?.response?.data?.error?.code
  const known = CV_ERRORS[code]
  return known ? { ...known, canRetry: false } : UPLOAD_FAILED
}

export function formatCharCount(n) {
  return `${n.toLocaleString('en-US')} ${n === 1 ? 'character' : 'characters'}`
}
