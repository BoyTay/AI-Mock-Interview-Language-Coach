const EXTENSIONS = { 'audio/webm': 'webm', 'audio/mp4': 'mp4', 'audio/ogg': 'ogg', 'audio/wav': 'wav' }

// The file extension for a recorder MIME type such as "audio/webm;codecs=opus"; the server checks the bytes anyway.
export function extensionFor(mimeType) {
  const base = (mimeType ?? '').split(';')[0].trim().toLowerCase()
  return EXTENSIONS[base] ?? 'webm'
}
