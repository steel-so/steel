'use client'

import { useEffect, useState } from 'react'
import { useIsPrivileged } from '@/app/_components/workspace/workspace-permissions'
import { Muted } from '@/components/typography/text/muted'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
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
  useCrmSettings,
  useUpdateCrmSettings,
} from '@/src/hooks/use-crm-settings'
import {
  GOAL_ALERT_THRESHOLD_MAX,
  GOAL_ALERT_THRESHOLD_MIN,
  GOAL_ALERT_THRESHOLDS_MAX_COUNT,
  normalizeThresholds,
} from '@/src/schemas/crm-goal.schema'

/** Parses "50, 80 100" into whole percents; `null` when something is off. */
export function parseThresholds(text: string): number[] | null {
  const parts = text
    .split(/[\s,;]+/)
    .map((part) => part.trim())
    .filter(Boolean)
  if (parts.length === 0 || parts.length > GOAL_ALERT_THRESHOLDS_MAX_COUNT) {
    return null
  }
  const values = parts.map(Number)
  const valid = values.every(
    (value) =>
      Number.isInteger(value) &&
      value >= GOAL_ALERT_THRESHOLD_MIN &&
      value <= GOAL_ALERT_THRESHOLD_MAX,
  )
  return valid ? normalizeThresholds(values) : null
}

/**
 * Commercial goal alerts: on/off, the percentages that notify and whether
 * managers are copied. OWNER/ADMIN edit; everyone else only reads.
 */
export function CrmGoalsSettingsSection({
  workspaceId,
}: {
  workspaceId: string
}) {
  const isPrivileged = useIsPrivileged()
  const { data: settings, isLoading } = useCrmSettings(workspaceId)
  const update = useUpdateCrmSettings(workspaceId)

  const [enabled, setEnabled] = useState(true)
  const [thresholds, setThresholds] = useState('50, 80, 100')
  const [notifyManagers, setNotifyManagers] = useState(false)

  useEffect(() => {
    if (!settings) return
    setEnabled(settings.goalNotificationsEnabled)
    setThresholds(settings.goalAlertThresholds.join(', '))
    setNotifyManagers(settings.goalNotifyManagers)
  }, [settings])

  const parsed = parseThresholds(thresholds)
  const dirty =
    !!settings &&
    (enabled !== settings.goalNotificationsEnabled ||
      notifyManagers !== settings.goalNotifyManagers ||
      parsed?.join(',') !== settings.goalAlertThresholds.join(','))

  async function handleSave() {
    if (!parsed) {
      notify.error(
        `Use até ${GOAL_ALERT_THRESHOLDS_MAX_COUNT} percentuais inteiros entre ${GOAL_ALERT_THRESHOLD_MIN} e ${GOAL_ALERT_THRESHOLD_MAX}, separados por vírgula.`,
      )
      return
    }
    try {
      await update.mutateAsync({
        goalNotificationsEnabled: enabled,
        goalAlertThresholds: parsed,
        goalNotifyManagers: notifyManagers,
      })
      notify.success('Configurações salvas')
    } catch (error) {
      notify.error(error)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Avisos de metas</CardTitle>
      </CardHeader>
      <CardContent className='flex flex-col gap-4'>
        {isLoading || !settings ? (
          <Muted>Carregando...</Muted>
        ) : (
          <>
            <FieldGroup>
              <Field orientation='horizontal'>
                <Switch
                  id='goal-alerts-enabled'
                  checked={enabled}
                  onCheckedChange={(checked) => setEnabled(checked === true)}
                  disabled={!isPrivileged}
                />
                <FieldLabel htmlFor='goal-alerts-enabled'>
                  Avisar quando uma meta avançar, for concluída ou estiver em
                  risco
                </FieldLabel>
              </Field>

              <Field>
                <FieldLabel htmlFor='goal-alert-thresholds'>
                  Percentuais de aviso
                </FieldLabel>
                <Input
                  id='goal-alert-thresholds'
                  value={thresholds}
                  onChange={(event) => setThresholds(event.target.value)}
                  disabled={!isPrivileged || !enabled}
                  aria-invalid={!parsed}
                  className='max-w-60'
                />
                <FieldDescription>
                  Cada percentual avisa uma vez por meta e período. A meta
                  concluída (100%) sempre avisa.
                </FieldDescription>
              </Field>

              <Field orientation='horizontal'>
                <Switch
                  id='goal-alerts-managers'
                  checked={notifyManagers}
                  onCheckedChange={(checked) =>
                    setNotifyManagers(checked === true)
                  }
                  disabled={!isPrivileged || !enabled}
                />
                <FieldLabel htmlFor='goal-alerts-managers'>
                  Copiar proprietários e administradores nos avisos
                </FieldLabel>
              </Field>
            </FieldGroup>

            {isPrivileged ? (
              <div className='flex justify-end'>
                <Button
                  onClick={handleSave}
                  disabled={!dirty || update.isPending}
                >
                  {update.isPending ? 'Salvando...' : 'Salvar'}
                </Button>
              </div>
            ) : (
              <Muted>
                Somente proprietários e administradores podem alterar estas
                configurações. Você pode silenciar estes avisos em suas
                preferências de notificação.
              </Muted>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}
