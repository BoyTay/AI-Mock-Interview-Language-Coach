import { api } from './client'
import { describeSpeakingError, evaluateSpeech, fetchSpeakingPrompt } from './speaking'

afterEach(() => vi.restoreAllMocks())

const httpError = (status, body = {}, headers = {}) =>
  Object.assign(new Error('Request failed'), { response: { status, data: body, headers } })

test('fetchSpeakingPrompt asks for a speaking prompt', async () => {
  const data = { id: 'sp-01', prompt: 'Describe your day', min_seconds: 30, max_seconds: 120 }
  const get = vi.spyOn(api, 'get').mockResolvedValue({ data })

  expect(await fetchSpeakingPrompt()).toEqual(data)
  expect(get).toHaveBeenCalledWith('/english/speaking/prompts')
})

describe('evaluateSpeech', () => {
  const send = async (mimeType) => {
    const post = vi.spyOn(api, 'post').mockResolvedValue({ data: { overall_band: 6.5 } })
    const blob = new Blob(['audio'], { type: mimeType })
    const result = await evaluateSpeech({ blob, mimeType, promptText: 'Describe your day', durationSeconds: 42 })
    const [url, form, config] = post.mock.calls[0]
    return { result, url, form, config }
  }

  test('posts the recording and its details with a timeout long enough for the AI', async () => {
    const { result, url, form, config } = await send('audio/webm;codecs=opus')

    expect(result).toEqual({ overall_band: 6.5 })
    expect(url).toBe('/english/speaking/evaluate')
    expect(form).toBeInstanceOf(FormData)
    expect(form.get('audio')).toBeInstanceOf(File)
    expect(form.get('audio').name).toBe('recording.webm')
    expect(form.get('prompt_text')).toBe('Describe your day')
    expect(form.get('duration_seconds')).toBe('42')
    expect(config).toEqual({ timeout: 120000 })
  })

  test.each([
    ['audio/mp4', 'recording.mp4'],
    ['audio/ogg;codecs=opus', 'recording.ogg'],
    ['audio/wav', 'recording.wav'],
    ['audio/x-unknown', 'recording.webm'],
    ['', 'recording.webm'],
  ])('%s is named %s', async (mimeType, name) => {
    const { form } = await send(mimeType)
    expect(form.get('audio').name).toBe(name)
  })
})

describe('describeSpeakingError', () => {
  it('describes errors in Vietnamese and says the recording is kept', () => {
    expect(describeSpeakingError(httpError(504, { error: { code: 'AI_TIMEOUT' } })).text()).toBe(
      'AI phản hồi quá lâu. Vui lòng thử lại. Bản ghi của bạn vẫn được giữ nguyên.',
    )
    expect(describeSpeakingError({ code: 'ECONNABORTED' }).text()).toBe(
      'Máy chủ phản hồi quá lâu. Vui lòng thử lại. Bản ghi của bạn vẫn được giữ nguyên.',
    )
  })

  it.each([
    ['NO_SPEECH_DETECTED', 422, 'Không nghe thấy giọng nói trong bản ghi. Vui lòng ghi âm lại.'],
    ['AUDIO_TOO_SHORT', 422, 'Bản ghi quá ngắn. Hãy nói lâu hơn rồi gửi lại.'],
    ['AUDIO_TOO_LARGE', 413, 'Bản ghi quá lớn để gửi. Hãy ghi một câu trả lời ngắn hơn.'],
    [
      'UNSUPPORTED_AUDIO_TYPE',
      415,
      'Trình duyệt này ghi âm theo định dạng chưa được hỗ trợ. Hãy thử Chrome, Edge, Firefox hoặc Safari bản mới.',
    ],
  ])('%s has its own text', (code, status, expected) => {
    expect(describeSpeakingError(httpError(status, { error: { code } })).text()).toBe(expected)
  })

})
