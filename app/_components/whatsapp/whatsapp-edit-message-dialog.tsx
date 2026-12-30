'use client'

import { type FormEvent, useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { WHATSAPP_TEXT_MAX } from '@/src/schemas/whatsapp-message.schema'
import type { WhatsAppMessageDTO } from '@/types/whatsapp-message'

/** Mount it with `key={message.id}`: the draft starts from the sent text. */
export function WhatsappEditMessageDialog({
  message,
  onClose,
  onConfirm,
  isPending,
}: {
  message: WhatsAppMessageDTO
  onClose: () => void
  onConfirm: (text: string) => void
  isPending: boolean
}) {
  const [text, setText] = useState(message.text ?? '')
  const unchanged = text.trim() === (message.text ?? '').trim()
  const blocked = isPending || unchanged || !text.trim()

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!blocked) onConfirm(text)
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogContent className='max-w-md'>
        <DialogHeader>
          <DialogTitle>Editar mensagem</DialogTitle>
          <DialogDescription>
            O texto muda também no WhatsApp do contato, que vê a mensagem como
            editada.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className='space-y-3'>
          <div className='space-y-1.5'>
            <Label htmlFor='editMessageText'>Mensagem</Label>
            <Textarea
              id='editMessageText'
              className='max-h-72'
              maxLength={WHATSAPP_TEXT_MAX}
              value={text}
              onChange={(event) => setText(event.target.value)}
            />
          </div>
          <DialogFooter>
            <Button type='button' variant='outline' onClick={onClose}>
              Cancelar
            </Button>
            <Button type='submit' disabled={blocked}>
              {isPending ? 'Salvando...' : 'Salvar'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
