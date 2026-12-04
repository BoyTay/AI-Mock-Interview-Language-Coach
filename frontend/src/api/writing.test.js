import { api } from './client'
import { describeError, evaluateEssay, fetchPrompt, TASK_TYPES } from './writing'

afterEach(() => vi.restoreAllMocks())

const httpError = (status, body = {}, headers = {}) =>
  Object.assign(new Error('Request failed'), { response: { status, data: body, headers } })

test('maps each UI task to its API task type', () => {
  expect(TASK_TYPES).toEqual({ ielts: 'IELTS_TASK2', standup: 'TECH_STANDUP' })
})

test('fetchPrompt asks for a prompt of the given task type', async () => {
  const data = { id: 'task2-01', prompt: 'Some prompt', min_words: 250, max_words: null, suggested_minutes: 40 }
  const get = vi.spyOn(api, 'get').mockResolvedValue({ data })

  expect(await fetchPrompt('ielts')).toEqual(data)
  expect(get).toHaveBeenCalledWith('/english/writing/prompts', { params: { task_type: 'IELTS_TASK2' } })
})

test('evaluateEssay posts the essay with a timeout long enough for the AI', async () => {
  const data = { overall_band: 7 }
  const post = vi.spyOn(api, 'post').mockResolvedValue({ data })

  expect(await evaluateEssay({ task: 'standup', promptTopic: 'Topic', essay: 'My essay' })).toEqual(data)
  expect(post).toHaveBeenCalledWith(
    '/english/writing/evaluate',
    { task_type: 'TECH_STANDUP', prompt_topic: 'Topic', user_essay: 'My essay' },
    { timeout: 60000 },
  )
})

test('errors are described in Vietnamese and say the essay is kept', () => {
  const described = describeError(httpError(429, { error: { code: 'AI_BUSY', retry_after_seconds: 30 } }))
  expect(described.retryAfter).toBe(30)
  expect(described.text()).toBe('AI đang quá tải. Vui lòng thử lại sau 30 giây. Bài viết của bạn vẫn được giữ nguyên.')
  expect(describeError(Object.assign(new Error('Network Error'), { request: {} })).text()).toBe(
    'Không kết nối được tới máy chủ. Kiểm tra mạng rồi thử lại. Bài viết của bạn vẫn được giữ nguyên.',
  )
})

test('a per-user limit names the limit', () => {
  const described = describeError(
    httpError(429, { error: { code: 'DAILY_LIMIT_REACHED', retry_after_seconds: 7200, limit: 50 } }),
  )
  expect(described.text()).toBe(
    'Bạn đã dùng hết 50 lượt chấm bằng AI trong 24 giờ qua. Thử lại sau khoảng 2 giờ. Bài viết của bạn vẫn được giữ nguyên.',
  )
})

test('an empty essay and other validation errors have their own text', () => {
  expect(describeError(httpError(422, { error: { code: 'EMPTY_SUBMISSION' } })).text()).toBe(
    'Bài viết đang trống. Hãy viết bài rồi gửi lại.',
  )
  expect(describeError(httpError(422, { error: { code: 'VALIDATION_ERROR' } })).text()).toBe(
    'Nội dung gửi lên chưa hợp lệ. Hãy kiểm tra lại rồi gửi lại.',
  )
})

test('anything else falls back to a generic message', () => {
  expect(describeError(httpError(500)).text()).toBe('Đã có lỗi xảy ra. Vui lòng thử lại.')
})
