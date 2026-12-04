import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useRetryCountdown } from './useRetryCountdown'

describe('useRetryCountdown', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('counts down to 0', () => {
    const { result } = renderHook(() => useRetryCountdown())
    act(() => result.current.start(3))
    expect(result.current.secondsLeft).toBe(3)
    act(() => vi.advanceTimersByTime(1000))
    expect(result.current.secondsLeft).toBe(2)
    act(() => vi.advanceTimersByTime(2000))
    expect(result.current.secondsLeft).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('ignores null and values over 300', () => {
    const { result } = renderHook(() => useRetryCountdown())
    act(() => result.current.start(null))
    expect(result.current.secondsLeft).toBe(0)
    act(() => result.current.start(301))
    expect(result.current.secondsLeft).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('restarts on a new start and clears on unmount', () => {
    const { result, unmount } = renderHook(() => useRetryCountdown())
    act(() => result.current.start(10))
    act(() => vi.advanceTimersByTime(4000))
    act(() => result.current.start(3))
    expect(result.current.secondsLeft).toBe(3)
    expect(vi.getTimerCount()).toBe(1)
    unmount()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('clear stops the countdown', () => {
    const { result } = renderHook(() => useRetryCountdown())
    act(() => result.current.start(5))
    act(() => result.current.clear())
    expect(result.current.secondsLeft).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('reports finished once a started countdown reaches 0, until the next start or clear', () => {
    const { result } = renderHook(() => useRetryCountdown())
    expect(result.current.finished).toBe(false)
    act(() => result.current.start(2))
    expect(result.current.finished).toBe(false)
    act(() => vi.advanceTimersByTime(2000))
    expect(result.current.finished).toBe(true)
    act(() => result.current.clear())
    expect(result.current.finished).toBe(false)
    act(() => result.current.start(400))
    expect(result.current.finished).toBe(false)
  })
})
