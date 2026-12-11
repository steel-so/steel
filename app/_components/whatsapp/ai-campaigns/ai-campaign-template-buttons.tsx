'use client'

import { useEffect, useState } from 'react'
import { useCan } from '@/app/_components/workspace/workspace-permissions'
import { Button } from '@/components/ui/button'
import { notify } from '@/lib/notify'
import { useUpdateWhatsAppTemplateButtons } from '@/src/hooks/use-whatsapp-templates'
import {
  normalizeButtons,
  validateButtons,
} from '@/src/lib/whatsapp/button-editor'
import type { WhatsAppButtonDTO } from '@/types/whatsapp-button'
import type { WhatsAppTemplateDTO } from '@/types/whatsapp-template'
import { WhatsappButtonsEditor } from '../buttons/whatsapp-buttons-editor'

/** Seção "Botões" do passo Mensagem: as ações de clique dos botões do
 * template escolhido, editáveis ali mesmo. As ações pertencem ao TEMPLATE
 * (mesma rota da tela de Templates), então valem para todas as campanhas que
 * o usam. Textos e links dos botões vêm aprovados pela Meta e ficam fixos. */
export function AiCampaignTemplateButtons({
  workspaceId,
  template,
  locked,
  onDirtyChange,
}: {
  workspaceId: string
  template: WhatsAppTemplateDTO
  /** Campanha rodando: mostra, mas não edita. */
  locked: boolean
  onDirtyChange: (dirty: boolean) => void
}) {
  const canManage = useCan('message-templates', 'CREATE')
  const [buttons, setButtons] = useState<WhatsAppButtonDTO[]>(template.buttons)
  const updateButtons = useUpdateWhatsAppTemplateButtons(workspaceId)
  const hasReply = template.buttons.some((button) => button.type === 'REPLY')
  const readOnly = locked || !canManage
  const dirty = JSON.stringify(buttons) !== JSON.stringify(template.buttons)

  useEffect(() => {
    onDirtyChange(dirty)
  }, [dirty, onDirtyChange])
  // Leaving (template switched or step closed) clears the flag.
  useEffect(() => () => onDirtyChange(false), [onDirtyChange])

  if (template.buttons.length === 0) return null

  function handleSave() {
    const problem = validateButtons(buttons)
    if (problem) {
      notify.error(problem)
      return
    }
    updateButtons.mutate(
      { templateId: template.id, buttons: normalizeButtons(buttons) },
      {
        onSuccess: () => notify.success('Botões salvos'),
        onError: (error) =>
          notify.error(error, 'Não foi possível salvar os botões'),
      },
    )
  }

  return (
    <section className='space-y-2' aria-label='Botões do template'>
      <fieldset disabled={readOnly} className='min-w-0 space-y-2'>
        <WhatsappButtonsEditor
          workspaceId={workspaceId}
          value={buttons}
          onChange={setButtons}
          lockStructure
          connectionId={template.connectionId}
          excludeTemplateId={template.id}
        />
      </fieldset>
      <p className='text-muted-foreground text-xs'>
        Estas ações valem para o template e para todas as campanhas que o usam.
      </p>
      {readOnly ? (
        <p className='text-muted-foreground text-xs'>
          {locked
            ? 'Pause a campanha para editar os botões.'
            : 'Você não tem permissão para editar os botões do template.'}
        </p>
      ) : (
        <div className='flex justify-end'>
          <Button
            type='button'
            variant='outline'
            disabled={!hasReply || !dirty || updateButtons.isPending}
            onClick={handleSave}
          >
            {updateButtons.isPending ? 'Salvando...' : 'Salvar botões'}
          </Button>
        </div>
      )}
    </section>
  )
}
