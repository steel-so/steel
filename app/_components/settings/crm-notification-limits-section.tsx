'use client'

import { useEffect, useState } from 'react'
import { Muted } from '@/components/typography/text/muted'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { notify } from '@/lib/notify'
import {
  useCrmNotificationLimits,
  useCrmNotificationPreferences,
  useUpdateCrmNotificationLimits,
} from '@/src/hooks/use-crm-notifications'
import type { CrmNotificationKindId } from '@/src/lib/crm-notification-catalog'

function toggled(
  list: CrmNotificationKindId[],
  kind: CrmNotificationKindId,
  on: boolean,
): CrmNotificationKindId[] {
  const without = list.filter((item) => item !== kind)
  return on ? [...without, kind] : without
}

/**
 * Configurações › Notificações, for OWNER/ADMIN only: the workspace limits of
 * the CRM notices. Master switch, kinds turned off, kinds users cannot mute,
 * the daily cap per user (the extra notices become one digest) and the quiet
 * hours (America/Sao_Paulo; urgent kinds ignore them).
 */
export function CrmNotificationLimitsSection({
  workspaceId,
  isPrivileged,
}: {
  workspaceId: string
  isPrivileged: boolean
}) {
  const limits = useCrmNotificationLimits(workspaceId)
  const kinds = useCrmNotificationPreferences(workspaceId)
  const update = useUpdateCrmNotificationLimits(workspaceId)

  const [enabled, setEnabled] = useState(true)
  const [disabledKinds, setDisabledKinds] = useState<CrmNotificationKindId[]>(
    [],
  )
  const [mandatoryKinds, setMandatoryKinds] = useState<CrmNotificationKindId[]>(
    [],
  )
  const [cap, setCap] = useState('50')
  const [quietStart, setQuietStart] = useState('')
  const [quietEnd, setQuietEnd] = useState('')
  const [managersOnStage, setManagersOnStage] = useState(false)
  const [pendingDays, setPendingDays] = useState('3')

  const settings = limits.data
  useEffect(() => {
    if (!settings) return
    setEnabled(settings.crmNotificationsEnabled)
    setDisabledKinds(settings.disabledNotificationKinds)
    setMandatoryKinds(settings.mandatoryNotificationKinds)
    setCap(String(settings.crmNotificationDailyCapPerUser))
    setQuietStart(settings.crmNotificationQuietStart ?? '')
    setQuietEnd(settings.crmNotificationQuietEnd ?? '')
    setManagersOnStage(settings.notifyManagersOnStageAuto)
    setPendingDays(String(settings.proposalPendingDays))
  }, [settings])

  if (!isPrivileged || limits.isError) return null
  if (limits.isLoading || !settings) return <Muted>Carregando limites…</Muted>

  const capValue = Number(cap)
  const capValid =
    Number.isInteger(capValue) && capValue >= 1 && capValue <= 1000
  const daysValue = Number(pendingDays)
  const daysValid =
    Number.isInteger(daysValue) && daysValue >= 1 && daysValue <= 60
  const quietPairValid = (quietStart === '') === (quietEnd === '')

  function handleSave() {
    if (!capValid) {
      notify.error('Informe um limite diário entre 1 e 1000 avisos.')
      return
    }
    if (!daysValid) {
      notify.error('Informe de 1 a 60 dias para propostas pendentes.')
      return
    }
    if (!quietPairValid) {
      notify.error('Informe o início e o fim do horário de silêncio.')
      return
    }
    update.mutate(
      {
        crmNotificationsEnabled: enabled,
        disabledNotificationKinds: disabledKinds,
        mandatoryNotificationKinds: mandatoryKinds,
        crmNotificationDailyCapPerUser: capValue,
        crmNotificationQuietStart: quietStart === '' ? null : quietStart,
        crmNotificationQuietEnd: quietEnd === '' ? null : quietEnd,
        notifyManagersOnStageAuto: managersOnStage,
        proposalPendingDays: daysValue,
      },
      {
        onSuccess: () => notify.success('Limites de notificação salvos'),
        onError: (error) => notify.error(error),
      },
    )
  }

  return (
    <Card data-testid='crm-notification-limits'>
      <CardHeader>
        <CardTitle>Limites dos avisos do CRM</CardTitle>
        <CardDescription>
          Regras do workspace para todos os usuários. Só proprietários e
          administradores alteram.
        </CardDescription>
      </CardHeader>
      <CardContent className='flex flex-col gap-6'>
        <FieldGroup>
          <Field orientation='horizontal'>
            <Switch
              id='crm-notifications-enabled'
              checked={enabled}
              onCheckedChange={(checked) => setEnabled(checked === true)}
            />
            <div className='flex flex-col gap-1'>
              <FieldLabel htmlFor='crm-notifications-enabled'>
                Avisos do CRM ligados
              </FieldLabel>
              <FieldDescription>
                Desligado, nenhum aviso do catálogo é enviado a ninguém.
              </FieldDescription>
            </div>
          </Field>

          <Field>
            <FieldLabel htmlFor='crm-notification-cap'>
              Limite diário por usuário
            </FieldLabel>
            <Input
              id='crm-notification-cap'
              type='number'
              min={1}
              max={1000}
              value={cap}
              onChange={(e) => setCap(e.target.value)}
              aria-invalid={!capValid}
              className='max-w-40'
            />
            <FieldDescription>
              Passado o limite, os avisos do dia viram um único resumo.
            </FieldDescription>
          </Field>

          <Field>
            <FieldLabel htmlFor='crm-notification-quiet-start'>
              Horário de silêncio (Brasília)
            </FieldLabel>
            <div className='flex items-center gap-2'>
              <Input
                id='crm-notification-quiet-start'
                type='time'
                value={quietStart}
                onChange={(e) => setQuietStart(e.target.value)}
                aria-label='Início do silêncio'
                aria-invalid={!quietPairValid}
                className='max-w-32'
              />
              <span className='text-muted-foreground text-sm'>até</span>
              <Input
                id='crm-notification-quiet-end'
                type='time'
                value={quietEnd}
                onChange={(e) => setQuietEnd(e.target.value)}
                aria-label='Fim do silêncio'
                aria-invalid={!quietPairValid}
                className='max-w-32'
              />
            </div>
            <FieldDescription>
              Os avisos desse período chegam quando ele termina. Respostas de
              lead e interesse comercial da IA são urgentes e ignoram o
              silêncio. Deixe os dois campos vazios para desligar.
            </FieldDescription>
          </Field>

          <Field orientation='horizontal'>
            <Switch
              id='crm-notification-managers-stage'
              checked={managersOnStage}
              onCheckedChange={(checked) =>
                setManagersOnStage(checked === true)
              }
            />
            <FieldLabel htmlFor='crm-notification-managers-stage'>
              Avisar também os gestores quando a etapa muda sozinha
            </FieldLabel>
          </Field>

          <Field>
            <FieldLabel htmlFor='crm-notification-pending-days'>
              Proposta pendente após (dias sem resposta)
            </FieldLabel>
            <Input
              id='crm-notification-pending-days'
              type='number'
              min={1}
              max={60}
              value={pendingDays}
              onChange={(e) => setPendingDays(e.target.value)}
              aria-invalid={!daysValid}
              className='max-w-40'
            />
          </Field>
        </FieldGroup>

        <div className='divide-y' data-testid='crm-notification-limit-kinds'>
          {(kinds.data ?? []).map((item) => {
            const active = !disabledKinds.includes(item.kind)
            const mandatory = mandatoryKinds.includes(item.kind)
            return (
              <div
                key={item.kind}
                className='flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between'
              >
                <span className='text-sm'>{item.label}</span>
                <div className='flex items-center gap-4'>
                  <label
                    htmlFor={`crm-limit-${item.kind}-active`}
                    className='flex items-center gap-2 text-muted-foreground text-xs'
                  >
                    Ativo
                    <Switch
                      id={`crm-limit-${item.kind}-active`}
                      checked={active}
                      aria-label={`${active ? 'Desativar' : 'Ativar'} ${item.label}`}
                      onCheckedChange={(checked) => {
                        setDisabledKinds((current) =>
                          toggled(current, item.kind, checked !== true),
                        )
                        if (checked !== true) {
                          setMandatoryKinds((current) =>
                            toggled(current, item.kind, false),
                          )
                        }
                      }}
                    />
                  </label>
                  <label
                    htmlFor={`crm-limit-${item.kind}-mandatory`}
                    className='flex items-center gap-2 text-muted-foreground text-xs'
                  >
                    Obrigatório
                    <Switch
                      id={`crm-limit-${item.kind}-mandatory`}
                      checked={mandatory}
                      aria-label={`${mandatory ? 'Tornar opcional' : 'Tornar obrigatório'} ${item.label}`}
                      onCheckedChange={(checked) => {
                        setMandatoryKinds((current) =>
                          toggled(current, item.kind, checked === true),
                        )
                        if (checked === true) {
                          setDisabledKinds((current) =>
                            toggled(current, item.kind, false),
                          )
                        }
                      }}
                    />
                  </label>
                </div>
              </div>
            )
          })}
        </div>

        <div className='flex justify-end'>
          <Button onClick={handleSave} disabled={update.isPending}>
            {update.isPending ? 'Salvando...' : 'Salvar limites'}
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
