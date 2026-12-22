'use client'

import { useState } from 'react'
import { cn } from '@/lib/utils'
import { Eyebrow, WebContainer } from '../sections'
import { FAQ } from './steel-agents-content'

/** Accordion: one answer open at a time, buttons reachable by keyboard. */
export function Faq() {
  const [open, setOpen] = useState<number | null>(0)
  return (
    <section data-section='faq' className='py-20 sm:py-28'>
      <WebContainer className='mx-auto max-w-4xl space-y-10'>
        <div className='space-y-4 text-center'>
          <Eyebrow>{FAQ.eyebrow}</Eyebrow>
          <h2 className='text-3xl leading-tight font-normal tracking-tight text-balance text-foreground sm:text-4xl'>
            {FAQ.title}
          </h2>
        </div>
        <ul className='border-t border-border'>
          {FAQ.items.map((item, index) => {
            const expanded = open === index
            return (
              <li key={item.question} className='border-b border-border'>
                <h3>
                  <button
                    type='button'
                    id={`faq-question-${index}`}
                    aria-expanded={expanded}
                    aria-controls={`faq-answer-${index}`}
                    onClick={() => setOpen(expanded ? null : index)}
                    className='flex w-full items-center justify-between gap-4 py-5 text-left text-lg font-medium text-foreground'
                  >
                    {item.question}
                    <span
                      aria-hidden
                      className={cn(
                        'shrink-0 text-2xl text-muted-foreground transition-transform',
                        expanded && 'rotate-45',
                      )}
                    >
                      +
                    </span>
                  </button>
                </h3>
                {expanded && (
                  <p
                    role='region'
                    id={`faq-answer-${index}`}
                    aria-labelledby={`faq-question-${index}`}
                    className='pb-5 text-muted-foreground'
                  >
                    {item.answer}
                  </p>
                )}
              </li>
            )
          })}
        </ul>
      </WebContainer>
    </section>
  )
}
