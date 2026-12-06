import { act, renderHook } from '@testing-library/react'
import { setViewportWidth } from '@/test/viewport'
import useViewportBand from './useViewportBand'

test('reports narrow, medium and wide from media queries', () => {
  setViewportWidth(360)
  expect(renderHook(() => useViewportBand()).result.current).toBe('narrow')
  setViewportWidth(768)
  expect(renderHook(() => useViewportBand()).result.current).toBe('medium')
  setViewportWidth(1023)
  expect(renderHook(() => useViewportBand()).result.current).toBe('medium')
  setViewportWidth(1024)
  expect(renderHook(() => useViewportBand()).result.current).toBe('wide')
})

test('updates when a query changes', () => {
  const { result } = renderHook(() => useViewportBand())
  expect(result.current).toBe('wide')
  act(() => setViewportWidth(800))
  expect(result.current).toBe('medium')
  act(() => setViewportWidth(360))
  expect(result.current).toBe('narrow')
  act(() => setViewportWidth(1440))
  expect(result.current).toBe('wide')
})
