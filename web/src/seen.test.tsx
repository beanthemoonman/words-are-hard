import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { MAX_SEEN, useSeenWords } from './hooks/useSeenWords'

describe('useSeenWords', () => {
  it('remembers slugs and evicts the oldest after 200', () => {
    const { result } = renderHook(() => useSeenWords())
    act(() => {
      result.current.add('first')
      result.current.add('first')
    })
    expect(result.current.has('first')).toBe(true)

    act(() => {
      for (let i = 0; i < MAX_SEEN; i += 1) result.current.add(`word-${i}`)
    })
    expect(result.current.has('first')).toBe(false)
    expect(result.current.has('word-0')).toBe(true)
    expect(result.current.has(`word-${MAX_SEEN - 1}`)).toBe(true)
  })
})
