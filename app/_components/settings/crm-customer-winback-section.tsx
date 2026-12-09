'use client'

import { useEffect, useState } from 'react'
import { useIsPrivileged } from '@/app/_components/workspace/workspace-permissions'
import { Muted } from '@/components/typography/text/muted'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { notify } from '@/lib/notify'
import { useCrmCampaignOptions } from '@/src/hooks/use-crm-campaigns'
import {
  useCrmSettings,
  useUpdateCrmSettings,
} from '@/src/hooks/use-crm-settings'

const NONE = '__none__'

/**
 * Recuperação automática: quando um cliente vira inativo (à mão ou pela rotina
 * diária), entra na campanha de relacionamento escolhida aqui — uma vez por
 * cliente e campanha. Desligada por padrão; só OWNER/ADMIN alteram.
 */
export function CrmCustomerWinbackSection({
  workspaceId,
}: {
  workspaceId: string
}) {
  const isPrivileged = useIsPrivileged()
  const { data: settings, isLoading } = useCrmSettings(workspaceId)
  const options = useCrmCampaignOptions(workspaceId)
  const update = useUpdateCrmSettings(workspaceId)
  const [enabled, setEnabled] = useState(false)
  const [campaignId, setCampaignId] = useState<string | null>(null)

  useEffect(() => {
    if (!settings) return
    setEnabled(settings.customerWinbackEnabled)
    setCampaignId(settings.customerWinbackCampaignId)
  }, [settings])

  const campaigns = options.data?.relationshipCampaigns ?? []
  const dirty =
    !!settings &&
    (enabled !== settings.customerWinbackEnabled ||
      campaignId !== settings.customerWinbackCampaignId)
  const missingCampaign = enabled && !campaignId

  async function handleSave() {
    if (missingCampaign) {
      notify.error('Escolha a campanha de recuperação.')
      return
    }
    try {
      await update.mutateAsync({
        customerWinbackEnabled: enabled,
        customerWinbackCampaignId: campaignId,
      })
      notify.success('Configurações salvas')
    } catch (err) {
      notify.error(err)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Recuperação de clientes</CardTitle>
      </CardHeader>
      <CardContent className='flex flex-col gap-4'>
        {isLoading || !settings ? (
          <Muted>Carregando...</Muted>
        ) : (
          <>
            <Field orientation='horizontal'>
              <Switch
                id='crm-customer-winback-enabled'
                checked={enabled}
                onCheckedChange={(checked) => setEnabled(checked === true)}
                disabled={!isPrivileged}
              />
              <FieldLabel htmlFor='crm-customer-winback-enabled'>
                Inscrever na campanha de recuperação quem ficar inativo
              </FieldLabel>
            </Field>

            <Field>
              <FieldLabel htmlFor='crm-customer-winback-campaign'>
                Campanha de recuperação
              </FieldLabel>
              <Select
                items={[
                  { value: NONE, label: 'Nenhuma' },
                  ...campaigns.map((campaign) => ({
                    value: campaign.id,
                    label: campaign.name,
                  })),
                ]}
                value={campaignId ?? NONE}
                onValueChange={(value) =>
                  setCampaignId(value === NONE ? null : (value as string))
                }
                disabled={!isPrivileged}
              >
                <SelectTrigger
                  id='crm-customer-winback-campaign'
                  className='w-full'
                >
                  <SelectValue placeholder='Nenhuma' />
                </SelectTrigger>
                <SelectContent alignItemWithTrigger={false}>
                  <SelectGroup>
                    <SelectItem value={NONE}>Nenhuma</SelectItem>
                    {campaigns.map((campaign) => (
                      <SelectItem key={campaign.id} value={campaign.id}>
                        {campaign.name}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
              <FieldDescription>
                Só campanhas de relacionamento. Crie uma pronta em Campanhas ›
                Campanhas para clientes. Ela recebe os inativos depois de
                lançada (enviando, agendada, pausada ou concluída); em rascunho,
                ninguém entra. Quem pediu descadastro nunca recebe.
              </FieldDescription>
            </Field>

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
                configurações.
              </Muted>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}
