// Turns an API error into Vietnamese text for the AI screens (Writing, Speaking, Interview).
// The server's `message` is English and meant for /docs; we show our own text, chosen by `code`.

const NETWORK = 'Không kết nối được tới máy chủ. Kiểm tra mạng rồi thử lại.'
const BROWSER_TIMEOUT = 'Máy chủ phản hồi quá lâu. Vui lòng thử lại.'
const FALLBACK = 'Đã có lỗi xảy ra. Vui lòng thử lại.'
const READY = 'Bạn có thể thử lại ngay bây giờ.'
const NOT_CONFIGURED = 'Máy chủ chưa cấu hình AI đúng cách. Hãy báo cho người quản trị.'

const hours = (seconds) => Math.max(1, Math.ceil(seconds / 3600))

// Codes whose text gets "… vẫn được giữ nguyên." appended: the user's input survived and can be sent again.
const KEEPS_INPUT = new Set([
  'NETWORK',
  'BROWSER_TIMEOUT',
  'AI_BUSY',
  'AI_QUOTA_EXHAUSTED',
  'AI_UNAVAILABLE',
  'AI_TIMEOUT',
  'AI_INVALID_RESPONSE',
  'AI_NOT_CONFIGURED',
  'AI_REQUEST_REJECTED',
  'RATE_LIMITED',
  'DAILY_LIMIT_REACHED',
])

const TEXT = {
  AI_BUSY: ({ n }) => `AI đang quá tải. Vui lòng thử lại sau ${n ? `${n} giây` : 'ít phút'}.`,
  AI_QUOTA_EXHAUSTED: ({ n }) =>
    `Đã hết lượt dùng AI miễn phí hôm nay. ${n ? `Lượt mới có sau khoảng ${hours(n)} giờ nữa.` : 'Vui lòng thử lại sau.'}`,
  RATE_LIMITED: ({ n }) => `Bạn đang gửi hơi nhanh. Vui lòng thử lại sau ${n ? `${n} giây` : 'ít phút'}.`,
  DAILY_LIMIT_REACHED: ({ n, limit }) =>
    `Bạn đã dùng hết ${limit ? `${limit} ` : ''}lượt chấm bằng AI trong 24 giờ qua. ${
      n ? `Thử lại sau khoảng ${hours(n)} giờ.` : 'Vui lòng thử lại sau.'
    }`,
  AI_UNAVAILABLE: () => 'Dịch vụ AI tạm thời không phản hồi. Vui lòng thử lại sau ít phút.',
  AI_TIMEOUT: () => 'AI phản hồi quá lâu. Vui lòng thử lại.',
  AI_INVALID_RESPONSE: () => 'AI trả về kết quả không đọc được. Vui lòng thử lại.',
  AI_NOT_CONFIGURED: () => NOT_CONFIGURED,
  AI_REQUEST_REJECTED: () => NOT_CONFIGURED,
  NETWORK: () => NETWORK,
  BROWSER_TIMEOUT: () => BROWSER_TIMEOUT,
  NO_ANSWERS: () => 'Bạn chưa trả lời câu nào nên chưa có gì để chấm.',
  SESSION_NOT_FOUND: () => 'Không tìm thấy phiên phỏng vấn này. Hãy bắt đầu phiên mới.',
  AUDIO_TOO_LONG: () => 'Bản ghi quá dài. Hãy ghi một câu trả lời ngắn hơn.',
  AUDIO_TOO_SHORT: () => 'Bản ghi quá ngắn. Hãy nói lâu hơn rồi gửi lại.',
  AUDIO_UNREADABLE: () => 'Không đọc được bản ghi. Vui lòng ghi âm lại.',
  NO_SPEECH_DETECTED: () => 'Không nghe thấy giọng nói trong bản ghi. Vui lòng ghi âm lại.',
  AUDIO_PROBE_UNAVAILABLE: () => 'Máy chủ chưa kiểm tra được bản ghi lúc này. Vui lòng thử lại sau.',
  QUESTION_BANK_EMPTY: () => 'Chưa có câu hỏi phỏng vấn nào. Hãy nhờ người quản trị nạp ngân hàng câu hỏi.',
  // Codes the describers handled before #37 that the plan's table did not list.
  AUDIO_TOO_LARGE: () => 'Bản ghi quá lớn để gửi. Hãy ghi một câu trả lời ngắn hơn.',
  UNSUPPORTED_AUDIO_TYPE: () =>
    'Trình duyệt này ghi âm theo định dạng chưa được hỗ trợ. Hãy thử Chrome, Edge, Firefox hoặc Safari bản mới.',
  EMPTY_SUBMISSION: () => 'Bài viết đang trống. Hãy viết bài rồi gửi lại.',
  VALIDATION_ERROR: () => 'Nội dung gửi lên chưa hợp lệ. Hãy kiểm tra lại rồi gửi lại.',
}

// A response without our error body (a proxy page, an old server) is still described by its status.
const CODE_BY_STATUS = {
  413: 'AUDIO_TOO_LARGE',
  415: 'UNSUPPORTED_AUDIO_TYPE',
  429: 'AI_BUSY',
  502: 'AI_INVALID_RESPONSE',
  503: 'AI_UNAVAILABLE',
  504: 'AI_TIMEOUT',
}

function seconds(value) {
  const n = Number.parseInt(value, 10)
  return Number.isFinite(n) && n > 0 ? n : null
}

export function describeAiError(error, { keptInput } = {}) {
  const response = error?.response
  let code
  let retryAfter = null
  let limit = null
  if (!response) {
    code = error?.code === 'ECONNABORTED' ? 'BROWSER_TIMEOUT' : 'NETWORK'
  } else {
    const body = (typeof response.data === 'object' && response.data?.error) || {}
    code = body.code ?? CODE_BY_STATUS[response.status] ?? 'UNKNOWN'
    retryAfter = seconds(body.retry_after_seconds) ?? seconds(response.headers?.['retry-after'])
    limit = body.limit ?? null
  }
  const render = TEXT[code] ?? (() => FALLBACK)
  const suffix = keptInput && KEEPS_INPUT.has(code) ? ` ${keptInput} vẫn được giữ nguyên.` : ''
  return {
    code,
    retryAfter,
    // `secondsLeft` is the live countdown: omitted → the server's wait, 0 → the wait is over.
    text(secondsLeft) {
      if (secondsLeft === 0 && retryAfter) return READY + suffix
      const n = secondsLeft ?? retryAfter ?? 0
      return render({ n, limit }) + suffix
    },
  }
}
