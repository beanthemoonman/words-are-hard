import { describe, expect, it, vi } from 'vitest'
import { copyText, wordUrl } from './share'

describe('share helpers', () => {
  it('builds an absolute word link', () => {
    expect(wordUrl('lacuna')).toBe(`${window.location.origin}/w/lacuna`)
    expect(wordUrl('a b')).toBe(`${window.location.origin}/w/a%20b`)
  })

  it('uses the clipboard API when available', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })
    await expect(copyText('hello')).resolves.toBe(true)
    expect(writeText).toHaveBeenCalledWith('hello')
  })

  it('falls back to execCommand when the clipboard API fails', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('denied'))
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })
    const execCommand = vi.fn().mockReturnValue(true)
    Object.defineProperty(document, 'execCommand', { configurable: true, value: execCommand })
    await expect(copyText('hello')).resolves.toBe(true)
    expect(execCommand).toHaveBeenCalledWith('copy')
    delete (document as unknown as { execCommand?: unknown }).execCommand
  })

  it('returns false when both copy paths fail', async () => {
    vi.stubGlobal('navigator', { ...navigator, clipboard: undefined })
    Object.defineProperty(document, 'execCommand', {
      configurable: true,
      value: vi.fn().mockReturnValue(false),
    })
    await expect(copyText('hello')).resolves.toBe(false)
    delete (document as unknown as { execCommand?: unknown }).execCommand
  })
})
