import '@/src/__tests__/helpers/dom-matchers'
import { BulbIcon } from '@hugeicons-pro/core-stroke-rounded'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { CrmSidePanel } from '@/app/_components/crm/section/crm-side-panel'

function renderPanel() {
  return render(
    <CrmSidePanel
      storageKey='test:side-panel'
      tabs={[
        {
          id: 'one',
          label: 'Primeira',
          icon: BulbIcon,
          content: <p>Conteúdo da primeira</p>,
        },
      ]}
    >
      <p>Indicadores da página</p>
    </CrmSidePanel>,
  )
}

describe('<CrmSidePanel />', () => {
  it('keeps the page content and the panel together', () => {
    renderPanel()
    expect(screen.getByText('Indicadores da página')).toBeInTheDocument()
    expect(screen.getByText('Conteúdo da primeira')).toBeInTheDocument()
  })

  it('stacks below 768px and sits beside the content from md up', () => {
    const { container } = renderPanel()
    const root = container.firstElementChild
    expect(root).toHaveClass('flex-col')
    expect(root).toHaveClass('md:flex-row')
    const panel = container.querySelector('[data-slot="crm-side-panel"]')
    expect(panel).toHaveClass('w-full')
    expect(panel).toHaveClass('md:w-[26rem]')
    expect(panel?.classList.contains('w-[26rem]')).toBe(false)
  })
})
