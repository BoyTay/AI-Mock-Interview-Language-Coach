import { api } from './client'
import { describeAiError } from '@/utils/aiErrors'

// Grading uploads audio and calls Gemini, which can take much longer than the default 15s.
export const EVALUATE_SPEECH_TIMEOUT_MS = 120000

const EXTENSIONS = { 'audio/webm': 'webm', 'audio/mp4': 'mp4', 'audio/ogg': 'ogg', 'audio/wav': 'wav' }

function extensionFor(mimeType) {
  const base = (mimeType ?? '').split(';')[0].trim().toLowerCase()
  return EXTENSIONS[base] ?? 'webm'
}

export async function fetchSpeakingPrompt() {
  const { data } = await api.get('/english/speaking/prompts')
  return data
}

export async function evaluateSpeech({ blob, mimeType, promptText, durationSeconds }) {
  const form = new FormData()
  form.append('audio', new File([blob], `recording.${extensionFor(mimeType)}`, { type: blob.type || mimeType }))
  form.append('prompt_text', promptText)
  form.append('duration_seconds', String(durationSeconds))
  const { data } = await api.post('/english/speaking/evaluate', form, { timeout: EVALUATE_SPEECH_TIMEOUT_MS })
  return data
}

// Returns { code, retryAfter, text(secondsLeft?) } with Vietnamese text; see utils/aiErrors.
export function describeSpeakingError(error) {
  return describeAiError(error, { keptInput: 'Bản ghi của bạn' })
}
