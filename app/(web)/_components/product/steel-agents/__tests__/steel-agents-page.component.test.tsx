import { fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AGENT_STEPS, READY_AGENTS } from '../steel-agents-content'
import {
  STEEL_AGENTS_SECTIONS,
  SteelAgentsPageView,
} from '../steel-agents-page-view'

beforeEach(() => {
  // The footer reads the live status; keep it pending.
  vi.stubGlobal(
    'fetch',
    vi.fn(() => new Promise(() => {})),
  )
})

describe('<SteelAgentsPageView />', () => {
  it('renders the sections in order, with one h1 and the calls to action', () => {
    const { container } = render(<SteelAgentsPageView />)

    const sections = [
      ...container.querySelectorAll<HTMLElement>('[data-section]'),
    ].map((node) => node.dataset.section)
    expect(sections).toEqual([...STEEL_AGENTS_SECTIONS])
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)

    const hrefs = [...container.querySelectorAll('a')].map((a) =>
      a.getAttribute('href'),
    )
    for (const href of ['/talk-to-sales', '/sign-up', '/sign-in']) {
      expect(hrefs).toContain(href)
    }
  })

  it('loads only the hero image eagerly and gives every image fixed dimensions', () => {
    const { container } = render(<SteelAgentsPageView />)

    const images = [...container.querySelectorAll('img')]
    expect(images.length).toBeGreaterThan(10)
    const eager = images.filter((img) => img.getAttribute('loading') !== 'lazy')
    expect(eager.map((img) => img.getAttribute('src'))).toEqual([
      '/product/steel-agents/hero-produto.webp',
    ])
    for (const img of images) {
      expect(img.getAttribute('alt')?.length).toBeGreaterThan(10)
      expect(Number(img.getAttribute('width'))).toBeGreaterThan(0)
      expect(Number(img.getAttribute('height'))).toBeGreaterThan(0)
    }
  })

  it('offers a smaller crop for phones on the wide images', () => {
    const { container } = render(<SteelAgentsPageView />)

    const sources = [...container.querySelectorAll('source')]
    expect(sources.map((source) => source.getAttribute('srcset'))).toContain(
      '/product/steel-agents/hero-produto-mobile.webp',
    )
    for (const source of sources) {
      expect(source.getAttribute('media')).toBe('(max-width: 639px)')
    }
  })

  it('does not promise that every message to a customer asks for confirmation', () => {
    const { container } = render(<SteelAgentsPageView />)

    expect(container.textContent).not.toContain('sempre confirmada')
  })
})

function panelAlt() {
  const panel = screen.getByRole('tabpanel')
  return within(panel).getByRole('img').getAttribute('alt')
}

describe('"Monte um agente" steps', () => {
  it('shows the picked step and moves with the arrow keys', () => {
    render(<SteelAgentsPageView />)
    const list = screen.getByRole('tablist', {
      name: 'Passos para montar um agente',
    })
    const tabs = within(list).getAllByRole('tab')
    expect(tabs).toHaveLength(AGENT_STEPS.items.length)
    expect(tabs[0].getAttribute('aria-selected')).toBe('true')
    expect(panelAlt()).toBe(AGENT_STEPS.items[0].alt)

    fireEvent.click(tabs[2])
    expect(tabs[2].getAttribute('aria-selected')).toBe('true')
    expect(tabs[0].getAttribute('aria-selected')).toBe('false')
    expect(panelAlt()).toBe(AGENT_STEPS.items[2].alt)

    fireEvent.keyDown(tabs[2], { key: 'ArrowRight' })
    expect(tabs[3].getAttribute('aria-selected')).toBe('true')
    fireEvent.keyDown(tabs[3], { key: 'ArrowRight' })
    expect(tabs[0].getAttribute('aria-selected')).toBe('true')
    fireEvent.keyDown(tabs[0], { key: 'End' })
    expect(tabs[3].getAttribute('aria-selected')).toBe('true')
  })
})

describe('ready agents filter', () => {
  it('lists every agent, then only the ones that work in the picked module', () => {
    render(<SteelAgentsPageView />)
    const group = screen.getByRole('group', {
      name: 'Filtrar agentes por módulo',
    })
    const names = () =>
      READY_AGENTS.items
        .filter((agent) => screen.queryByRole('heading', { name: agent.name }))
        .map((agent) => agent.name)

    expect(names()).toEqual(READY_AGENTS.items.map((agent) => agent.name))
    const all = within(group).getByRole('button', { name: 'Todos' })
    expect(all.getAttribute('aria-pressed')).toBe('true')

    fireEvent.click(within(group).getByRole('button', { name: 'CRM' }))
    expect(names()).toEqual(['Oportunidades paradas', 'Agente de Campanhas'])

    fireEvent.click(within(group).getByRole('button', { name: 'ServiceDesk' }))
    expect(names()).toEqual(['SLA em risco', 'Chamados sem responsável'])

    fireEvent.click(within(group).getByRole('button', { name: 'Todos' }))
    expect(names()).toHaveLength(READY_AGENTS.items.length)
  })
})

describe('FAQ', () => {
  it('opens one answer at a time and closes it again', () => {
    render(<SteelAgentsPageView />)
    const first = screen.getByRole('button', { name: 'O agente age sozinho?' })
    const second = screen.getByRole('button', {
      name: 'Posso testar antes de ativar?',
    })
    expect(first.getAttribute('aria-expanded')).toBe('true')
    expect(second.getAttribute('aria-expanded')).toBe('false')

    fireEvent.click(second)
    expect(second.getAttribute('aria-expanded')).toBe('true')
    expect(first.getAttribute('aria-expanded')).toBe('false')
    expect(
      screen.getByRole('region', { name: 'Posso testar antes de ativar?' }),
    ).toBeTruthy()

    fireEvent.click(second)
    expect(second.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByRole('region')).toBeNull()
  })
})
