'use client'

import * as React from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { notify } from '@/lib/notify'
import {
  cancelCrmDemoMeeting,
  completeCrmDemoMeeting,
  type DemoMeetingTarget,
  rescheduleCrmDemoMeeting,
  scheduleCrmDemoMeeting,
  useCrmDemoMeetings,
} from '@/src/hooks/use-crm-demo-meetings'
import type { CrmCalendarEventDTO } from '@/types/crm-email-sync'

const dateTimeFmt = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
})

const STATUS_LABEL: Record<CrmCalendarEventDTO['status'], string> = {
  SCHEDULED: 'Agendada',
  DONE: 'Concluída',
  CANCELED: 'Cancelada',
}

const FORMAT_LABEL = { ONLINE: 'Online', IN_PERSON: 'Presencial' } as const

function toLocalInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/**
 * Demo meetings of an opportunity or lead: schedule (needs an opportunity),
 * reschedule, cancel and mark as done. Reminders go out through the
 * notification worker an hour before the start.
 */
export function CrmDemoMeetingsSection({
  workspaceId,
  opportunityId,
  leadId,
  schedulingOpportunityId,
  canEdit = true,
}: DemoMeetingTarget & {
  workspaceId: string
  /** Opportunity a new demo is attached to (defaults to `opportunityId`). */
  schedulingOpportunityId?: string
  canEdit?: boolean
}) {
  const { items, isLoading, refetch } = useCrmDemoMeetings(workspaceId, {
    opportunityId,
    leadId,
  })
  const targetOpportunity = schedulingOpportunityId ?? opportunityId
  const [startsAt, setStartsAt] = React.useState('')
  const [format, setFormat] = React.useState<'ONLINE' | 'IN_PERSON'>('ONLINE')
  const [location, setLocation] = React.useState('')
  const [attendees, setAttendees] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [reschedulingId, setReschedulingId] = React.useState<string | null>(
    null,
  )
  const [newStart, setNewStart] = React.useState('')

  async function handleSchedule() {
    if (!targetOpportunity || !startsAt) return
    setBusy(true)
    const result = await scheduleCrmDemoMeeting(
      workspaceId,
      targetOpportunity,
      {
        startsAt: new Date(startsAt),
        format,
        location: location.trim() || undefined,
        attendees: attendees
          .split(/[,\s;]+/)
          .map((email) => email.trim())
          .filter(Boolean),
      },
    )
    setBusy(false)
    if (!result.ok) {
      notify.error(result.message ?? 'Não foi possível agendar a demonstração.')
      return
    }
    if (result.data?.leadSync === 'FAILED') {
      notify.warning(
        'Demonstração agendada, mas não foi registrada na reunião do lead (o lead precisa estar em "Interesse/Oportunidade").',
      )
    } else {
      notify.success('Demonstração agendada.')
    }
    setStartsAt('')
    setLocation('')
    setAttendees('')
    await refetch()
  }

  async function run(
    action: () => Promise<{ ok: boolean; message?: string }>,
    success: string,
  ) {
    setBusy(true)
    const result = await action()
    setBusy(false)
    if (!result.ok) {
      notify.error(result.message ?? 'Não foi possível atualizar.')
      return
    }
    notify.success(success)
    setReschedulingId(null)
    setNewStart('')
    await refetch()
  }

  return (
    <div className='flex flex-col gap-3' data-testid='demo-meetings-section'>
      <span className='font-medium text-sm'>Demonstrações</span>

      {canEdit && targetOpportunity ? (
        <div className='flex flex-col gap-2 rounded-lg border p-2.5'>
          <div className='flex flex-wrap items-center gap-2'>
            <Input
              type='datetime-local'
              value={startsAt}
              min={toLocalInput(new Date())}
              onChange={(e) => setStartsAt(e.target.value)}
              aria-label='Data e hora da demonstração'
              className='h-8 w-48'
            />
            {(['ONLINE', 'IN_PERSON'] as const).map((option) => (
              <Button
                key={option}
                size='xs'
                variant={format === option ? 'default' : 'outline'}
                aria-pressed={format === option}
                onClick={() => setFormat(option)}
              >
                {FORMAT_LABEL[option]}
              </Button>
            ))}
          </div>
          <Input
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder={
              format === 'ONLINE' ? 'Link da videochamada' : 'Endereço'
            }
            aria-label='Link ou endereço da demonstração'
            className='h-8'
          />
          <Input
            value={attendees}
            onChange={(e) => setAttendees(e.target.value)}
            placeholder='Participantes (e-mails separados por vírgula)'
            aria-label='Participantes da demonstração'
            className='h-8'
          />
          <Button
            size='sm'
            className='self-end'
            disabled={busy || !startsAt}
            onClick={() => void handleSchedule()}
          >
            Agendar demonstração
          </Button>
        </div>
      ) : null}

      {isLoading ? (
        <p className='text-muted-foreground text-sm'>Carregando…</p>
      ) : items.length === 0 ? (
        <p className='text-muted-foreground text-sm'>
          Nenhuma demonstração agendada.
        </p>
      ) : (
        <ul className='flex flex-col gap-1.5'>
          {items.map((meeting) => (
            <li
              key={meeting.id}
              className='flex flex-col gap-1.5 rounded-md border px-2 py-1.5 text-sm'
            >
              <div className='flex items-center gap-2'>
                <span className='min-w-0 flex-1 truncate'>{meeting.title}</span>
                <span className='text-muted-foreground text-xs'>
                  {dateTimeFmt.format(new Date(meeting.startsAt))}
                </span>
                <span className='rounded-full bg-muted px-2 py-0.5 text-xs'>
                  {STATUS_LABEL[meeting.status]}
                </span>
              </div>
              {meeting.location ? (
                <span className='truncate text-muted-foreground text-xs'>
                  {meeting.format ? `${FORMAT_LABEL[meeting.format]} · ` : ''}
                  {meeting.location}
                </span>
              ) : null}
              {canEdit && meeting.status === 'SCHEDULED' ? (
                reschedulingId === meeting.id ? (
                  <div className='flex items-center gap-2'>
                    <Input
                      type='datetime-local'
                      value={newStart}
                      min={toLocalInput(new Date())}
                      onChange={(e) => setNewStart(e.target.value)}
                      aria-label='Nova data e hora'
                      className='h-7 w-48'
                    />
                    <Button
                      size='xs'
                      disabled={busy || !newStart}
                      onClick={() =>
                        void run(
                          () =>
                            rescheduleCrmDemoMeeting(
                              workspaceId,
                              meeting.id,
                              new Date(newStart),
                            ),
                          'Demonstração reagendada.',
                        )
                      }
                    >
                      Confirmar
                    </Button>
                  </div>
                ) : (
                  <div className='flex items-center gap-1'>
                    <Button
                      size='xs'
                      variant='outline'
                      disabled={busy}
                      onClick={() => setReschedulingId(meeting.id)}
                    >
                      Reagendar
                    </Button>
                    <Button
                      size='xs'
                      variant='outline'
                      disabled={busy}
                      onClick={() =>
                        void run(
                          () => completeCrmDemoMeeting(workspaceId, meeting.id),
                          'Demonstração concluída.',
                        )
                      }
                    >
                      Concluir
                    </Button>
                    <Button
                      size='xs'
                      variant='ghost'
                      disabled={busy}
                      onClick={() =>
                        void run(
                          () => cancelCrmDemoMeeting(workspaceId, meeting.id),
                          'Demonstração cancelada.',
                        )
                      }
                    >
                      Cancelar
                    </Button>
                  </div>
                )
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
