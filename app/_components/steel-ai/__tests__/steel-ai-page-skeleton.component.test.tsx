import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { SteelAiPageSkeleton } from '../steel-ai-page-skeleton'
import { renderSteelAi } from './steel-ai-test-utils'

describe('<SteelAiPageSkeleton />', () => {
  for (const variant of ['welcome', 'list', 'detail', 'chat'] as const) {
    it(`announces the ${variant} placeholder as busy`, () => {
      renderSteelAi(<SteelAiPageSkeleton variant={variant} />)
      const [outer] = screen.getAllByRole('status', { name: 'Carregando' })
      expect(outer.getAttribute('aria-busy')).toBe('true')
    })
  }
})
