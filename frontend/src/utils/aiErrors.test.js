import { describe, expect, it } from 'vitest'
import { describeAiError } from './aiErrors'

function apiError(status, error = {}, headers = {}) {
  return { response: { status, data: { error }, headers } }
}

const cases = [
  [apiError(429, { code: 'AI_BUSY', retry_after_seconds: 37 }), 'AI đang quá tải. Vui lòng thử lại sau 37 giây.'],
  [
    apiError(429, { code: 'AI_QUOTA_EXHAUSTED', retry_after_seconds: 61200 }),
    'Đã hết lượt dùng AI miễn phí hôm nay. Lượt mới có sau khoảng 17 giờ nữa.',
  ],
  [apiError(429, { code: 'RATE_LIMITED', retry_after_seconds: 12, limit: 5 }), 'Bạn đang gửi hơi nhanh. Vui lòng thử lại sau 12 giây.'],
  [
    apiError(429, { code: 'DAILY_LIMIT_REACHED', retry_after_seconds: 3601, limit: 50 }),
    'Bạn đã dùng hết 50 lượt chấm bằng AI trong 24 giờ qua. Thử lại sau khoảng 2 giờ.',
  ],
  [apiError(503, { code: 'AI_UNAVAILABLE' }), 'Dịch vụ AI tạm thời không phản hồi. Vui lòng thử lại sau ít phút.'],
  [apiError(504, { code: 'AI_TIMEOUT' }), 'AI phản hồi quá lâu. Vui lòng thử lại.'],
  [apiError(502, { code: 'AI_INVALID_RESPONSE' }), 'AI trả về kết quả không đọc được. Vui lòng thử lại.'],
  [apiError(503, { code: 'AI_NOT_CONFIGURED' }), 'Máy chủ chưa cấu hình AI đúng cách. Hãy báo cho người quản trị.'],
  [apiError(502, { code: 'AI_REQUEST_REJECTED' }), 'Máy chủ chưa cấu hình AI đúng cách. Hãy báo cho người quản trị.'],
  [{ message: 'Network Error' }, 'Không kết nối được tới máy chủ. Kiểm tra mạng rồi thử lại.'],
  [{ code: 'ECONNABORTED' }, 'Máy chủ phản hồi quá lâu. Vui lòng thử lại.'],
  [apiError(422, { code: 'AUDIO_TOO_LONG' }), 'Bản ghi quá dài. Hãy ghi một câu trả lời ngắn hơn.'],
  [apiError(422, { code: 'AUDIO_TOO_SHORT' }), 'Bản ghi quá ngắn. Hãy nói lâu hơn rồi gửi lại.'],
  [apiError(422, { code: 'AUDIO_UNREADABLE' }), 'Không đọc được bản ghi. Vui lòng ghi âm lại.'],
  [apiError(422, { code: 'NO_SPEECH_DETECTED' }), 'Không nghe thấy giọng nói trong bản ghi. Vui lòng ghi âm lại.'],
  [
    apiError(503, { code: 'AUDIO_PROBE_UNAVAILABLE' }),
    'Máy chủ chưa kiểm tra được bản ghi lúc này. Vui lòng thử lại sau.',
  ],
  [
    apiError(409, { code: 'QUESTION_BANK_EMPTY' }),
    'Chưa có câu hỏi phỏng vấn nào. Hãy nhờ người quản trị nạp ngân hàng câu hỏi.',
  ],
  [apiError(409, { code: 'NO_ANSWERS' }), 'Bạn chưa trả lời câu nào nên chưa có gì để chấm.'],
  [apiError(404, { code: 'SESSION_NOT_FOUND' }), 'Không tìm thấy phiên phỏng vấn này. Hãy bắt đầu phiên mới.'],
  [apiError(500, { code: 'INTERNAL_ERROR' }), 'Đã có lỗi xảy ra. Vui lòng thử lại.'],
]

describe('describeAiError', () => {
  it.each(cases)('maps %# to Vietnamese text', (error, expected) => {
    expect(describeAiError(error).text()).toBe(expected)
  })

  it('exposes code and retryAfter', () => {
    const described = describeAiError(apiError(429, { code: 'AI_BUSY', retry_after_seconds: 37 }))
    expect(described.code).toBe('AI_BUSY')
    expect(described.retryAfter).toBe(37)
  })

  it('reads retry_after from header when body lacks it', () => {
    const described = describeAiError(apiError(429, { code: 'AI_BUSY' }, { 'retry-after': '9' }))
    expect(described.retryAfter).toBe(9)
    expect(described.text()).toBe('AI đang quá tải. Vui lòng thử lại sau 9 giây.')
  })

  it('has no retryAfter when the server named no wait', () => {
    expect(describeAiError(apiError(503, { code: 'AI_UNAVAILABLE' })).retryAfter).toBeNull()
  })

  it('keptInput appended for AI_BUSY, not for AUDIO_UNREADABLE', () => {
    const keptInput = 'Bài viết của bạn'
    expect(describeAiError(apiError(429, { code: 'AI_BUSY', retry_after_seconds: 5 }), { keptInput }).text()).toBe(
      'AI đang quá tải. Vui lòng thử lại sau 5 giây. Bài viết của bạn vẫn được giữ nguyên.',
    )
    expect(describeAiError({ message: 'Network Error' }, { keptInput }).text()).toMatch(/Bài viết của bạn vẫn được giữ nguyên\.$/)
    expect(describeAiError(apiError(422, { code: 'AUDIO_UNREADABLE' }), { keptInput }).text()).toBe(
      'Không đọc được bản ghi. Vui lòng ghi âm lại.',
    )
  })

  it('text(5) shows the live seconds', () => {
    const described = describeAiError(apiError(429, { code: 'AI_BUSY', retry_after_seconds: 37 }))
    expect(described.text(5)).toBe('AI đang quá tải. Vui lòng thử lại sau 5 giây.')
  })

  it('never says "0 giây" when the server named no wait', () => {
    expect(describeAiError(apiError(429, { code: 'AI_BUSY' })).text()).toBe('AI đang quá tải. Vui lòng thử lại sau ít phút.')
    expect(describeAiError(apiError(429, { code: 'RATE_LIMITED' })).text()).toBe(
      'Bạn đang gửi hơi nhanh. Vui lòng thử lại sau ít phút.',
    )
    expect(describeAiError(apiError(429, { code: 'AI_QUOTA_EXHAUSTED' })).text()).toBe(
      'Đã hết lượt dùng AI miễn phí hôm nay. Vui lòng thử lại sau.',
    )
  })

  it.each([
    [429, 'AI đang quá tải. Vui lòng thử lại sau ít phút.'],
    [502, 'AI trả về kết quả không đọc được. Vui lòng thử lại.'],
    [503, 'Dịch vụ AI tạm thời không phản hồi. Vui lòng thử lại sau ít phút.'],
    [504, 'AI phản hồi quá lâu. Vui lòng thử lại.'],
    [413, 'Bản ghi quá lớn để gửi. Hãy ghi một câu trả lời ngắn hơn.'],
  ])('a %i without a code still gets its own text', (status, expected) => {
    expect(describeAiError({ response: { status, data: '<html>proxy</html>', headers: {} } }).text()).toBe(expected)
  })

  it('text(0) says the wait is over', () => {
    const described = describeAiError(apiError(429, { code: 'RATE_LIMITED', retry_after_seconds: 51 }), {
      keptInput: 'Bài viết của bạn',
    })
    expect(described.text(0)).toBe('Bạn có thể thử lại ngay bây giờ. Bài viết của bạn vẫn được giữ nguyên.')
  })
})
