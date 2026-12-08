'use client'

import {
  Building03Icon,
  Cancel01Icon,
  Location01Icon,
} from '@hugeicons-pro/core-stroke-rounded'
import {
  STAGE_LABELS,
  STAGE_STYLES,
} from '@/app/_components/crm/crm-lead-stage'
import { SteelIcon } from '@/components/icon/icon'
import { Button } from '@/components/ui/button'
import { ConfirmAction } from '@/components/ui/confirm-action'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { cn } from '@/lib/utils'
import type { CrmMailingListMemberDTO } from '@/types/crm-email-marketing'
import {
  initials,
  MEMBER_STATUS_DOTS,
  MEMBER_STATUS_HINTS,
  MEMBER_STATUS_LABELS,
  MEMBER_STATUS_STYLES,
  MEMBER_STATUSES,
  type MemberStatus,
  memberLocation,
  TEMPERATURE_LABELS,
  TEMPERATURE_STYLES,
} from './mailing-list-labels'

function Chip({
  children,
  className,
  title,
}: {
  children: React.ReactNode
  className?: string
  title?: string
}) {
  return (
    <span
      title={title}
      className={cn(
        'inline-flex max-w-full items-center gap-1 truncate rounded-full border px-2 py-0.5 text-[11px]',
        className,
      )}
    >
      {children}
    </span>
  )
}

export function MemberRow({
  member,
  optedOut,
  statusPending,
  onStatusChange,
  onRemove,
}: {
  member: CrmMailingListMemberDTO
  optedOut: boolean
  statusPending: boolean
  onStatusChange: (status: MemberStatus) => void
  onRemove: () => void
}) {
  const address = member.email ?? member.phone ?? ''
  const location = memberLocation(member)
  const receives = member.status === 'ACTIVE' && !optedOut

  return (
    <li
      className={cn(
        'flex items-start gap-3 px-3 py-2.5 transition-colors hover:bg-muted/40',
        !receives && 'bg-muted/20',
      )}
    >
      <span
        aria-hidden
        className={cn(
          'mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-muted font-medium text-muted-foreground text-xs',
          !receives && 'opacity-60',
        )}
      >
        {initials(member.name, address)}
      </span>

      <div className='min-w-0 flex-1'>
        <div className='flex min-w-0 items-center gap-2'>
          <span className='truncate font-medium text-sm'>
            {member.name ?? address}
          </span>
          {optedOut ? (
            <Chip
              className='shrink-0 border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400'
              title='Descadastrado das campanhas (LGPD) — não receberá'
            >
              Descadastrado
            </Chip>
          ) : null}
        </div>
        {member.name ? (
          <div className='truncate text-muted-foreground text-xs'>
            {address}
          </div>
        ) : null}

        {member.company ||
        location ||
        member.origin ||
        member.temperature ||
        member.leadStage ? (
          <div className='mt-1.5 flex flex-wrap gap-1'>
            {member.temperature ? (
              <Chip className={TEMPERATURE_STYLES[member.temperature]}>
                {TEMPERATURE_LABELS[member.temperature]}
              </Chip>
            ) : null}
            {member.leadStage ? (
              <Chip
                className={cn(
                  'border-transparent',
                  STAGE_STYLES[member.leadStage],
                )}
              >
                {STAGE_LABELS[member.leadStage]}
              </Chip>
            ) : null}
            {member.company ? (
              <Chip className='text-muted-foreground'>
                <SteelIcon
                  icon={Building03Icon}
                  strokeWidth={2}
                  className='size-3'
                />
                {member.company}
              </Chip>
            ) : null}
            {location ? (
              <Chip className='text-muted-foreground'>
                <SteelIcon
                  icon={Location01Icon}
                  strokeWidth={2}
                  className='size-3'
                />
                {location}
              </Chip>
            ) : null}
            {member.origin ? (
              <Chip className='text-muted-foreground'>{member.origin}</Chip>
            ) : null}
          </div>
        ) : null}

        <div
          className='mt-1 text-[11px] text-muted-foreground tabular-nums'
          title='Campanhas enviadas e lidas (abertas) por este contato'
        >
          {member.campaignsSent === 0
            ? 'Sem envios'
            : `${member.campaignsSent} enviada${member.campaignsSent === 1 ? '' : 's'} · ${member.campaignsRead} lida${member.campaignsRead === 1 ? '' : 's'}`}
        </div>
      </div>

      <Select
        value={member.status}
        disabled={statusPending}
        onValueChange={(next) => next && onStatusChange(next as MemberStatus)}
      >
        <SelectTrigger
          size='sm'
          aria-label={`Status de ${address}`}
          className={cn(
            'h-7 w-[7.5rem] shrink-0 gap-1.5 text-xs',
            MEMBER_STATUS_STYLES[member.status],
          )}
        >
          <SelectValue>
            {(value: MemberStatus) => (
              <span className='flex items-center gap-1.5'>
                <span
                  className={cn(
                    'size-1.5 rounded-full',
                    MEMBER_STATUS_DOTS[value],
                  )}
                />
                {MEMBER_STATUS_LABELS[value]}
              </span>
            )}
          </SelectValue>
        </SelectTrigger>
        <SelectContent align='end'>
          {MEMBER_STATUSES.map((status) => (
            <SelectItem key={status} value={status}>
              <div className='flex flex-col'>
                <span>{MEMBER_STATUS_LABELS[status]}</span>
                <span className='text-[11px] text-muted-foreground'>
                  {MEMBER_STATUS_HINTS[status]}
                </span>
              </div>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <ConfirmAction
        trigger={
          <Button
            variant='ghost'
            size='icon-sm'
            aria-label={`Remover ${address} da lista`}
            className='shrink-0 text-muted-foreground hover:text-destructive'
          >
            <SteelIcon icon={Cancel01Icon} strokeWidth={2} />
          </Button>
        }
        title='Remover da lista e marcar como desqualificado?'
        description={`${address} sai desta lista e é marcado como desqualificado: leads abertos com este e-mail são fechados como perdidos (motivo "Desqualificado") e o contato deixa de receber campanhas de e-mail. O cadastro continua no CRM. Para só pausar os envios, use o status Inativo ou Bloqueado.`}
        confirmLabel='Remover e desqualificar'
        onConfirm={onRemove}
      />
    </li>
  )
}
