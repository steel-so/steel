'use client'

import {
  CheckListIcon,
  Delete02Icon,
  PaintBoardIcon,
  TextBoldIcon,
  TextItalicIcon,
} from '@hugeicons-pro/core-stroke-rounded'
import TaskItem from '@tiptap/extension-task-item'
import TaskList from '@tiptap/extension-task-list'
import { EditorContent, type JSONContent, useEditor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import {
  type ComponentProps,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react'
import { ColorSwatchPicker } from '@/app/_components/ui/color-swatch-picker'
import { SteelIcon } from '@/components/icon/icon'
import { Button } from '@/components/ui/button'
import { notify } from '@/lib/notify'
import { cn } from '@/lib/utils'
import {
  useDeleteStickyNote,
  useUpdateStickyNote,
} from '@/src/hooks/use-sticky-note'
import type { StickyColorDTO, StickyNoteDTO } from '@/types/sticky-note'

// One class per theme, the same idiom the badges use. The palette was written
// against the dark theme only — every colour was the 950 shade — so in the
// light theme a note was a near-black block with dark text on it, unreadable,
// and the picker offered six squares of almost the same black. The note's text
// has no colour of its own: it inherits the app foreground, which flips with
// the theme, so a light shade below it in the light theme reads correctly.
//
// 100 for the five hues, 200 for zinc: zinc has no hue to set it apart from
// the page, and the app background is now near-white, so at 100 the neutral
// note would disappear into it.
const STICKY_COLORS: Array<{ value: StickyColorDTO; bg: string }> = [
  { value: 'RED', bg: 'bg-red-100 dark:bg-red-950' },
  { value: 'YELLOW', bg: 'bg-yellow-100 dark:bg-yellow-950' },
  { value: 'BLUE', bg: 'bg-blue-100 dark:bg-blue-950' },
  { value: 'GREEN', bg: 'bg-green-100 dark:bg-green-950' },
  { value: 'PURPLE', bg: 'bg-purple-100 dark:bg-purple-950' },
  { value: 'ZINC', bg: 'bg-zinc-200 dark:bg-zinc-950' },
]

const SAVE_DEBOUNCE_MS = 800

function colorToBg(color: StickyColorDTO): string {
  return (
    STICKY_COLORS.find((c) => c.value === color)?.bg ??
    'bg-zinc-200 dark:bg-zinc-950'
  )
}

export type StickyChange = { content?: JSONContent; color?: StickyColorDTO }

interface StickyCardProps {
  sticky: { content: JSONContent; color: StickyColorDTO }
  onSave: (change: StickyChange) => void
  onDelete?: () => void
  /** Small line under the note, e.g. who wrote it. */
  caption?: ReactNode
}

interface UserStickyProps {
  sticky: StickyNoteDTO
}

export function UserStick({ sticky }: UserStickyProps) {
  const update = useUpdateStickyNote(sticky.id)
  const remove = useDeleteStickyNote()

  return (
    <StickyCard
      sticky={sticky}
      onSave={(change) => update.mutate(change, { onError: notify.error })}
      onDelete={() => remove.mutate(sticky.id, { onError: notify.error })}
    />
  )
}

/** The note itself (editor, colour, formatting); storage is up to the caller. */
export function StickyCard({
  sticky,
  onSave,
  onDelete,
  caption,
}: StickyCardProps) {
  const [color, setColor] = useState<StickyColorDTO>(sticky.color)

  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pendingContentRef = useRef<JSONContent | null>(null)

  const flushContent = () => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current)
      timeoutRef.current = null
    }
    if (pendingContentRef.current) {
      const content = pendingContentRef.current
      pendingContentRef.current = null
      onSave({ content })
    }
  }

  const scheduleContentSave = (content: JSONContent) => {
    pendingContentRef.current = content
    if (timeoutRef.current) clearTimeout(timeoutRef.current)
    timeoutRef.current = setTimeout(flushContent, SAVE_DEBOUNCE_MS)
  }

  useEffect(() => {
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current)
    }
  }, [])

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [StarterKit, TaskList, TaskItem.configure({ nested: false })],
    content: sticky.content,
    editorProps: {
      attributes: {
        class:
          'w-full min-h-[256px] max-h-[588px] overflow-y-scroll focus:outline-none',
      },
    },
    onUpdate: ({ editor, transaction }) => {
      if (!transaction.docChanged) return
      scheduleContentSave(editor.getJSON())
    },
    onBlur: () => {
      flushContent()
    },
  })

  const handleColorChange = (next: StickyColorDTO) => {
    setColor(next)
    onSave({ color: next })
  }

  return (
    <div
      className={cn(
        'flex w-full flex-col rounded-sm p-4 group/sticky sm:w-67.5',
        colorToBg(color),
      )}
    >
      <EditorContent editor={editor} />
      <div className='w-full flex items-center justify-between'>
        <div className='flex items-center gap-2'>
          <StickPickerColor
            currentColor={color}
            onColorChange={handleColorChange}
          />
          <StickTextPropsButton
            aria-label='Negrito'
            onClick={() => editor?.chain().focus().toggleBold().run()}
          >
            <SteelIcon icon={TextBoldIcon} strokeWidth={2} />
          </StickTextPropsButton>
          <StickTextPropsButton
            aria-label='Itálico'
            onClick={() => editor?.chain().focus().toggleItalic().run()}
          >
            <SteelIcon icon={TextItalicIcon} strokeWidth={2} />
          </StickTextPropsButton>
          <StickTextPropsButton
            aria-label='Lista de tarefas'
            onClick={() => editor?.chain().focus().toggleTaskList().run()}
          >
            <SteelIcon icon={CheckListIcon} strokeWidth={2} />
          </StickTextPropsButton>
        </div>
        {onDelete ? (
          <StickTextPropsButton aria-label='Excluir nota' onClick={onDelete}>
            <SteelIcon icon={Delete02Icon} strokeWidth={2} />
          </StickTextPropsButton>
        ) : null}
      </div>
      {caption ? (
        <p className='mt-2 truncate text-muted-foreground text-xs'>{caption}</p>
      ) : null}
    </div>
  )
}

interface StickTextPropsButtonProps extends ComponentProps<typeof Button> {
  children: ReactNode
}

function StickTextPropsButton({
  children,
  ...props
}: StickTextPropsButtonProps) {
  return (
    <Button
      {...props}
      variant='ghost'
      size='icon-sm'
      className='hover:bg-transparent!'
    >
      {children}
    </Button>
  )
}

function StickPickerColor({
  currentColor,
  onColorChange,
}: {
  currentColor: StickyColorDTO
  onColorChange: (color: StickyColorDTO) => void
}) {
  return (
    <ColorSwatchPicker
      colors={STICKY_COLORS}
      value={currentColor}
      onChange={onColorChange}
      shape='square'
      trigger={
        <StickTextPropsButton aria-label='Cor da nota'>
          <SteelIcon icon={PaintBoardIcon} strokeWidth={2} />
        </StickTextPropsButton>
      }
    />
  )
}
