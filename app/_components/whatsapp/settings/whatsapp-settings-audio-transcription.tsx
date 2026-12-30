'use client'

import { useIsPrivileged } from '@/app/_components/workspace/workspace-permissions'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { notify } from '@/lib/notify'
import {
  useUpdateWhatsAppSettings,
  useWhatsAppSettings,
} from '@/src/hooks/use-whatsapp-settings'

/** Automatic transcription of audio messages (ADR 0106), OWNER/ADMIN only. */
export function WhatsappSettingsAudioTranscription({
  workspaceId,
}: {
  workspaceId: string
}) {
  const isAdmin = useIsPrivileged()
  const settings = useWhatsAppSettings(workspaceId, isAdmin)
  const update = useUpdateWhatsAppSettings(workspaceId)

  if (!isAdmin || !settings.data) return null

  return (
    <section className='space-y-3 rounded-lg border p-4'>
      <h3 className='font-medium text-sm'>Transcrição de áudios</h3>
      <div className='flex items-start justify-between gap-3'>
        <div>
          <Label htmlFor='audioTranscriptionEnabled'>
            Transcrever os áudios da conversa
          </Label>
          <p className='text-muted-foreground text-xs'>
            Cada áudio enviado ou recebido ganha o texto do que foi dito, que
            aparece na conversa e no arquivo baixado. O áudio é enviado à OpenAI
            e usa a cota mensal de IA do workspace. Com a opção desligada, ainda
            dá para transcrever um áudio de cada vez pela conversa.
          </p>
        </div>
        <Switch
          id='audioTranscriptionEnabled'
          checked={settings.data.audioTranscriptionEnabled}
          disabled={update.isPending}
          onCheckedChange={(checked) =>
            update.mutate(
              { audioTranscriptionEnabled: checked },
              {
                onSuccess: () => notify.success('Configuração salva'),
                onError: (error) =>
                  notify.error(error, 'Não foi possível salvar'),
              },
            )
          }
        />
      </div>
    </section>
  )
}
