import type { CrmStickyNote } from '@prisma/client'
import type { JSONContent } from '@tiptap/react'
import type { CrmStickyNoteDTO } from '@/types/crm-sticky-note'

export function toCrmStickyNoteDTO(note: CrmStickyNote): CrmStickyNoteDTO {
  return {
    id: note.id,
    content: (note.content as JSONContent) ?? { type: 'doc', content: [] },
    color: note.color,
    workspaceId: note.workspaceId,
    createdById: note.createdById,
    createdAt: note.createdAt.toISOString(),
    updatedAt: note.updatedAt.toISOString(),
  }
}
