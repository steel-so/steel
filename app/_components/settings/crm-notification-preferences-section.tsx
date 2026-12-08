'use client'

import { Muted } from '@/components/typography/text/muted'
import { Badge } from '@/components/ui/badge'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Switch } from '@/components/ui/switch'
import { notify } from '@/lib/notify'
import {
  useCrmNotificationPreferences,
  useUpdateCrmNotificationPreferences,
} from '@/src/hooks/use-crm-notifications'
import type { UpdateCrmNotificationPreferencesDTO } from '@/src/schemas/crm-notification.schema'

type PreferenceInput =
  UpdateCrmNotificationPreferencesDTO['preferences'][number]

/**
 * Configurações › Notificações: the CRM notification kinds, each with an
 * in-app and an e-mail switch. A kind the manager made mandatory cannot be
 * muted in-app, and one the manager turned off is shown as such.
 */
export function CrmNotificationPreferencesSection({
  workspaceId,
}: {
  workspaceId: string
}) {
  const { data, isLoading, isError } =
    useCrmNotificationPreferences(workspaceId)
  const update = useUpdateCrmNotificationPreferences(workspaceId)

  function save(preferences: PreferenceInput[]) {
    update.mutate(
      { preferences },
      {
        onSuccess: () => notify.success('Preferências do CRM salvas'),
        onError: (error) => notify.error(error),
      },
    )
  }

  if (isLoading) return <Muted>Carregando avisos do CRM…</Muted>
  // The CRM module can be off for the workspace: then there is nothing to show.
  if (isError || !data) return null

  return (
    <Card data-testid='crm-notification-preferences'>
      <CardHeader>
        <CardTitle>Avisos do CRM</CardTitle>
        <CardDescription>
          Escolha, para cada evento do CRM, se o aviso chega na caixa de entrada
          e por e-mail. A escolha é só sua.
        </CardDescription>
      </CardHeader>
      <CardContent className='divide-y'>
        {data.map((item) => {
          const inAppId = `crm-notification-${item.kind}-in-app`
          const emailId = `crm-notification-${item.kind}-email`
          return (
            <div
              key={item.kind}
              data-testid={`crm-notification-row-${item.kind}`}
              className='flex flex-col gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between'
            >
              <div className='min-w-0'>
                <div className='flex flex-wrap items-center gap-2 text-sm'>
                  <span className='font-medium'>{item.label}</span>
                  {item.mandatory ? (
                    <Badge variant='secondary'>Obrigatório</Badge>
                  ) : null}
                  {item.disabledByManager ? (
                    <Badge variant='outline'>Desativado pelo gestor</Badge>
                  ) : null}
                </div>
                <Muted className='text-xs'>{item.description}</Muted>
              </div>
              <div className='flex shrink-0 items-center gap-4'>
                <label
                  htmlFor={emailId}
                  className='flex items-center gap-2 text-muted-foreground text-xs'
                >
                  E-mail
                  <Switch
                    id={emailId}
                    checked={item.email}
                    disabled={update.isPending || item.disabledByManager}
                    aria-label={`${item.email ? 'Parar de enviar' : 'Enviar'} ${item.label} por e-mail`}
                    onCheckedChange={(checked) =>
                      save([{ kind: item.kind, email: checked }])
                    }
                  />
                </label>
                <label
                  htmlFor={inAppId}
                  className='flex items-center gap-2 text-muted-foreground text-xs'
                >
                  No app
                  <Switch
                    id={inAppId}
                    checked={item.inApp}
                    disabled={
                      update.isPending ||
                      item.mandatory ||
                      item.disabledByManager
                    }
                    aria-label={`${item.inApp ? 'Silenciar' : 'Ativar'} ${item.label} no app`}
                    onCheckedChange={(checked) =>
                      save([{ kind: item.kind, inApp: checked }])
                    }
                  />
                </label>
              </div>
            </div>
          )
        })}
      </CardContent>
    </Card>
  )
}
