import { z } from 'zod'
import { dto } from '../../common'

/** DTOs das notas adesivas do CRM (`types/crm-sticky-note.d.ts`). */

export const CrmStickyNoteDTO = dto(
  'CrmStickyNote',
  z.object({
    id: z.string(),
    content: z.record(z.string(), z.unknown()).meta({
      description: 'Documento TipTap/ProseMirror serializado.',
      example: { type: 'doc', content: [] },
    }),
    color: z.enum(['RED', 'YELLOW', 'BLUE', 'GREEN', 'PURPLE', 'ZINC']),
    workspaceId: z.string(),
    createdById: z.string(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  }),
)
