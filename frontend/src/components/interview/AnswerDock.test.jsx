import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import AnswerDock from './AnswerDock'

let tracks
let getUserMedia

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
  tracks = [{ stop: vi.fn() }]
  getUserMedia = vi.fn(async () => ({ getTracks: () => tracks }))
  Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia }, configurable: true })
  vi.stubGlobal('MediaRecorder', FakeRecorder)
})

afterEach(() => {
  delete navigator.mediaDevices
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const tab = (name) => screen.getByRole('button', { name })
const send = () => screen.getByRole('button', { name: 'Send answer' })

function setup(props = {}) {
  const user = userEvent.setup()
  render(<AnswerDock onSend={vi.fn()} {...props} />)
  return user
}

test('opens on Text & Code and offers Voice as the other answer mode', () => {
  setup()

  expect(tab('Text & Code')).toHaveAttribute('aria-pressed', 'true')
  expect(tab('Voice')).toHaveAttribute('aria-pressed', 'false')
  expect(screen.getByLabelText('Type your answer')).toBeInTheDocument()
})

test('the Voice tab shows a ready microphone and a Send answer that is locked, with the reason', async () => {
  const user = setup()

  await user.click(tab('Voice'))

  expect(tab('Voice')).toHaveAttribute('aria-pressed', 'true')
  expect(screen.queryByLabelText('Type your answer')).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Start recording' })).toBeEnabled()
  expect(screen.getByRole('timer', { name: 'Recording duration' })).toHaveTextContent('00:00')
  expect(send()).toBeDisabled()
  expect(send()).toHaveAccessibleDescription(/isn't available yet/i)
  expect(screen.getByRole('button', { name: 'Re-record' })).toBeDisabled()
})

test('tapping the microphone records, and tapping it again stops', async () => {
  const user = setup()
  await user.click(tab('Voice'))

  await user.click(screen.getByRole('button', { name: 'Start recording' }))
  expect(await screen.findByRole('button', { name: 'Stop recording' })).toBeEnabled()
  expect(screen.getByText('Recording')).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Stop recording' }))
  expect(screen.queryByRole('button', { name: 'Stop recording' })).not.toBeInTheDocument()
  expect(screen.getByText('Recorded')).toBeInTheDocument()
  expect(send()).toBeDisabled()
  expect(tracks[0].stop).toHaveBeenCalled()
})

test('Send answer hands the recording to onSendAudio once the page can send it', async () => {
  const onSendAudio = vi.fn()
  const user = setup({ onSendAudio })
  await user.click(tab('Voice'))
  expect(send()).toBeDisabled()

  await user.click(screen.getByRole('button', { name: 'Start recording' }))
  await user.click(await screen.findByRole('button', { name: 'Stop recording' }))
  expect(send()).toBeEnabled()
  await user.click(send())

  expect(onSendAudio).toHaveBeenCalledTimes(1)
  const [blob, mimeType] = onSendAudio.mock.calls[0]
  expect(blob).toBeInstanceOf(Blob)
  expect(mimeType).toBe('audio/webm;codecs=opus')
})

test('Re-record throws the take away and starts a new one', async () => {
  const user = setup()
  await user.click(tab('Voice'))
  await user.click(screen.getByRole('button', { name: 'Start recording' }))
  await user.click(await screen.findByRole('button', { name: 'Stop recording' }))

  await user.click(screen.getByRole('button', { name: 'Re-record' }))

  expect(await screen.findByRole('button', { name: 'Stop recording' })).toBeInTheDocument()
  expect(getUserMedia).toHaveBeenCalledTimes(2)
  expect(screen.getByRole('timer', { name: 'Recording duration' })).toHaveTextContent('00:00')
})

test('explains a blocked microphone and lets the candidate try again', async () => {
  getUserMedia.mockRejectedValueOnce(Object.assign(new Error('x'), { name: 'NotAllowedError' }))
  const user = setup()
  await user.click(tab('Voice'))

  await user.click(screen.getByRole('button', { name: 'Start recording' }))

  expect(await screen.findByRole('alert')).toHaveTextContent(/microphone access was blocked/i)
  await user.click(screen.getByRole('button', { name: 'Start recording' }))
  expect(await screen.findByRole('button', { name: 'Stop recording' })).toBeInTheDocument()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

test('switching back to Text & Code mid-recording turns the microphone off and keeps the typed draft', async () => {
  const user = setup()
  await user.type(screen.getByLabelText('Type your answer'), 'My draft')
  await user.click(tab('Voice'))
  await user.click(screen.getByRole('button', { name: 'Start recording' }))
  await screen.findByRole('button', { name: 'Stop recording' })

  await user.click(tab('Text & Code'))

  expect(tracks[0].stop).toHaveBeenCalled()
  expect(screen.getByLabelText('Type your answer')).toHaveValue('My draft')
})

test('tells the candidate when the 3-minute limit ended the recording', async () => {
  vi.useFakeTimers()
  setup()
  fireEvent.click(tab('Voice'))
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Start recording' }))
  })

  act(() => vi.advanceTimersByTime(180_000))

  expect(screen.getByText(/3-minute limit/i)).toBeInTheDocument()
  expect(screen.getByRole('timer', { name: 'Recording duration' })).toHaveTextContent('03:00')
})

test('locks the answer mode while an answer is being sent', () => {
  setup({ sending: true })

  expect(tab('Voice')).toBeDisabled()
  expect(tab('Text & Code')).toBeDisabled()
})

test('starting or restarting a recording tells the room first', async () => {
  const onRecordStart = vi.fn()
  const user = setup({ onRecordStart })
  await user.click(tab('Voice'))

  await user.click(screen.getByRole('button', { name: 'Start recording' }))
  expect(onRecordStart).toHaveBeenCalledTimes(1)
  expect(onRecordStart.mock.invocationCallOrder[0]).toBeLessThan(getUserMedia.mock.invocationCallOrder[0])

  await user.click(await screen.findByRole('button', { name: 'Stop recording' }))
  await user.click(screen.getByRole('button', { name: 'Re-record' }))
  expect(onRecordStart).toHaveBeenCalledTimes(2)
})

describe('the typed answer is kept as a draft', () => {
  const KEY = 'interview-answer:7:1'
  beforeEach(() => localStorage.clear())

  test('keeps typed answer after a failed send and a remount', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const onSend = vi.fn(async () => false)
    const view = render(<AnswerDock onSend={onSend} sending={false} draftKey={KEY} />)
    await user.type(screen.getByLabelText('Type your answer'), 'My answer')
    await user.click(screen.getByRole('button', { name: /Send answer/ }))
    await act(() => vi.advanceTimersByTime(2000))
    view.unmount()

    render(<AnswerDock onSend={onSend} sending={false} draftKey={KEY} />)

    expect(screen.getByLabelText('Type your answer')).toHaveValue('My answer')
  })

  test('clears the draft after an accepted send', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(<AnswerDock onSend={vi.fn(async () => true)} sending={false} draftKey={KEY} />)
    await user.type(screen.getByLabelText('Type your answer'), 'My answer')
    await act(() => vi.advanceTimersByTime(2000))
    expect(localStorage.getItem(`${KEY}:text`)).toBe('My answer')

    await user.click(screen.getByRole('button', { name: /Send answer/ }))
    await act(() => vi.advanceTimersByTime(2000))

    expect(localStorage.getItem(`${KEY}:text`)).toBeNull()
    expect(localStorage.getItem(`${KEY}:code`)).toBeNull()
  })

  test('without a draftKey nothing is written to storage', async () => {
    const user = userEvent.setup()
    render(<AnswerDock onSend={vi.fn(async () => false)} sending={false} />)
    await user.type(screen.getByLabelText('Type your answer'), 'x')
    await new Promise((resolve) => setTimeout(resolve, 2100))
    expect(localStorage.length).toBe(0)
  }, 5000)
})

describe('sending a voice answer', () => {
  async function recordOne(user) {
    await user.click(tab('Voice'))
    await user.click(screen.getByRole('button', { name: 'Start recording' }))
    await user.click(await screen.findByRole('button', { name: 'Stop recording' }))
  }

  test('a recording is sent with onSendAudio and cleared when accepted', async () => {
    const onSendAudio = vi.fn(async () => true)
    const user = setup({ onSendAudio })
    await recordOne(user)

    await user.click(send())

    expect(onSendAudio).toHaveBeenCalledWith(expect.any(Blob), 'audio/webm;codecs=opus')
    expect(await screen.findByRole('button', { name: 'Start recording' })).toBeInTheDocument()
    expect(send()).toBeDisabled()
  })

  test('a refused recording stays so it can be sent again', async () => {
    const onSendAudio = vi.fn(async () => false)
    const user = setup({ onSendAudio })
    await recordOne(user)

    await user.click(send())

    await waitFor(() => expect(onSendAudio).toHaveBeenCalledTimes(1))
    expect(send()).toBeEnabled()
    expect(screen.queryByRole('button', { name: 'Stop recording' })).not.toBeInTheDocument()
  })

  test('voice send is locked while sending', async () => {
    const onSendAudio = vi.fn(async () => true)
    const user = userEvent.setup()
    const { rerender } = render(<AnswerDock onSend={vi.fn()} onSendAudio={onSendAudio} sending={false} />)
    await recordOne(user)

    rerender(<AnswerDock onSend={vi.fn()} onSendAudio={onSendAudio} sending />)

    expect(send()).toBeDisabled()
  })

  test('voice send counts down while the server asks to wait', async () => {
    const onSendAudio = vi.fn(async () => false)
    const user = userEvent.setup()
    const { rerender } = render(<AnswerDock onSend={vi.fn()} onSendAudio={onSendAudio} sending={false} />)
    await recordOne(user)

    rerender(<AnswerDock onSend={vi.fn()} onSendAudio={onSendAudio} sending={false} retryIn={4} />)

    expect(screen.getByRole('button', { name: 'Thử lại sau 4s' })).toBeDisabled()
  })
})
