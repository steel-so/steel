'use client'

import { MailSend01Icon } from '@hugeicons-pro/core-stroke-rounded'
import { useId, useState } from 'react'
import { useCanvasEditor } from '@/app/_components/canvas/editor-context'
import { SteelIcon } from '@/components/icon/icon'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { notify } from '@/lib/notify'
import { useSendCrmEmailTest } from '@/src/hooks/use-crm-email-builder'
import { useCrmResourceList } from '@/src/hooks/use-crm-resource-list'
import { SAMPLE_CONTACT } from '@/src/lib/crm-email-builder/variables'
import type { CrmLeadDTO } from '@/types/crm-lead'
import { ContactSelect } from './contact-select'
import { useEmailEditorData } from './editor-data'
import { ChecklistList, useEmailChecklist } from './email-checklist'
import {
  personIdOf,
  SAMPLE_KEY,
  usePreviewContacts,
} from './use-preview-contacts'

const SELF_KEY = 'self'
const LEAD_OPTION_LIMIT = 100

/** Test recipient: the typed address wins over the lead's, then your own. */
function recipientHint(toEmail: string, lead: CrmLeadDTO | undefined) {
  if (toEmail.trim()) return `O teste vai para ${toEmail.trim()}.`
  if (lead) {
    return lead.emails[0]
      ? `O teste vai para ${lead.emails[0]}, com os dados do lead.`
      : 'Este lead não tem e-mail: digite um endereço acima.'
  }
  return 'Sem endereço nem lead, o teste vai para o seu e-mail.'
}

/** Retries once when a save was already running (the shell queues it). */
async function saveNow(
  save: () => Promise<boolean>,
  isDirty: () => boolean,
): Promise<boolean> {
  if (await save()) return true
  if (!isDirty()) return true
  await new Promise((resolve) => setTimeout(resolve, 600))
  return (await save()) || !isDirty()
}

function SendTestBody({ onDone }: { onDone: () => void }) {
  const { workspaceId, templateId, flushMeta } = useEmailEditorData()
  const { save, store } = useCanvasEditor()
  const summary = useEmailChecklist({ withSize: true })
  const contacts = usePreviewContacts(workspaceId)
  const [contactKey, setContactKey] = useState(SAMPLE_KEY)
  const [toEmail, setToEmail] = useState('')
  const [leadKey, setLeadKey] = useState(SELF_KEY)
  const { items: leads } = useCrmResourceList<CrmLeadDTO>(workspaceId, 'leads')
  const leadOptions = leads.slice(0, LEAD_OPTION_LIMIT)
  const lead = leadOptions.find((item) => item.id === leadKey)
  const emailId = useId()
  const leadSelectId = useId()
  const typed = toEmail.trim()
  const invalidEmail = typed !== '' && !/^\S+@\S+\.\S+$/.test(typed)
  const leadWithoutEmail = Boolean(lead) && !lead?.emails[0] && typed === ''
  const sendTest = useSendCrmEmailTest(workspaceId, templateId)
  const selectId = useId()
  const blocked = summary.errors.length > 0 || invalidEmail || leadWithoutEmail

  async function handleSend() {
    const saved =
      (await flushMeta()) && (await saveNow(save, () => store.getState().dirty))
    if (!saved) {
      notify.error('Não foi possível salvar o template antes do teste')
      return
    }
    try {
      const personId = personIdOf(contactKey)
      const result = await sendTest.mutateAsync({
        ...(lead
          ? { leadId: lead.id }
          : personId
            ? { personId }
            : { sample: SAMPLE_CONTACT }),
        ...(typed ? { to: typed } : {}),
      })
      notify.success(`Teste enviado para ${result.to}`)
      onDone()
    } catch (error) {
      notify.error(error)
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Enviar teste</DialogTitle>
        <DialogDescription>
          Digite um e-mail ou escolha um lead para receber o teste. O template é
          salvo antes do envio.
        </DialogDescription>
      </DialogHeader>
      <div className='grid gap-4'>
        <div className='grid gap-1.5'>
          <Label htmlFor={emailId}>Enviar para o e-mail</Label>
          <Input
            id={emailId}
            type='email'
            value={toEmail}
            onChange={(event) => setToEmail(event.target.value)}
            placeholder='nome@empresa.com.br'
            aria-invalid={invalidEmail}
            data-testid='send-test-email'
          />
          {invalidEmail ? (
            <p className='text-destructive text-xs' role='alert'>
              Informe um e-mail válido.
            </p>
          ) : null}
        </div>
        <div className='grid gap-1.5'>
          <Label htmlFor={leadSelectId}>Ou escolha um lead</Label>
          <Select
            value={leadKey}
            onValueChange={(next) => next && setLeadKey(next)}
          >
            <SelectTrigger
              id={leadSelectId}
              size='sm'
              className='w-full'
              data-testid='send-test-lead'
            >
              <SelectValue>
                <span className='truncate'>
                  {lead
                    ? lead.emails[0]
                      ? `${lead.name} · ${lead.emails[0]}`
                      : lead.name
                    : 'Nenhum (usar os dados abaixo)'}
                </span>
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={SELF_KEY}>
                Nenhum (usar os dados abaixo)
              </SelectItem>
              {leadOptions.map((item) => (
                <SelectItem key={item.id} value={item.id}>
                  {item.emails[0]
                    ? `${item.name} · ${item.emails[0]}`
                    : item.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className='text-muted-foreground text-xs'>
            {recipientHint(toEmail, lead)}
          </p>
        </div>
        <div className='grid gap-1.5'>
          <Label htmlFor={selectId}>Usar os dados de</Label>
          <ContactSelect
            id={selectId}
            value={contactKey}
            onChange={setContactKey}
            options={contacts.options}
            className='w-full'
          />
          {lead ? (
            <p className='text-muted-foreground text-xs'>
              Com um lead escolhido, as variáveis vêm dele.
            </p>
          ) : null}
        </div>
        <div className='grid gap-1.5'>
          <p className='font-medium text-sm'>Checklist</p>
          <div className='max-h-64 overflow-y-auto rounded-lg border p-1'>
            <ChecklistList summary={summary} onPick={onDone} />
          </div>
          {blocked ? (
            <p className='text-destructive text-xs' role='alert'>
              Corrija os erros para enviar o teste.
            </p>
          ) : null}
        </div>
      </div>
      <DialogFooter>
        <Button variant='ghost' onClick={onDone}>
          Cancelar
        </Button>
        <Button
          onClick={handleSend}
          disabled={blocked || sendTest.isPending}
          data-testid='send-test-confirm'
        >
          <SteelIcon icon={MailSend01Icon} strokeWidth={2} />
          {sendTest.isPending
            ? 'Enviando…'
            : summary.warnings.length > 0
              ? 'Enviar mesmo assim'
              : 'Enviar teste'}
        </Button>
      </DialogFooter>
    </>
  )
}

/** Top-bar "Enviar teste": checklist first (errors block), then the send. */
export function SendTestButton() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button
        size='sm'
        onClick={() => setOpen(true)}
        data-testid='email-send-test-trigger'
        data-tour='email-editor-send-test'
      >
        <SteelIcon icon={MailSend01Icon} strokeWidth={2} />
        Enviar teste
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className='sm:max-w-md'>
          {open ? <SendTestBody onDone={() => setOpen(false)} /> : null}
        </DialogContent>
      </Dialog>
    </>
  )
}
