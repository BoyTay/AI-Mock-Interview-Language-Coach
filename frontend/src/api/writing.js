import { api } from './client'
import { describeAiError } from '@/utils/aiErrors'

export const TASK_TYPES = { ielts: 'IELTS_TASK2', standup: 'TECH_STANDUP' }

// Grading calls Gemini, which can take longer than the default 15s.
const EVALUATE_TIMEOUT_MS = 60000

export async function fetchPrompt(task) {
  const { data } = await api.get('/english/writing/prompts', { params: { task_type: TASK_TYPES[task] } })
  return data
}

export async function fetchWritingSubmission(id) {
  const { data } = await api.get(`/english/writing/${id}`)
  return data
}

export async function evaluateEssay({ task, promptTopic, essay }) {
  const { data } = await api.post(
    '/english/writing/evaluate',
    { task_type: TASK_TYPES[task], prompt_topic: promptTopic, user_essay: essay },
    { timeout: EVALUATE_TIMEOUT_MS },
  )
  return data
}

// Returns { code, retryAfter, text(secondsLeft?) } with Vietnamese text; see utils/aiErrors.
export function describeError(error) {
  return describeAiError(error, { keptInput: 'Bài viết của bạn' })
}
