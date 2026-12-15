'use client'

import { Download01Icon, RefreshIcon } from '@hugeicons-pro/core-stroke-rounded'
import { useState } from 'react'
import { SteelIcon } from '@/components/icon/icon'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button, buttonVariants } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { notify } from '@/lib/notify'
import {
  type CrmCampaignResendInput,
  crmCampaignWhatsAppErrorsExportUrl,
  useCrmCampaignWhatsAppErrors,
  useResendCrmCampaignFailed,
} from '@/src/hooks/use-crm-campaigns'
import { whatsappErrorInfo } from '@/src/lib/crm-campaign/whatsapp-error-code'
import { CRM_CAMPAIGN_ERRORS_EXPORT_MAX } from '@/src/schemas/crm-campaign.schema'
import type { CrmCampaignWhatsAppErrorsDTO } from '@/types/crm-campaign'
import { estimatedDuration } from './campaign-pace-field'

const NO_CODE = 'sem-codigo'
/** Same cap as the API: one request resends at most this many contacts. */
const RESEND_BATCH_MAX = 500

/** "cerca de 19 min", but "menos de 1 minuto" already says it is approximate. */
function durationPhrase(duration: string): string {
  return duration.startsWith('menos') ? duration : `cerca de ${duration}`
}

/** What the confirmation dialog is about to resend. */
export interface ResendTarget {
  /** Exact number of contacts, or null when only the server can tell. */
  count: number | null
  scope: string
  input: CrmCampaignResendInput
  /** Error codes in the batch that are likely to fail again. */
  riskyCodes: string[]
}

export function ResendConfirmDialog({
  target,
  sendIntervalSeconds,
  pending,
  onCancel,
  onConfirm,
}: {
  target: ResendTarget | null
  sendIntervalSeconds: number | null
  pending: boolean
  onCancel: () => void
  onConfirm: () => void
}) {
  const count = target?.count ?? null
  return (
    <AlertDialog
      open={target !== null}
      onOpenChange={(open) => {
        if (!open) onCancel()
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {count === null
              ? 'Reenviar para os contatos com erro?'
              : count > RESEND_BATCH_MAX
                ? `Reenviar para até ${RESEND_BATCH_MAX} dos ${count} contatos com erro?`
                : `Reenviar para ${count} ${count === 1 ? 'contato' : 'contatos'} com erro?`}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {target?.scope}. Só quem ainda não recebeu é reenviado, na fila da
            campanha e no ritmo escolhido
            {sendIntervalSeconds !== null ? (
              <>
                {' '}
                (1 mensagem a cada {sendIntervalSeconds} s
                {count !== null
                  ? `, ${durationPhrase(estimatedDuration(Math.min(count, RESEND_BATCH_MAX), sendIntervalSeconds))}`
                  : ''}
                )
              </>
            ) : (
              ' (ritmo mínimo do provedor)'
            )}
            .
          </AlertDialogDescription>
        </AlertDialogHeader>
        {target && target.riskyCodes.length > 0 ? (
          <p role='alert' className='text-destructive text-sm'>
            É provável que falhe de novo e pode prejudicar a qualidade do seu
            número (erro {target.riskyCodes.join(', ')}). Você pode reenviar
            mesmo assim.
          </p>
        ) : null}
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction disabled={pending} onClick={onConfirm}>
            {pending ? 'Reenviando…' : 'Reenviar'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

/**
 * Owns the resend mutation + the confirmation dialog, so the card, the
 * contacts toolbar and each row share one flow.
 */
export function useResendFlow(workspaceId: string, campaignId: string) {
  const resend = useResendCrmCampaignFailed(workspaceId, campaignId)
  const errors = useCrmCampaignWhatsAppErrors(workspaceId, campaignId)
  const [target, setTarget] = useState<ResendTarget | null>(null)

  function confirm() {
    if (!target) return
    resend.mutate(target.input, {
      onSuccess: (result) => {
        setTarget(null)
        notify.success(
          result.requeued === 0
            ? 'Nenhum contato elegível para reenviar'
            : `${result.requeued} ${result.requeued === 1 ? 'contato entrou' : 'contatos entraram'} na fila de reenvio${
                result.remaining > 0
                  ? `. Restam ${result.remaining}: reenvie de novo depois`
                  : ''
              }`,
        )
      },
      onError: (error) => {
        setTarget(null)
        notify.error(error, 'Erro ao reenviar')
      },
    })
  }

  return {
    pending: resend.isPending,
    pendingIds: resend.isPending ? (resend.variables?.recipientIds ?? []) : [],
    sendIntervalSeconds: errors.data?.sendIntervalSeconds ?? null,
    open: setTarget,
    dialog: (
      <ResendConfirmDialog
        target={target}
        sendIntervalSeconds={errors.data?.sendIntervalSeconds ?? null}
        pending={resend.isPending}
        onCancel={() => setTarget(null)}
        onConfirm={confirm}
      />
    ),
  }
}

export type ResendFlow = ReturnType<typeof useResendFlow>

export function rowResendTarget(
  name: string,
  id: string,
  code: string | null,
): ResendTarget {
  return {
    count: 1,
    scope: `Reenvio para ${name}`,
    input: { recipientIds: [id] },
    riskyCodes: code && whatsappErrorInfo(code).resendRisky ? [code] : [],
  }
}

function riskyOf(errors: CrmCampaignWhatsAppErrorsDTO | undefined) {
  return (errors?.byCode ?? [])
    .filter((entry) => entry.code && entry.resendRisky)
    .map((entry) => entry.code as string)
}

/** "Re-run failed jobs" style menu next to the contacts search. */
export function ResendMenu({
  errors,
  flow,
  errorCode,
  search,
  filteredTotal,
}: {
  errors: CrmCampaignWhatsAppErrorsDTO | undefined
  flow: ResendFlow
  errorCode: string
  search: string
  /** Rows matching the current filter (exact when a code is chosen). */
  filteredTotal: number | undefined
}) {
  if (!errors || errors.failedCount === 0) return null
  const codes = errors.byCode.filter((entry) => entry.code)
  const filtered = Boolean(errorCode || search)
  const exactFiltered = errorCode ? filteredTotal : undefined

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant='outline' size='sm' disabled={flow.pending} />}
      >
        <SteelIcon icon={RefreshIcon} strokeWidth={2} />
        Reenviar
      </DropdownMenuTrigger>
      <DropdownMenuContent align='end' className='w-72'>
        <DropdownMenuItem
          onClick={() =>
            flow.open({
              count: errors.failedCount,
              scope: 'Todos os contatos com erro nesta campanha',
              input: {},
              riskyCodes: riskyOf(errors),
            })
          }
        >
          Reenviar todos com erro ({errors.failedCount})
        </DropdownMenuItem>
        {codes.map((entry) => (
          <DropdownMenuItem
            key={entry.code}
            onClick={() =>
              flow.open({
                count: entry.count,
                scope: `Contatos com o erro ${entry.code}`,
                input: { errorCode: entry.code as string },
                riskyCodes: entry.resendRisky ? [entry.code as string] : [],
              })
            }
          >
            Reenviar só {entry.code} ({entry.count})
          </DropdownMenuItem>
        ))}
        {filtered ? (
          <DropdownMenuItem
            onClick={() =>
              flow.open({
                count: exactFiltered ?? null,
                scope: 'Contatos com erro que aparecem no filtro atual',
                input: {
                  ...(errorCode ? { errorCode } : {}),
                  ...(search ? { search } : {}),
                },
                riskyCodes:
                  errorCode && whatsappErrorInfo(errorCode).resendRisky
                    ? [errorCode]
                    : riskyOf(errors),
              })
            }
          >
            Reenviar os filtrados
            {exactFiltered !== undefined ? ` (${exactFiltered})` : ''}
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** Failure counts by Meta error code, with the chosen pace beside them. */
export function CampaignWhatsAppErrorsCard({
  workspaceId,
  campaignId,
  live,
  errorCode,
  onFilter,
}: {
  workspaceId: string
  campaignId: string
  live: boolean
  errorCode: string
  onFilter: (code: string) => void
}) {
  const errors = useCrmCampaignWhatsAppErrors(workspaceId, campaignId, live)
  const data = errors.data
  if (!data || data.failedCount === 0) return null
  const exportCount = errorCode
    ? (data.byCode.find((entry) => entry.code === errorCode)?.count ??
      data.failedCount)
    : data.failedCount
  const exportCut = exportCount > CRM_CAMPAIGN_ERRORS_EXPORT_MAX

  return (
    <section
      aria-label='Erros do WhatsApp'
      className='flex min-w-0 flex-col gap-3 rounded-xl border p-4'
    >
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <div className='min-w-0'>
          <h2 className='font-medium text-sm'>Erros do WhatsApp</h2>
          <p className='text-muted-foreground text-xs'>
            {data.failedCount} de {data.sentCount} mensagens deram erro (
            {data.failedPercent}%)
            {data.sendIntervalSeconds !== null
              ? `, com 1 mensagem a cada ${data.sendIntervalSeconds} s.`
              : ', no ritmo mínimo do provedor.'}
          </p>
        </div>
        <a
          href={crmCampaignWhatsAppErrorsExportUrl(
            workspaceId,
            campaignId,
            errorCode,
          )}
          download
          className={buttonVariants({ variant: 'outline', size: 'sm' })}
        >
          <SteelIcon icon={Download01Icon} strokeWidth={2} />
          Baixar CSV{errorCode ? ` (${errorCode})` : ''}
        </a>
      </div>
      {exportCut ? (
        <p className='text-muted-foreground text-xs'>
          O CSV traz só os primeiros {CRM_CAMPAIGN_ERRORS_EXPORT_MAX} contatos.
          Filtre por código de erro para baixar o restante.
        </p>
      ) : null}
      <ul className='flex flex-col divide-y'>
        {data.byCode.map((entry) => {
          const key = entry.code ?? NO_CODE
          const info = whatsappErrorInfo(entry.code)
          const active = entry.code !== null && errorCode === entry.code
          return (
            <li
              key={key}
              className='flex flex-wrap items-center justify-between gap-2 py-2'
            >
              <span className='min-w-0 flex-1 text-sm'>
                <span className='font-medium'>
                  {entry.code ? `Erro ${entry.code}` : 'Sem código'}
                </span>{' '}
                <span className='text-muted-foreground'>{info.title}</span>
              </span>
              <span className='flex items-center gap-2 text-xs tabular-nums'>
                {entry.count} ({entry.percent}%)
                {entry.code ? (
                  <Button
                    variant='outline'
                    size='sm'
                    aria-pressed={active}
                    onClick={() => onFilter(active ? '' : (entry.code ?? ''))}
                  >
                    {active ? 'Limpar filtro' : 'Ver contatos'}
                  </Button>
                ) : null}
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
