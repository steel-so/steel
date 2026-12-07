import type { z } from 'zod'
import {
  CreateStickyNoteSchema,
  UpdateStickyNoteSchema,
} from '@/src/schemas/sticky-note.schema'

/** Same payload as the personal sticky: a TipTap document and a colour. */
export const CreateCrmStickyNoteSchema = CreateStickyNoteSchema
export const UpdateCrmStickyNoteSchema = UpdateStickyNoteSchema

export type CreateCrmStickyNoteDTO = z.infer<typeof CreateCrmStickyNoteSchema>
export type UpdateCrmStickyNoteDTO = z.infer<typeof UpdateCrmStickyNoteSchema>
