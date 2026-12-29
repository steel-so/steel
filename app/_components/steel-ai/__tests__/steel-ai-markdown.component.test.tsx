import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { SteelAiMarkdown } from '../steel-ai-markdown'

describe('SteelAiMarkdown images', () => {
  it.each([
    '![relatório](https://example.com/a.png?d=1)',
    '![relatório](//example.com/a.png)',
    '![relatório](/api/a.png)',
    '![relatório][ref]\n\n[ref]: https://example.com/a.png',
    '<img src="https://example.com/a.png">',
  ])('never loads an image from %s', (content) => {
    const { container } = render(<SteelAiMarkdown content={content} />)
    expect(container.querySelector('img')).toBeNull()
  })

  it('shows a remote image as a link that names its host', () => {
    render(
      <SteelAiMarkdown content='![relatório](https://example.com/a.png?d=1)' />,
    )
    const link = screen.getByRole('link', { name: 'relatório (example.com)' })
    expect(link.getAttribute('href')).toBe('https://example.com/a.png?d=1')
    expect(link.getAttribute('rel')).toBe('noreferrer')
  })

  it('keeps the description of an image without a usable address', () => {
    const { container } = render(
      <SteelAiMarkdown content='![relatório](/api/a.png)' />,
    )
    expect(container.textContent).toContain('relatório')
    expect(screen.queryByRole('link')).toBeNull()
  })
})
