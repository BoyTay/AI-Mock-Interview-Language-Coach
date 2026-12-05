import { api } from './client'
import {
  describeInterviewError,
  fetchAnswerAudio,
  fetchProfile,
  fetchReport,
  finishInterview,
  startInterview,
  submitAnswer,
  submitVoiceAnswer,
} from './interview'

afterEach(() => vi.restoreAllMocks())

const httpError = (status, body = {}, headers = {}) =>
  Object.assign(new Error('Request failed'), { response: { status, data: body, headers } })
const apiError = (code, message = 'x') => ({ error: { code, message } })

test('fetchProfile reads the saved profile', async () => {
  const data = { target_role: 'Java Backend Developer', has_cv: true }
  const get = vi.spyOn(api, 'get').mockResolvedValue({ data })

  expect(await fetchProfile()).toEqual(data)
  expect(get).toHaveBeenCalledWith('/profile')
})

test('startInterview posts the settings in API names with a long timeout', async () => {
  const data = { session_id: 7 }
  const post = vi.spyOn(api, 'post').mockResolvedValue({ data })

  const result = await startInterview({
    targetRole: 'Java Dev',
    jobDescription: 'Spring Boot',
    questionCount: 8,
    difficulties: ['MID'],
  })

  expect(result).toEqual(data)
  expect(post).toHaveBeenCalledWith(
    '/interviews/start',
    { target_role: 'Java Dev', job_description: 'Spring Boot', question_count: 8, difficulties: ['MID'] },
    { timeout: 60000 },
  )
})

test('startInterview leaves out an empty job description and difficulty', async () => {
  const post = vi.spyOn(api, 'post').mockResolvedValue({ data: {} })

  await startInterview({ targetRole: 'Dev', jobDescription: '   ', questionCount: 6, difficulties: null })

  expect(post.mock.calls[0][1]).toEqual({ target_role: 'Dev', question_count: 6 })
})

test('startInterview can pass a cancel signal', async () => {
  const post = vi.spyOn(api, 'post').mockResolvedValue({ data: {} })
  const controller = new AbortController()

  await startInterview({ targetRole: 'Dev', questionCount: 6 }, { signal: controller.signal })

  expect(post.mock.calls[0][2]).toEqual({ timeout: 60000, signal: controller.signal })
})

test('submitAnswer posts the answer to its session', async () => {
  const data = { session_complete: false }
  const post = vi.spyOn(api, 'post').mockResolvedValue({ data })

  expect(await submitAnswer(7, 'My answer')).toEqual(data)
  expect(post).toHaveBeenCalledWith('/interviews/7/answer', { answer: 'My answer' }, { timeout: 90000 })
})

test('finishInterview and fetchReport use the session endpoints', async () => {
  const post = vi.spyOn(api, 'post').mockResolvedValue({ data: { overall_score: 70 } })
  const get = vi.spyOn(api, 'get').mockResolvedValue({ data: { overall_score: 70 } })

  await finishInterview(7)
  await fetchReport(7)

  expect(post).toHaveBeenCalledWith('/interviews/7/finish', null, { timeout: 90000 })
  expect(get).toHaveBeenCalledWith('/interviews/7/report')
})

test('errors are described in Vietnamese and say the answer is kept', () => {
  const described = describeInterviewError(httpError(429, { error: { code: 'RATE_LIMITED', retry_after_seconds: 12, limit: 5 } }))
  expect(described.code).toBe('RATE_LIMITED')
  expect(described.text()).toBe(
    'Bạn đang gửi hơi nhanh. Vui lòng thử lại sau 12 giây. Câu trả lời của bạn vẫn được giữ nguyên.',
  )
  expect(describeInterviewError(httpError(503, { error: { code: 'AI_UNAVAILABLE' } })).text()).toBe(
    'Dịch vụ AI tạm thời không phản hồi. Vui lòng thử lại sau ít phút. Câu trả lời của bạn vẫn được giữ nguyên.',
  )
})

test('interview codes have their own text, without the kept-answer note', () => {
  expect(describeInterviewError(httpError(409, { error: { code: 'NO_ANSWERS' } })).text()).toBe(
    'Bạn chưa trả lời câu nào nên chưa có gì để chấm.',
  )
  expect(describeInterviewError(httpError(404, { error: { code: 'SESSION_NOT_FOUND' } })).text()).toBe(
    'Không tìm thấy phiên phỏng vấn này. Hãy bắt đầu phiên mới.',
  )
  expect(describeInterviewError(httpError(409, { error: { code: 'QUESTION_BANK_EMPTY' } })).text()).toBe(
    'Chưa có câu hỏi phỏng vấn nào. Hãy nhờ người quản trị nạp ngân hàng câu hỏi.',
  )
  expect(describeInterviewError(httpError(422, { error: { code: 'AUDIO_UNREADABLE' } })).text()).toBe(
    'Không đọc được bản ghi. Vui lòng ghi âm lại.',
  )
})

test('fetchAnswerAudio downloads the recording of one answer as a blob, allowing a slow connection', async () => {
  const blob = new Blob(['x'], { type: 'audio/webm' })
  const get = vi.spyOn(api, 'get').mockResolvedValue({ data: blob })
  const signal = new AbortController().signal

  expect(await fetchAnswerAudio(7, 42, { signal })).toBe(blob)
  expect(get).toHaveBeenCalledWith('/interviews/7/answers/42/audio', { responseType: 'blob', signal, timeout: 120000 })
})

test('submitVoiceAnswer posts the recording as multipart audio with the long timeout', async () => {
  const data = { session_complete: false }
  const post = vi.spyOn(api, 'post').mockResolvedValue({ data })

  expect(await submitVoiceAnswer(7, new Blob(['voice'], { type: 'audio/webm' }), 'audio/webm;codecs=opus')).toEqual(data)

  const [url, form, config] = post.mock.calls[0]
  expect(url).toBe('/interviews/7/answer')
  const file = form.get('audio')
  expect(file).toBeInstanceOf(File)
  expect(file.name).toBe('answer.webm')
  expect(config).toEqual({ timeout: 120000 })
})
