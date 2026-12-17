'use client'

import { Clock01Icon, Tick02Icon } from '@hugeicons-pro/core-stroke-rounded'
import { useEffect, useId, useRef, useState } from 'react'
import { SteelIcon } from '@/components/icon/icon'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import type { AiChoiceCardDTO, AiChoiceOptionDTO } from '@/types/steel-ai'

/**
 * Card of the agent's structured question (ADR 0080): clickable options
 * instead of a text questionnaire. It only collects the answer; the server
 * revalidates the ids against the options it saved with the question. The
 * labels are plain text (never HTML or instructions).
 */

const OTHER_MAX = 200

/** What the card hands over when the user answers. */
export interface SteelAiChoiceAnswer {
  toolCallId: string
  optionIds: string[]
  other?: string
  /** Human-readable text of the answer (labels, or the free text). */
  text: string
}

interface LocalAnswer {
  labels: string[]
  other?: string
}

function fold(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
}

function answerText(answer: { labels: string[]; other?: string }): string {
  return answer.other ?? answer.labels.join(', ')
}

function OptionBody({ option }: { option: AiChoiceOptionDTO }) {
  return (
    <span className='min-w-0 break-words text-left'>
      <span className='block font-medium'>{option.label}</span>
      {option.description ? (
        <span className='block font-normal text-muted-foreground text-xs'>
          {option.description}
        </span>
      ) : null}
    </span>
  )
}

const OPTION_BUTTON =
  'h-auto min-h-11 w-full justify-start whitespace-normal px-3 py-2 sm:min-h-9 sm:w-auto sm:max-w-full'

function OtherForm({
  disabled,
  onSubmit,
  onCancel,
}: {
  disabled: boolean
  onSubmit: (text: string) => void
  onCancel: () => void
}) {
  const [text, setText] = useState('')
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    ref.current?.focus()
  }, [])
  const value = text.trim()
  return (
    <form
      className='flex flex-col gap-2 sm:flex-row'
      onSubmit={(event) => {
        event.preventDefault()
        if (value && !disabled) onSubmit(value)
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation()
          onCancel()
        }
      }}
    >
      <Input
        ref={ref}
        value={text}
        maxLength={OTHER_MAX}
        aria-label='Sua resposta'
        placeholder='Escreva a sua resposta'
        disabled={disabled}
        onChange={(event) => setText(event.target.value)}
      />
      <div className='flex gap-2'>
        <Button type='submit' size='sm' disabled={disabled || !value}>
          Enviar
        </Button>
        <Button type='button' size='sm' variant='ghost' onClick={onCancel}>
          Cancelar
        </Button>
      </div>
    </form>
  )
}

function EntityPicker({
  card,
  disabled,
  onPick,
}: {
  card: AiChoiceCardDTO
  disabled: boolean
  onPick: (option: AiChoiceOptionDTO) => void
}) {
  const [query, setQuery] = useState('')
  const needle = fold(query.trim())
  const shown = needle
    ? card.options.filter((o) => fold(o.label).includes(needle))
    : card.options
  return (
    <div className='space-y-2'>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          if (shown.length === 1 && !disabled) onPick(shown[0])
        }}
      >
        <Input
          type='search'
          value={query}
          aria-label='Buscar opção'
          placeholder='Buscar pelo nome'
          disabled={disabled}
          onChange={(event) => setQuery(event.target.value)}
        />
      </form>
      {shown.length === 0 ? (
        <p role='status' className='text-muted-foreground text-xs'>
          Nenhuma opção encontrada.
        </p>
      ) : (
        <ul
          aria-label='Opções'
          className='max-h-56 space-y-1.5 overflow-y-auto pr-1'
        >
          {shown.map((option) => (
            <li key={option.id}>
              <Button
                type='button'
                variant='outline'
                disabled={disabled}
                className={cn(OPTION_BUTTON, 'sm:w-full')}
                onClick={() => onPick(option)}
              >
                <OptionBody option={option} />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {card.truncated && card.total ? (
        <p className='text-muted-foreground text-xs'>
          {`Mostrando ${card.options.length} de ${card.total.toLocaleString('pt-BR')}. Busque pelo nome ou peça ao agente para filtrar.`}
        </p>
      ) : null}
    </div>
  )
}

function MultiPicker({
  card,
  disabled,
  onConfirm,
}: {
  card: AiChoiceCardDTO
  disabled: boolean
  onConfirm: (options: AiChoiceOptionDTO[]) => void
}) {
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const chosen = card.options.filter((o) => selected.has(o.id))
  return (
    <fieldset className='space-y-2' disabled={disabled}>
      <legend className='sr-only'>{card.question}</legend>
      <ul className='space-y-1.5'>
        {card.options.map((option) => (
          <li key={option.id}>
            <label className='flex min-h-11 cursor-pointer items-start gap-2.5 rounded-lg border bg-background px-3 py-2 text-sm has-[:checked]:border-primary has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50 sm:min-h-9'>
              <input
                type='checkbox'
                className='mt-0.5 size-4 shrink-0 accent-primary'
                checked={selected.has(option.id)}
                onChange={(event) => {
                  const next = new Set(selected)
                  if (event.target.checked) next.add(option.id)
                  else next.delete(option.id)
                  setSelected(next)
                }}
              />
              <OptionBody option={option} />
            </label>
          </li>
        ))}
      </ul>
      <Button
        type='button'
        size='sm'
        disabled={disabled || chosen.length === 0}
        onClick={() => onConfirm(chosen)}
      >
        Confirmar
        {chosen.length > 0 ? ` (${chosen.length})` : ''}
      </Button>
    </fieldset>
  )
}

/**
 * The card. `onAnswer` is absent when the question can no longer be answered
 * (the user wrote something else): it then reads "Pergunta expirada".
 * `disabled` keeps it visible but inert (the reply is still streaming).
 */
export function SteelAiChoiceCard({
  callId,
  card,
  disabled = false,
  onAnswer,
}: {
  callId: string
  card: AiChoiceCardDTO
  disabled?: boolean
  /** Resolves false when the answer was rejected (the card reopens). */
  onAnswer?: (answer: SteelAiChoiceAnswer) => Promise<boolean> | boolean
}) {
  const titleId = useId()
  const [local, setLocal] = useState<LocalAnswer | null>(null)
  const [otherOpen, setOtherOpen] = useState(false)
  const otherButton = useRef<HTMLButtonElement>(null)
  const answer = card.answer ?? local
  const expired = !answer && (card.expired === true || !onAnswer)
  const busy = disabled || local !== null

  async function submit(options: AiChoiceOptionDTO[], other?: string) {
    if (!onAnswer || busy) return
    const labels = options.map((o) => o.label)
    const text = answerText({ labels, other })
    setLocal({ labels, ...(other && { other }) })
    setOtherOpen(false)
    const accepted = await onAnswer({
      toolCallId: callId,
      optionIds: options.map((o) => o.id),
      ...(other && { other }),
      text,
    })
    if (accepted === false) setLocal(null)
  }

  const shell = cn(
    'min-w-0 max-w-full space-y-2.5 rounded-xl border bg-card px-3 py-3 text-sm sm:px-4',
    expired && 'bg-muted/40 text-muted-foreground',
  )

  if (answer) {
    return (
      <section
        role='group'
        aria-labelledby={titleId}
        data-state='answered'
        className={shell}
      >
        <p id={titleId} className='break-words font-medium'>
          {card.question}
        </p>
        <p className='flex items-start gap-1.5 text-muted-foreground text-xs'>
          <SteelIcon
            icon={Tick02Icon}
            strokeWidth={2}
            aria-hidden
            className='mt-px size-3.5 shrink-0 text-primary'
          />
          <span className='min-w-0 break-words'>
            <span>Resposta: </span>
            <span className='font-medium text-foreground'>
              {answerText(answer)}
            </span>
          </span>
        </p>
      </section>
    )
  }

  if (expired) {
    return (
      <section
        role='group'
        aria-labelledby={titleId}
        data-state='expired'
        className={shell}
      >
        <p id={titleId} className='break-words'>
          {card.question}
        </p>
        <p className='flex items-center gap-1.5 text-xs'>
          <SteelIcon
            icon={Clock01Icon}
            strokeWidth={2}
            aria-hidden
            className='size-3.5 shrink-0'
          />
          Pergunta expirada
        </p>
      </section>
    )
  }

  return (
    <section
      role='group'
      aria-labelledby={titleId}
      data-state='open'
      className={shell}
    >
      <p id={titleId} className='break-words font-medium'>
        {card.question}
      </p>
      {card.kind === 'entity' ? (
        <EntityPicker
          card={card}
          disabled={busy}
          onPick={(option) => void submit([option])}
        />
      ) : card.kind === 'multi' ? (
        <MultiPicker
          card={card}
          disabled={busy}
          onConfirm={(options) => void submit(options)}
        />
      ) : (
        <ul
          aria-label='Opções'
          className='flex flex-col gap-1.5 sm:flex-row sm:flex-wrap'
        >
          {card.options.map((option) => (
            <li key={option.id} className='min-w-0 sm:max-w-full'>
              <Button
                type='button'
                variant='outline'
                disabled={busy}
                className={OPTION_BUTTON}
                onClick={() => void submit([option])}
              >
                <OptionBody option={option} />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {card.allowOther ? (
        otherOpen ? (
          <OtherForm
            disabled={busy}
            onSubmit={(text) => void submit([], text)}
            onCancel={() => {
              setOtherOpen(false)
              requestAnimationFrame(() => otherButton.current?.focus())
            }}
          />
        ) : (
          <Button
            ref={otherButton}
            type='button'
            variant='ghost'
            size='sm'
            disabled={busy}
            onClick={() => setOtherOpen(true)}
          >
            Outro...
          </Button>
        )
      ) : null}
    </section>
  )
}
