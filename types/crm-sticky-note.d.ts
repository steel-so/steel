import type { JSONContent } from '@tiptap/react'
import type { StickyColorDTO } from '@/types/sticky-note'

export interface CrmStickyNoteDTO {
  id: string
  content: JSONContent
  color: StickyColorDTO
  workspaceId: string
  createdById: string
  createdAt: string
  updatedAt: string
}
