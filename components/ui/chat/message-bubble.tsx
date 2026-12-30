'use client'

import {
  ArrowTurnBackwardIcon,
  ArrowUpRight01Icon,
  Contact01Icon,
  Delete02Icon,
  Download01Icon,
  Edit02Icon,
  Robot01Icon,
  SmileIcon,
  Tick01Icon,
  TouchInteraction01Icon,
  Tick02Icon,
  UserAdd01Icon,
} from '@hugeicons-pro/core-stroke-rounded'
import { useState } from 'react'
import { SteelIcon } from '@/components/icon/icon'
import { Button } from '@/components/ui/button'
import { LinkifiedText } from './linkified-text'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from '@/components/ui/context-menu'
import { MediaLightbox } from '@/components/ui/chat/media-lightbox'
import {
  quotedMessageLabel,
  QuotedMessageThumbnail,
} from '@/components/ui/chat/quoted-message-preview'
import { cn } from '@/lib/utils'
import { explainSendFailure } from '@/src/lib/whatsapp/failure-reason'
import { TRANSCRIPT_LABEL } from '@/src/lib/whatsapp/transcript'
import type { WhatsAppMessageDTO } from '@/types/whatsapp-message'

const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏']

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  })
}

function MessageStatusTicks({
  status,
}: {
  status: WhatsAppMessageDTO['status']
}) {
  if (status === 'FAILED') {
    return (
      <span className='text-[10px] text-destructive' title='A mensagem não foi entregue'>
        Falhou
      </span>
    )
  }
  if (status === 'READ') {
    return <SteelIcon icon={Tick02Icon} size={14} className='text-primary' />
  }
  if (status === 'DELIVERED') {
    return (
      <SteelIcon
        icon={Tick02Icon}
        size={14}
        className='text-muted-foreground'
      />
    )
  }
  return (
    <SteelIcon icon={Tick01Icon} size={14} className='text-muted-foreground' />
  )
}

function MessageBubbleMedia({
  message,
  onOpenLightbox,
}: {
  message: WhatsAppMessageDTO
  onOpenLightbox: (media: { url: string; type: 'IMAGE' | 'VIDEO' }) => void
}) {
  if (!message.mediaUrl) return null
  const mediaUrl = message.mediaUrl

  switch (message.type) {
    case 'IMAGE':
    case 'STICKER':
      return (
        <button
          type='button'
          className='mb-1 block cursor-zoom-in'
          onClick={() => onOpenLightbox({ url: mediaUrl, type: 'IMAGE' })}
        >
          {/* biome-ignore lint/performance/noImgElement: media served from workspace's own MinIO bucket, not a next/image remote pattern */}
          <img
            src={mediaUrl}
            alt={message.text ?? 'Imagem'}
            className='max-w-64 rounded-md'
          />
        </button>
      )
    case 'VIDEO':
      return (
        <button
          type='button'
          className='mb-1 block cursor-zoom-in'
          onClick={() => onOpenLightbox({ url: mediaUrl, type: 'VIDEO' })}
        >
          {/* biome-ignore lint/a11y/useMediaCaption: WhatsApp media has no caption tracks */}
          <video src={mediaUrl} className='max-w-64 rounded-md' />
        </button>
      )
    case 'AUDIO':
      return (
        // biome-ignore lint/a11y/useMediaCaption: WhatsApp media has no caption tracks
        <audio src={mediaUrl} controls className='mb-1 max-w-64' />
      )
    case 'DOCUMENT':
      return (
        <a
          href={mediaUrl}
          download={message.text ?? undefined}
          target='_blank'
          rel='noreferrer'
          className='mb-1 flex items-center gap-2 rounded-md border border-current/10 px-2.5 py-2 text-sm underline-offset-2 hover:underline'
        >
          <SteelIcon icon={Download01Icon} size={16} className='shrink-0' />
          <span className='truncate'>{message.text ?? 'Documento'}</span>
        </a>
      )
    default:
      return null
  }
}

/** Buttons sent with an OUT message, the way the contact got them: reply
 * buttons are inert here (the contact clicks on their phone), links open. */
function MessageButtons({ message }: { message: WhatsAppMessageDTO }) {
  if (!message.buttons?.length) return null
  return (
    <div
      aria-label='Botões enviados'
      className='mt-1 flex w-full min-w-48 max-w-xs flex-col gap-1'
    >
      {message.buttons.map((button) =>
        button.type === 'URL' ? (
          <a
            key={button.id}
            href={button.url}
            target='_blank'
            rel='noreferrer'
            className='flex items-center justify-center gap-1.5 rounded-xl border bg-background px-3 py-1.5 font-medium text-primary text-xs shadow-xs hover:bg-muted'
          >
            <SteelIcon icon={ArrowUpRight01Icon} size={14} />
            <span className='truncate'>{button.label}</span>
          </a>
        ) : (
          <span
            key={button.id}
            aria-disabled='true'
            title='O contato responde tocando no botão'
            className='flex cursor-default items-center justify-center gap-1.5 rounded-xl border bg-background px-3 py-1.5 font-medium text-muted-foreground text-xs'
          >
            <SteelIcon icon={ArrowTurnBackwardIcon} size={14} />
            <span className='truncate'>{button.label}</span>
          </span>
        ),
      )}
    </div>
  )
}

const FOLDED_TRANSCRIPT_CHARS = 320

function TranscriptAction({
  children,
  ...props
}: React.ComponentProps<'button'>) {
  return (
    <button
      type='button'
      className='w-fit cursor-pointer rounded-sm font-medium text-xs underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-current'
      {...props}
    >
      {children}
    </button>
  )
}

/** Under the player of an audio message: what is said in it. */
function MessageTranscript({
  message,
  onTranscribe,
}: {
  message: WhatsAppMessageDTO
  onTranscribe?: (messageId: string) => void
}) {
  const [expanded, setExpanded] = useState(false)
  if (message.type !== 'AUDIO') return null
  const { transcript, transcriptStatus } = message

  if (transcript) {
    const isLong = transcript.length > FOLDED_TRANSCRIPT_CHARS
    return (
      <div className='mb-1 flex max-w-64 flex-col gap-0.5'>
        <p className='text-[10px] opacity-80'>{TRANSCRIPT_LABEL}</p>
        <p
          className={cn(
            'whitespace-pre-wrap break-words',
            isLong && !expanded && 'line-clamp-6',
          )}
        >
          {transcript}
        </p>
        {isLong && (
          <TranscriptAction
            aria-expanded={expanded}
            onClick={() => setExpanded((open) => !open)}
          >
            {expanded ? 'Ver menos' : 'Ver mais'}
          </TranscriptAction>
        )}
      </div>
    )
  }

  if (transcriptStatus === 'PENDING') {
    return (
      <p role='status' className='mb-1 text-xs opacity-80'>
        Transcrevendo…
      </p>
    )
  }
  if (transcriptStatus === 'EMPTY') {
    return <p className='mb-1 text-xs opacity-80'>Sem fala no áudio</p>
  }
  if (!message.mediaUrl || !onTranscribe) return null
  const failed = transcriptStatus === 'FAILED'
  return (
    <div className='mb-1 flex max-w-64 flex-wrap items-center gap-x-2 text-xs'>
      {failed && (
        <span className='opacity-80'>Não foi possível transcrever</span>
      )}
      <TranscriptAction onClick={() => onTranscribe(message.id)}>
        {failed ? 'Tentar de novo' : 'Transcrever'}
      </TranscriptAction>
    </div>
  )
}

/** Under a failed OUT message: what happened, what to do, and the way out. */
function MessageFailure({
  message,
  onResend,
  onUseTemplate,
}: {
  message: WhatsAppMessageDTO
  onResend?: (message: WhatsAppMessageDTO) => void
  onUseTemplate?: () => void
}) {
  const explanation = explainSendFailure(message.failureReason)
  const canResend =
    onResend && message.type === 'TEXT' && Boolean(message.text?.trim())
  return (
    <div
      role='alert'
      className='mt-1 flex max-w-xs flex-col items-end gap-1 text-right text-xs'
    >
      <p className='text-destructive'>{explanation.title}</p>
      <p className='text-muted-foreground'>{explanation.action}</p>
      <div className='flex flex-wrap justify-end gap-1.5'>
        {explanation.needsTemplate && onUseTemplate ? (
          <Button type='button' size='xs' onClick={onUseTemplate}>
            Usar modelo
          </Button>
        ) : null}
        {canResend && !explanation.needsTemplate ? (
          <Button
            type='button'
            size='xs'
            variant='outline'
            onClick={() => onResend(message)}
          >
            Reenviar
          </Button>
        ) : null}
      </div>
    </div>
  )
}

export function MessageBubble({
  message,
  replyToMessage,
  onReply,
  onReact,
  onEdit,
  onDelete,
  onResend,
  onUseTemplate,
  onTranscribe,
  onStartConversationWithContact,
}: {
  message: WhatsAppMessageDTO
  replyToMessage?: WhatsAppMessageDTO
  onReply?: (message: WhatsAppMessageDTO) => void
  onReact?: (messageId: string, emoji: string) => void
  /** Set only while the message can still be edited. */
  onEdit?: (message: WhatsAppMessageDTO) => void
  /** Asks to remove the message (the caller confirms). */
  onDelete?: (messageId: string) => void
  /** Failed text message: send the same text again. */
  onResend?: (message: WhatsAppMessageDTO) => void
  /** Failed by the 24h window: open the template picker. */
  onUseTemplate?: () => void
  /** Audio with no transcript yet: ask for one. */
  onTranscribe?: (messageId: string) => void
  onStartConversationWithContact?: (contact: {
    name: string
    waId: string
  }) => void
}) {
  const [lightboxMedia, setLightboxMedia] = useState<{
    url: string
    type: 'IMAGE' | 'VIDEO'
  } | null>(null)
  const isOutbound = message.direction === 'OUT'
  const isButtonClick = !isOutbound && message.type === 'BUTTON'
  const showTextBelowMedia =
    message.text && message.type !== 'DOCUMENT' && !isButtonClick

  return (
    <div
      className={cn('flex w-full', isOutbound ? 'justify-end' : 'justify-start')}
    >
      <ContextMenu>
        <ContextMenuTrigger>
          <div className={cn('flex flex-col', isOutbound ? 'items-end' : 'items-start')}>
            <div
              className={cn(
                'max-w-fit rounded-2xl px-3 py-2 text-sm',
                isOutbound
                  ? 'rounded-br-sm bg-primary text-primary-foreground'
                  : 'rounded-bl-sm bg-muted text-foreground',
              )}
            >
              {message.sentByAi && (
                <div className='mb-1 flex items-center gap-1 text-[10px] opacity-70'>
                  <SteelIcon icon={Robot01Icon} size={12} />
                  <span>IA</span>
                </div>
              )}
              {replyToMessage && (
                <div className='mb-1.5 flex items-center gap-2 rounded-md border-current/20 border-l-2 bg-current/5 px-2 py-1 text-xs opacity-80'>
                  <QuotedMessageThumbnail message={replyToMessage} />
                  <p className='truncate'>{quotedMessageLabel(replyToMessage)}</p>
                </div>
              )}
              {message.type === 'CONTACT' && message.contactPayload && (
                <div className='mb-1 flex min-w-48 flex-col gap-2 rounded-md border border-current/10 px-2.5 py-2'>
                  <div className='flex items-center gap-2'>
                    <SteelIcon icon={Contact01Icon} size={20} />
                    <div className='min-w-0'>
                      <p className='truncate font-medium text-sm'>
                        {message.contactPayload.name}
                      </p>
                      <p className='truncate text-xs opacity-70'>
                        {message.contactPayload.waId}
                      </p>
                    </div>
                  </div>
                  {!isOutbound && onStartConversationWithContact && (
                    <Button
                      type='button'
                      size='xs'
                      variant='secondary'
                      onClick={() =>
                        message.contactPayload &&
                        onStartConversationWithContact(message.contactPayload)
                      }
                    >
                      <SteelIcon icon={UserAdd01Icon} size={14} />
                      Iniciar conversa
                    </Button>
                  )}
                </div>
              )}
              <MessageBubbleMedia
                message={message}
                onOpenLightbox={setLightboxMedia}
              />
              <MessageTranscript
                message={message}
                onTranscribe={onTranscribe}
              />
              {isButtonClick && (
                <p className='flex items-center gap-1.5'>
                  <SteelIcon
                    icon={TouchInteraction01Icon}
                    size={14}
                    className='shrink-0 opacity-70'
                  />
                  <span className='opacity-70'>Clicou em:</span>
                  <span className='font-medium'>{message.text ?? 'botão'}</span>
                </p>
              )}
              {showTextBelowMedia && (
                <p className='whitespace-pre-wrap break-words'>
                  <LinkifiedText text={message.text ?? ''} />
                </p>
              )}
              <div
                className={cn(
                  'mt-1 flex items-center gap-1 text-[10px]',
                  isOutbound ? 'justify-end opacity-80' : 'opacity-60',
                )}
              >
                {message.editedAt && <span>Editada</span>}
                <span>{formatTime(message.createdAt)}</span>
                {isOutbound && <MessageStatusTicks status={message.status} />}
              </div>
            </div>
            {isOutbound && message.status === 'FAILED' && (
              <MessageFailure
                message={message}
                onResend={onResend}
                onUseTemplate={onUseTemplate}
              />
            )}
            {isOutbound && <MessageButtons message={message} />}
            {message.reactionEmoji && (
              <span className='-mt-1.5 rounded-full border bg-background px-1.5 py-0.5 text-xs shadow-sm'>
                {message.reactionEmoji}
              </span>
            )}
          </div>
        </ContextMenuTrigger>
        {(onReply || onReact || onEdit || onDelete) && (
          <ContextMenuContent>
            {onReply && (
              <ContextMenuItem onClick={() => onReply(message)}>
                Responder
              </ContextMenuItem>
            )}
            {onEdit && (
              <ContextMenuItem onClick={() => onEdit(message)}>
                <SteelIcon icon={Edit02Icon} size={16} />
                Editar mensagem
              </ContextMenuItem>
            )}
            {onDelete && (
              <ContextMenuItem
                variant='destructive'
                onClick={() => onDelete(message.id)}
              >
                <SteelIcon icon={Delete02Icon} size={16} />
                Apagar mensagem
              </ContextMenuItem>
            )}
            {onReact && (
              <ContextMenuSub>
                <ContextMenuSubTrigger>
                  <SteelIcon icon={SmileIcon} size={16} />
                  Reagir
                </ContextMenuSubTrigger>
                <ContextMenuSubContent>
                  {QUICK_REACTIONS.map((emoji) => (
                    <ContextMenuItem
                      key={emoji}
                      onClick={() => onReact(message.id, emoji)}
                    >
                      {emoji}
                    </ContextMenuItem>
                  ))}
                  {message.reactionEmoji && (
                    <>
                      <ContextMenuSeparator />
                      <ContextMenuItem onClick={() => onReact(message.id, '')}>
                        Remover reação
                      </ContextMenuItem>
                    </>
                  )}
                </ContextMenuSubContent>
              </ContextMenuSub>
            )}
          </ContextMenuContent>
        )}
      </ContextMenu>
      <MediaLightbox
        media={lightboxMedia}
        onOpenChange={() => setLightboxMedia(null)}
      />
    </div>
  )
}
