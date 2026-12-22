'use client'

import { useState } from 'react'
import { cn } from '@/lib/utils'
import { Eyebrow, WebContainer } from '../sections'
import { ProductImage } from './product-image'
import {
  AGENT_MODULES,
  type AgentModule,
  READY_AGENTS,
} from './steel-agents-content'

type Filter = 'all' | AgentModule

/** "Sua equipe de agentes": ready-made agent cards, filtered by module. */
export function ReadyAgents() {
  const [filter, setFilter] = useState<Filter>('all')
  const agents = READY_AGENTS.items.filter(
    (agent) =>
      filter === 'all' || (agent.modules as readonly string[]).includes(filter),
  )
  const filters: { value: Filter; label: string }[] = [
    { value: 'all', label: 'Todos' },
    ...AGENT_MODULES.map((module) => ({ value: module, label: module })),
  ]

  return (
    <section data-section='agents' className='py-20 sm:py-28'>
      <WebContainer className='space-y-12'>
        <div className='mx-auto max-w-3xl space-y-4 text-center'>
          <Eyebrow>{READY_AGENTS.eyebrow}</Eyebrow>
          <h2 className='text-3xl leading-tight font-normal tracking-tight text-balance text-foreground sm:text-4xl lg:text-5xl'>
            {READY_AGENTS.title}
          </h2>
          <p className='text-base text-pretty text-muted-foreground sm:text-lg'>
            {READY_AGENTS.subtitle}
          </p>
        </div>
        <div
          role='group'
          aria-label='Filtrar agentes por módulo'
          className='flex flex-wrap justify-center gap-2'
        >
          {filters.map((item) => (
            <button
              key={item.value}
              type='button'
              aria-pressed={filter === item.value}
              onClick={() => setFilter(item.value)}
              className={cn(
                'rounded-full border px-4 py-1.5 text-sm transition-colors',
                filter === item.value
                  ? 'border-foreground bg-foreground text-background'
                  : 'border-border text-muted-foreground hover:text-foreground',
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
        <ul className='grid gap-6 sm:grid-cols-2 lg:grid-cols-3'>
          {agents.map((agent) => (
            <li
              key={agent.name}
              className='flex flex-col overflow-hidden rounded-xl border border-border bg-card'
            >
              <ProductImage
                file={agent.file}
                alt={agent.alt}
                width={420}
                height={240}
              />
              <div className='flex flex-1 flex-col gap-3 p-6'>
                <h3 className='text-lg font-medium text-foreground'>
                  {agent.name}
                </h3>
                <ul className='space-y-1.5 text-muted-foreground'>
                  {agent.skills.map((skill) => (
                    <li key={skill}>{skill}</li>
                  ))}
                </ul>
                <p className='mt-auto pt-2 text-sm text-muted-foreground'>
                  Funciona em: {agent.modules.join(', ')}
                </p>
              </div>
            </li>
          ))}
        </ul>
      </WebContainer>
    </section>
  )
}
