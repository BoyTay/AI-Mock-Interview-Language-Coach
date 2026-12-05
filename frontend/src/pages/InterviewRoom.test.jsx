import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { finishInterview, submitAnswer, submitVoiceAnswer } from '@/api/interview'
import { createSession, loadSession, saveSession } from '@/utils/interviewSession'
import { installFakeSpeech } from '@/test/fakeSpeech'
import InterviewRoom from './InterviewRoom'

vi.mock('@/api/interview', async (importOriginal) => ({
  ...(await importOriginal()),
  submitAnswer: vi.fn(),
  submitVoiceAnswer: vi.fn(),
  finishInterview: vi.fn(),
}))

vi.mock('@/components/interview/AudioPlayer', () => ({
  default: ({ label, messageId }) => <div data-testid="player" data-label={label} data-message-id={messageId ?? ''} />,
}))

class FakeRecorder {
  static isTypeSupported = () => true

  constructor(stream, options = {}) {
    this.mimeType = options.mimeType ?? ''
    this.state = 'inactive'
  }

  start() {
    this.state = 'recording'
  }

  stop() {
    this.state = 'inactive'
    this.ondataavailable?.({ data: new Blob(['voice'], { type: this.mimeType }) })
    this.onstop?.()
  }
}

beforeEach(() => {
  const getUserMedia = vi.fn(async () => ({ getTracks: () => [{ stop: vi.fn() }] }))
  Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia }, configurable: true })
  vi.stubGlobal('MediaRecorder', FakeRecorder)
})

afterEach(() => {
  delete navigator.mediaDevices
  vi.unstubAllGlobals()
})

const question = (overrides = {}) => ({
  message_id: 1,
  type: 'MAIN_QUESTION',
  text: 'What is an index?',
  category: 'SQL',
  difficulty: 'MID',
  index: 1,
  total: 6,
  ...overrides,
})

const seed = (overrides = {}) =>
  saveSession({
    ...createSession({ started: { session_id: 7, question: question() }, role: 'Java Backend Developer', now: Date.now() }),
    ...overrides,
  })

function Where() {
  const location = useLocation()
  return <p>At {location.pathname}</p>
}

function renderRoom(path = '/interview/7') {
  const user = userEvent.setup()
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/interview/:sessionId" element={<InterviewRoom />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  )
  return user
}

const answerBox = () => screen.getByLabelText('Type your answer')
const send = () => screen.getByRole('button', { name: /Send answer|Sending/ })
const log = () => within(screen.getByRole('log', { name: 'Live transcript' }))
const next = (overrides = {}, complete = false) => ({
  evaluation: {},
  next_question: complete ? null : question({ message_id: 2, text: 'What is a join?', index: 2, ...overrides }),
  session_complete: complete,
})
const httpError = (status, headers = {}) =>
  Object.assign(new Error('x'), { response: { status, data: {}, headers } })

beforeEach(() => {
  sessionStorage.clear()
  submitAnswer.mockReset()
  finishInterview.mockReset()
  seed()
})

test('shows the role, the question counter, the progress and the question', () => {
  const { container } = render(
    <MemoryRouter initialEntries={['/interview/7']}>
      <Routes>
        <Route path="/interview/:sessionId" element={<InterviewRoom />} />
      </Routes>
    </MemoryRouter>,
  )

  expect(screen.getByText('Java Backend Developer')).toBeInTheDocument()
  expect(screen.getByText('Question 1 of 6')).toBeInTheDocument()
  const bars = container.querySelector('[aria-label="Progress: 0 answered, question 1 in progress"]')
  expect(bars.children).toHaveLength(6)
  expect(screen.getByRole('heading', { level: 2, name: 'What is an index?' })).toBeInTheDocument()
  expect(screen.getByText('SQL', { selector: 'span.font-mono' })).toBeInTheDocument()
})

test('the transcript starts with the first question awaiting an answer', () => {
  renderRoom()

  expect(log().getAllByRole('article')).toHaveLength(1)
  expect(log().getByText('What is an index?')).toBeInTheDocument()
  expect(log().getByText(/awaiting your answer/)).toBeInTheDocument()
})

test('the elapsed timer continues from when the session started and ticks', () => {
  vi.useFakeTimers()
  try {
    seed({ startedAt: Date.now() - 125000 })
    renderRoom()
    const timer = screen.getByRole('timer', { name: 'Elapsed time' })
    expect(timer).toHaveTextContent('02:05')
    act(() => vi.advanceTimersByTime(2000))
    expect(timer).toHaveTextContent('02:07')
  } finally {
    vi.useRealTimers()
  }
})

async function recordVoice(user) {
  await user.click(screen.getByRole('button', { name: 'Voice' }))
  await user.click(screen.getByRole('button', { name: 'Start recording' }))
  await user.click(await screen.findByRole('button', { name: 'Stop recording' }))
}

const voiceResponse = (overrides = {}) => ({
  ...next(),
  voice: {
    message_id: 41,
    transcript: 'An index speeds up reads.',
    fluency_score: 70,
    pronunciation_notes: '',
    filler_words: [],
  },
  ...overrides,
})

test('the room opens on the text answer box and the Voice tab can send a recording', async () => {
  submitVoiceAnswer.mockResolvedValue(voiceResponse())
  const user = renderRoom()

  expect(answerBox()).toBeInTheDocument()
  await recordVoice(user)
  expect(send()).toBeEnabled()
  await user.click(send())

  expect(submitVoiceAnswer).toHaveBeenCalledWith(7, expect.any(Blob), 'audio/webm;codecs=opus')
  expect(submitAnswer).not.toHaveBeenCalled()
})

test('a voice answer shows its transcript and player, then the next question', async () => {
  submitVoiceAnswer.mockResolvedValue(voiceResponse())
  const user = renderRoom()
  await recordVoice(user)

  await user.click(send())

  expect(await screen.findByText('Question 2 of 6')).toBeInTheDocument()
  const answer = log().getByText('An index speeds up reads.').closest('article')
  expect(within(answer).getByText(/^Voice · /)).toBeInTheDocument()
  expect(within(answer).getByTestId('player')).toHaveAttribute('data-label', 'Your answer')
  expect(within(answer).getByTestId('player')).toHaveAttribute('data-message-id', '41')
  expect(log().getByText('What is a join?')).toBeInTheDocument()
})

test('a voice answer survives a reload', async () => {
  submitVoiceAnswer.mockResolvedValue(voiceResponse())
  const user = renderRoom()
  await recordVoice(user)
  await user.click(send())
  await screen.findByText('Question 2 of 6')

  cleanup()
  renderRoom()

  const answer = log().getByText('An index speeds up reads.').closest('article')
  expect(within(answer).getByTestId('player')).toHaveAttribute('data-message-id', '41')
})

test('a failed voice send keeps the recording and shows the Vietnamese error', async () => {
  submitVoiceAnswer.mockRejectedValueOnce(
    Object.assign(new Error('x'), { response: { status: 503, data: { error: { code: 'AI_UNAVAILABLE' } }, headers: {} } }),
  )
  const user = renderRoom()
  await recordVoice(user)

  await user.click(send())

  expect(await screen.findByRole('alert')).toHaveTextContent('Dịch vụ AI tạm thời không phản hồi')
  expect(send()).toBeEnabled()
  expect(screen.getByRole('button', { name: 'Re-record' })).toBeEnabled()
})

test('the code block can be added and removed', async () => {
  const user = renderRoom()
  const toggle = screen.getByRole('button', { name: 'Code block' })
  expect(screen.queryByLabelText('Code snippet')).not.toBeInTheDocument()

  await user.click(toggle)
  expect(screen.getByLabelText('Code snippet')).toBeInTheDocument()
  expect(toggle).toHaveAttribute('aria-pressed', 'true')

  await user.click(toggle)
  expect(screen.queryByLabelText('Code snippet')).not.toBeInTheDocument()
})

test('the hint area is not shown because the API gives no hints', () => {
  renderRoom()

  expect(screen.queryByRole('button', { name: /Hint/ })).not.toBeInTheDocument()
})

test('sending is disabled while the answer is empty', async () => {
  const user = renderRoom()
  expect(send()).toBeDisabled()

  await user.type(answerBox(), '   ')
  expect(send()).toBeDisabled()

  await user.type(answerBox(), 'Real words')
  expect(send()).toBeEnabled()
})

test('sending an answer shows it, then the next question and moves the counter on', async () => {
  submitAnswer.mockResolvedValue(next())
  const user = renderRoom()

  await user.type(answerBox(), 'It speeds up reads.')
  await user.click(send())

  expect(submitAnswer).toHaveBeenCalledWith(7, 'It speeds up reads.')
  expect(await screen.findByText('Question 2 of 6')).toBeInTheDocument()
  expect(log().getAllByRole('article')).toHaveLength(3)
  expect(log().getByText('It speeds up reads.')).toBeInTheDocument()
  expect(screen.getByRole('heading', { level: 2, name: 'What is a join?' })).toBeInTheDocument()
  expect(answerBox()).toHaveValue('')
  expect(loadSession(7).transcript).toHaveLength(3)
})

test('a code snippet is sent in a fenced block after the text', async () => {
  submitAnswer.mockResolvedValue(next())
  const user = renderRoom()

  await user.type(answerBox(), 'Use a composite index.')
  await user.click(screen.getByRole('button', { name: 'Code block' }))
  await user.type(screen.getByLabelText('Code snippet'), 'CREATE INDEX i ON t (a);')
  await user.click(send())

  expect(submitAnswer).toHaveBeenCalledWith(7, 'Use a composite index.\n\n```\nCREATE INDEX i ON t (a);\n```')
})

test('while the AI is working the room shows it and blocks a second send', async () => {
  let resolve
  submitAnswer.mockReturnValue(new Promise((r) => (resolve = r)))
  const user = renderRoom()
  await user.type(answerBox(), 'My answer')

  await user.click(send())

  expect(screen.getByRole('status')).toHaveTextContent(/AI is thinking/i)
  expect(send()).toBeDisabled()
  expect(send()).toHaveTextContent('Sending')

  await act(async () => resolve(next()))

  await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument())
})

test('a follow-up is labelled and keeps the question number', async () => {
  submitAnswer.mockResolvedValue(
    next({ type: 'FOLLOW_UP', text: 'What about writes?', index: 1, message_id: 2 }),
  )
  const user = renderRoom()

  await user.type(answerBox(), 'Fast reads.')
  await user.click(send())

  expect(await screen.findByText('Follow-up Question')).toBeInTheDocument()
  expect(screen.getByText('Question 1 of 6')).toBeInTheDocument()
  expect(log().getByText('Follow-up')).toBeInTheDocument()
})

test('a failed send explains why and keeps the typed answer so it can be resent', async () => {
  submitAnswer.mockRejectedValueOnce(httpError(503)).mockResolvedValueOnce(next())
  const user = renderRoom()
  await user.type(answerBox(), 'My answer')

  await user.click(send())

  const alert = await screen.findByRole('alert')
  expect(alert).toHaveTextContent('Dịch vụ AI tạm thời không phản hồi')
  expect(answerBox()).toHaveValue('My answer')
  expect(log().getAllByRole('article')).toHaveLength(1)

  await user.click(send())

  expect(await screen.findByText('Question 2 of 6')).toBeInTheDocument()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

test('after the last answer the room offers to finish and hides the answer box', async () => {
  submitAnswer.mockResolvedValue(next({}, true))
  const user = renderRoom()

  await user.type(answerBox(), 'Last answer')
  await user.click(send())

  expect(await screen.findByText('Interview complete')).toBeInTheDocument()
  expect(screen.queryByLabelText('Type your answer')).not.toBeInTheDocument()
  expect(screen.getByText('Question 6 of 6')).toBeInTheDocument()
})

test('finishing a completed interview opens its report', async () => {
  seed({ complete: true, current: null })
  finishInterview.mockResolvedValue({ overall_score: 80 })
  const user = renderRoom()

  await user.click(screen.getByRole('button', { name: 'Finish and view report' }))

  expect(finishInterview).toHaveBeenCalledWith(7)
  expect(await screen.findByText('At /interview/7/report')).toBeInTheDocument()
  expect(loadSession(7)).toBeNull()
})

test('a failed finish keeps the room and shows the reason', async () => {
  seed({ complete: true, current: null })
  finishInterview.mockRejectedValue(httpError(503))
  const user = renderRoom()

  await user.click(screen.getByRole('button', { name: 'Finish and view report' }))

  expect(await screen.findByRole('alert')).toHaveTextContent(/tạm thời không phản hồi/)
  expect(screen.getByRole('button', { name: 'Finish and view report' })).toBeEnabled()
  expect(loadSession(7)).not.toBeNull()
})

// --- End Session ---

const answeredSession = () =>
  seed({
    transcript: [
      { from: 'ai', text: 'What is an index?', followUp: false, index: 1, at: 0 },
      { from: 'user', text: 'Fast reads.', at: 1000 },
      { from: 'ai', text: 'What is a join?', followUp: false, index: 2, at: 2000 },
    ],
    current: question({ message_id: 2, text: 'What is a join?', index: 2 }),
  })

test('End Session asks for confirmation before doing anything', async () => {
  answeredSession()
  const user = renderRoom()

  await user.click(screen.getByRole('button', { name: 'End Session' }))

  const dialog = screen.getByRole('alertdialog', { name: 'End this session?' })
  expect(within(dialog).getByText(/Only the questions you have answered will be scored/)).toBeInTheDocument()
  expect(finishInterview).not.toHaveBeenCalled()
})

test('cancelling the confirmation keeps the interview going', async () => {
  answeredSession()
  const user = renderRoom()
  await user.click(screen.getByRole('button', { name: 'End Session' }))

  await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Keep going' }))

  expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  expect(finishInterview).not.toHaveBeenCalled()
})

test('confirming ends the session early and opens the report', async () => {
  answeredSession()
  finishInterview.mockResolvedValue({ overall_score: 70 })
  const user = renderRoom()
  await user.click(screen.getByRole('button', { name: 'End Session' }))

  await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'End and see report' }))

  expect(finishInterview).toHaveBeenCalledWith(7)
  expect(await screen.findByText('At /interview/7/report')).toBeInTheDocument()
})

test('a failed end shows the reason inside the dialog and can be retried', async () => {
  answeredSession()
  finishInterview.mockRejectedValueOnce(httpError(503)).mockResolvedValueOnce({})
  const user = renderRoom()
  await user.click(screen.getByRole('button', { name: 'End Session' }))
  const dialog = () => within(screen.getByRole('alertdialog'))

  await user.click(dialog().getByRole('button', { name: 'End and see report' }))

  expect(await dialog().findByRole('alert')).toHaveTextContent('Dịch vụ AI tạm thời không phản hồi')

  await user.click(dialog().getByRole('button', { name: 'End and see report' }))

  expect(await screen.findByText('At /interview/7/report')).toBeInTheDocument()
})

test('ending before any answer leaves without a report and without calling the API', async () => {
  const user = renderRoom()
  await user.click(screen.getByRole('button', { name: 'End Session' }))

  const dialog = within(screen.getByRole('alertdialog'))
  expect(dialog.getByText(/no report/i)).toBeInTheDocument()
  await user.click(dialog.getByRole('button', { name: 'Leave session' }))

  expect(finishInterview).not.toHaveBeenCalled()
  expect(await screen.findByText('At /interview')).toBeInTheDocument()
  expect(loadSession(7)).toBeNull()
})

// --- missing session ---

test('a session this browser does not hold explains it and links back to setup', async () => {
  sessionStorage.clear()
  renderRoom()

  expect(screen.getByRole('heading', { level: 1, name: 'This interview is not available here' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Start a new session' })).toHaveAttribute('href', '/interview')
  expect(screen.getByRole('link', { name: 'View its report' })).toHaveAttribute('href', '/interview/7/report')
})

describe('reading questions aloud', () => {
  let fake
  beforeEach(() => {
    localStorage.clear()
    fake = installFakeSpeech()
  })
  afterEach(() => {
    localStorage.clear()
    delete navigator.mediaDevices
    vi.unstubAllGlobals()
  })

  const spokenTexts = () => fake.spoken.map((u) => u.text)
  const card = () => within(screen.getByRole('region', { name: 'AI interviewer' }))

  test('the first visit asks before reading and reads nothing yet', () => {
    renderRoom()

    expect(card().getByText('Read questions aloud?')).toBeInTheDocument()
    expect(fake.spoken).toHaveLength(0)
  })

  test('choosing Read aloud reads the current question and remembers it', async () => {
    const user = renderRoom()

    await user.click(card().getByRole('button', { name: 'Read aloud' }))

    expect(spokenTexts()).toEqual(['What is an index?'])
    expect(localStorage.getItem('devcoach.readAloud')).toBe('on')
    fake.start()
    expect(card().getByText('Speaking')).toBeInTheDocument()
    fake.end()
    expect(card().getByText('Waiting for you')).toBeInTheDocument()
  })

  test('Keep silent reads nothing and is remembered', async () => {
    const user = renderRoom()

    await user.click(card().getByRole('button', { name: 'Keep silent' }))

    expect(fake.spoken).toHaveLength(0)
    expect(localStorage.getItem('devcoach.readAloud')).toBe('off')
    expect(card().getByRole('button', { name: 'Read questions aloud' })).toHaveAttribute('aria-pressed', 'false')
  })

  test('with reading on, the next question is read after an answer', async () => {
    localStorage.setItem('devcoach.readAloud', 'on')
    submitAnswer.mockResolvedValue(next())
    const user = renderRoom()
    expect(spokenTexts()).toEqual(['What is an index?'])
    fake.cancel.mockClear()

    await user.type(answerBox(), 'It speeds up reads.')
    await user.click(send())

    expect(fake.cancel).toHaveBeenCalled()
    await screen.findByText('Question 2 of 6')
    expect(spokenTexts().at(-1)).toBe('What is a join?')
  })

  test('muting stops reading and later questions stay silent', async () => {
    localStorage.setItem('devcoach.readAloud', 'on')
    submitAnswer.mockResolvedValue(next())
    const user = renderRoom()
    fake.start()
    fake.cancel.mockClear()

    await user.click(card().getByRole('button', { name: 'Read questions aloud' }))

    expect(fake.cancel).toHaveBeenCalled()
    expect(card().getByText('Waiting for you')).toBeInTheDocument()
    expect(localStorage.getItem('devcoach.readAloud')).toBe('off')
    await user.type(answerBox(), 'It speeds up reads.')
    await user.click(send())
    await screen.findByText('Question 2 of 6')
    expect(spokenTexts()).toEqual(['What is an index?'])
  })

  test('replay reads the question again even when muted', async () => {
    localStorage.setItem('devcoach.readAloud', 'off')
    const user = renderRoom()

    await user.click(card().getByRole('button', { name: 'Replay question' }))

    expect(spokenTexts()).toEqual(['What is an index?'])
  })

  test('starting a recording stops the reading', async () => {
    localStorage.setItem('devcoach.readAloud', 'on')
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia: vi.fn(() => new Promise(() => {})) },
      configurable: true,
    })
    vi.stubGlobal('MediaRecorder', class { static isTypeSupported = () => true })
    const user = renderRoom()
    fake.start()
    fake.cancel.mockClear()

    await user.click(screen.getByRole('button', { name: 'Voice' }))
    await user.click(screen.getByRole('button', { name: 'Start recording' }))

    expect(fake.cancel).toHaveBeenCalled()
    expect(card().getByText('Waiting for you')).toBeInTheDocument()
  })

  test('voices that arrive late still read the question', () => {
    localStorage.setItem('devcoach.readAloud', 'on')
    fake.setVoices([])
    renderRoom()
    expect(fake.spoken).toHaveLength(0)

    fake.setVoices([{ lang: 'en-US', name: 'US' }])

    expect(spokenTexts()).toEqual(['What is an index?'])
  })

  test('after answering the prompt the focus moves to the read-aloud toggle', async () => {
    const user = renderRoom()

    await user.click(card().getByRole('button', { name: 'Keep silent' }))

    expect(card().getByRole('button', { name: 'Read questions aloud' })).toHaveFocus()
  })

  test('a toggle already chosen does not take the focus when the room opens', () => {
    localStorage.setItem('devcoach.readAloud', 'off')
    renderRoom()

    expect(card().getByRole('button', { name: 'Read questions aloud' })).not.toHaveFocus()
  })

  test('ending the session stops the reading', async () => {
    localStorage.setItem('devcoach.readAloud', 'on')
    answeredSession()
    finishInterview.mockReturnValue(new Promise(() => {}))
    const user = renderRoom()
    fake.start()
    fake.cancel.mockClear()

    await user.click(screen.getByRole('button', { name: 'End Session' }))
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'End and see report' }))

    expect(fake.cancel).toHaveBeenCalled()
  })

  test('leaving a session without answers stops the reading', async () => {
    localStorage.setItem('devcoach.readAloud', 'on')
    const user = renderRoom()
    fake.start()
    fake.cancel.mockClear()

    await user.click(screen.getByRole('button', { name: 'End Session' }))
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Leave session' }))

    expect(fake.cancel).toHaveBeenCalled()
  })

  test('without an English voice the room is text only', () => {
    fake.setVoices([{ lang: 'vi-VN', name: 'VN' }])
    renderRoom()

    expect(screen.queryByText('Read questions aloud?')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Replay question' })).not.toBeInTheDocument()
  })
})

test('an AI_BUSY send error is in Vietnamese, locks Send answer until the wait is over and keeps the answer', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  try {
    submitAnswer.mockRejectedValueOnce(
      Object.assign(new Error('x'), {
        response: { status: 429, data: { error: { code: 'AI_BUSY', retry_after_seconds: 3 } }, headers: {} },
      }),
    )
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(
      <MemoryRouter initialEntries={['/interview/7']}>
        <Routes>
          <Route path="/interview/:sessionId" element={<InterviewRoom />} />
        </Routes>
      </MemoryRouter>,
    )
    await user.type(answerBox(), 'My answer')

    await user.click(send())

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'AI đang quá tải. Vui lòng thử lại sau 3 giây. Câu trả lời của bạn vẫn được giữ nguyên.',
    )
    expect(screen.getByRole('button', { name: 'Thử lại sau 3s' })).toBeDisabled()
    expect(answerBox()).toHaveValue('My answer')

    await act(() => vi.advanceTimersByTime(3000))

    expect(send()).toBeEnabled()
    expect(send()).toHaveTextContent('Send answer')
  } finally {
    vi.useRealTimers()
  }
})

test('a rate-limited finish locks the finish button until the wait is over', async () => {
  seed({ complete: true, current: null })
  finishInterview.mockRejectedValueOnce(
    Object.assign(new Error('x'), {
      response: { status: 429, data: { error: { code: 'RATE_LIMITED', retry_after_seconds: 30, limit: 5 } }, headers: {} },
    }),
  )
  const user = renderRoom()

  await user.click(screen.getByRole('button', { name: 'Finish and view report' }))

  expect(await screen.findByRole('alert')).toHaveTextContent('Bạn đang gửi hơi nhanh. Vui lòng thử lại sau 30 giây.')
  expect(screen.getByRole('button', { name: 'Thử lại sau 30s' })).toBeDisabled()
})

test('finishing clears interview drafts', async () => {
  localStorage.clear()
  localStorage.setItem('interview-answer:7:6:text', 'leftover')
  localStorage.setItem('interview-answer:8:1:text', 'another session')
  seed({ complete: true, current: null })
  finishInterview.mockResolvedValue({ overall_score: 80 })
  const user = renderRoom()

  await user.click(screen.getByRole('button', { name: 'Finish and view report' }))

  await screen.findByText('At /interview/7/report')
  expect(Object.keys(localStorage).filter((k) => k.startsWith('interview-answer:7:'))).toEqual([])
  expect(localStorage.getItem('interview-answer:8:1:text')).toBe('another session')
})

test('the answer box restores the draft saved for the waiting question', () => {
  localStorage.clear()
  localStorage.setItem('interview-answer:7:1:text', 'Saved before reload')

  renderRoom()

  expect(answerBox()).toHaveValue('Saved before reload')
})
