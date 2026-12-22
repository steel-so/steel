'use client'

import { type KeyboardEvent, useRef, useState } from 'react'
import { cn } from '@/lib/utils'
import { Eyebrow, VisualFrame, WebContainer } from '../sections'
import { ProductImage } from './product-image'
import { AGENT_STEPS } from './steel-agents-content'

/**
 * "Monte um agente": four steps, one image each. Tabs with arrow-key
 * navigation (desktop stepper); on a phone the same buttons stack as a list.
 */
export function AgentSteps() {
  const [active, setActive] = useState(0)
  const tabs = useRef<(HTMLButtonElement | null)[]>([])
  const count = AGENT_STEPS.items.length

  function move(to: number) {
    const next = (to + count) % count
    setActive(next)
    tabs.current[next]?.focus()
  }

  function onKeyDown(event: KeyboardEvent, index: number) {
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      event.preventDefault()
      move(index + 1)
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      event.preventDefault()
      move(index - 1)
    } else if (event.key === 'Home') {
      event.preventDefault()
      move(0)
    } else if (event.key === 'End') {
      event.preventDefault()
      move(count - 1)
    }
  }

  const current = AGENT_STEPS.items[active]

  return (
    <section data-section='steps' className='bg-muted/40 py-20 sm:py-28'>
      <WebContainer className='space-y-12'>
        <div className='mx-auto max-w-3xl space-y-4 text-center'>
          <Eyebrow>{AGENT_STEPS.eyebrow}</Eyebrow>
          <h2 className='text-3xl leading-tight font-normal tracking-tight text-balance text-foreground sm:text-4xl lg:text-5xl'>
            {AGENT_STEPS.title}
          </h2>
        </div>
        <div className='grid items-start gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-14'>
          <div
            role='tablist'
            aria-label='Passos para montar um agente'
            aria-orientation='vertical'
            className='flex flex-col gap-2'
          >
            {AGENT_STEPS.items.map((step, index) => {
              const open = index === active
              return (
                <button
                  key={step.tab}
                  type='button'
                  role='tab'
                  id={`agent-step-tab-${index}`}
                  aria-selected={open}
                  aria-controls='agent-step-panel'
                  tabIndex={open ? 0 : -1}
                  ref={(node) => {
                    tabs.current[index] = node
                  }}
                  onClick={() => setActive(index)}
                  onKeyDown={(event) => onKeyDown(event, index)}
                  className={cn(
                    'flex w-full items-center gap-3 rounded-xl border p-4 text-left text-lg font-medium transition-colors',
                    open
                      ? 'border-border bg-background text-foreground shadow-sm'
                      : 'border-transparent text-muted-foreground hover:text-foreground',
                  )}
                >
                  <span
                    aria-hidden
                    className={cn(
                      'flex size-7 shrink-0 items-center justify-center rounded-full border text-sm',
                      open
                        ? 'border-brand bg-brand text-white'
                        : 'border-border',
                    )}
                  >
                    {index + 1}
                  </span>
                  {step.tab}
                </button>
              )
            })}
          </div>
          <div
            role='tabpanel'
            id='agent-step-panel'
            aria-labelledby={`agent-step-tab-${active}`}
            className='space-y-6'
          >
            <div className='space-y-2'>
              <h3 className='text-xl font-medium text-foreground'>
                {current.title}
              </h3>
              <p className='text-muted-foreground'>{current.description}</p>
            </div>
            <VisualFrame>
              <ProductImage
                key={current.file}
                file={current.file}
                alt={current.alt}
                width={684}
                height={384}
                mobile={current.mobile}
              />
            </VisualFrame>
          </div>
        </div>
      </WebContainer>
    </section>
  )
}
