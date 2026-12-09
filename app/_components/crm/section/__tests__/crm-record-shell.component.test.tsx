import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { CrmRecordShell } from '../crm-record-shell'

function renderShell() {
  return render(
    <CrmRecordShell
      backHref='/x/crm/leads'
      backLabel='Leads'
      name='Maria Lima'
      actions={[]}
      info={<p>Painel de informações</p>}
      activity={<p>Painel de atividades</p>}
      tabs={[{ id: 'overview', label: 'Visão geral', content: <p>Resumo</p> }]}
    />,
  )
}

describe('CrmRecordShell', () => {
  it('stacks into one column below md and puts the side panel after the content', () => {
    const { container } = renderShell()
    const root = container.firstElementChild as HTMLElement
    expect(root.className).toContain('flex-col')
    expect(root.className).toContain('md:flex-row')
    const aside = container.querySelector('aside') as HTMLElement
    const section = container.querySelector('section') as HTMLElement
    expect(aside.className).toContain('w-full')
    expect(aside.className).toContain('md:w-72')
    expect(aside.className).toContain('order-2')
    expect(section.className).toContain('order-1')
  })

  it('renders the record content and the side panel', () => {
    renderShell()
    expect(screen.getByText('Resumo')).toBeTruthy()
    expect(screen.getByText('Painel de informações')).toBeTruthy()
  })
})
