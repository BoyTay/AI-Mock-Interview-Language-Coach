import { api } from './client'
import { describeAiError } from '@/utils/aiErrors'
import { extensionFor } from '@/utils/audio'

// Starting runs retrieval (an embedding call) and answering/finishing call Gemini,
// so all of them can take longer than the default 15s.
const START_TIMEOUT_MS = 60000
const AI_TIMEOUT_MS = 90000
// A recording can be up to 10 MB, which takes longer than the default 15s on a slow connection.
const AUDIO_TIMEOUT_MS = 120000

export async function fetchProfile() {
  const { data } = await api.get('/profile')
  return data
}

export async function startInterview({ targetRole, jobDescription, questionCount, difficulties }, { signal } = {}) {
  const body = { target_role: targetRole, question_count: questionCount }
  if (jobDescription?.trim()) body.job_description = jobDescription
  if (difficulties?.length) body.difficulties = difficulties
  const config = signal ? { timeout: START_TIMEOUT_MS, signal } : { timeout: START_TIMEOUT_MS }
  const { data } = await api.post('/interviews/start', body, config)
  return data
}

export async function submitAnswer(sessionId, answer) {
  const { data } = await api.post(`/interviews/${sessionId}/answer`, { answer }, { timeout: AI_TIMEOUT_MS })
  return data
}

// A spoken answer: the recording goes up as multipart field `audio`; Gemini transcribes and grades it.
export async function submitVoiceAnswer(sessionId, blob, mimeType) {
  const form = new FormData()
  form.append('audio', new File([blob], `answer.${extensionFor(mimeType)}`, { type: blob.type || mimeType }))
  const { data } = await api.post(`/interviews/${sessionId}/answer`, form, { timeout: AUDIO_TIMEOUT_MS })
  return data
}

export async function finishInterview(sessionId) {
  const { data } = await api.post(`/interviews/${sessionId}/finish`, null, { timeout: AI_TIMEOUT_MS })
  return data
}

export async function fetchReport(sessionId) {
  const { data } = await api.get(`/interviews/${sessionId}/report`)
  return data
}

// The recording of one spoken answer. Fetched (not linked) so the same bytes feed the player and the waveform.
export async function fetchAnswerAudio(sessionId, messageId, { signal } = {}) {
  const { data } = await api.get(`/interviews/${sessionId}/answers/${messageId}/audio`, {
    responseType: 'blob',
    signal,
    timeout: AUDIO_TIMEOUT_MS,
  })
  return data
}

// Returns { code, retryAfter, text(secondsLeft?) } with Vietnamese text; see utils/aiErrors.
export function describeInterviewError(error) {
  return describeAiError(error, { keptInput: 'Câu trả lời của bạn' })
}
