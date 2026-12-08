import { z } from 'zod'
import {
  TIMELINE_CATEGORIES,
  TIMELINE_ENTITY_TYPES,
  TIMELINE_ORIGINS,
} from '@/src/lib/crm-timeline/types'
import { dto } from '../../common'

/** DTOs do histórico do registro (`src/lib/crm-timeline/timeline.ts`). */

const origin = () => z.enum(TIMELINE_ORIGINS)

export const CrmTimelineEntryDTO = dto(
  'CrmTimelineEntry',
  z.object({
    id: z
      .string()
      .meta({ description: 'Estável e único: `<origem>:<linha>`.' }),
    category: z.enum(TIMELINE_CATEGORIES),
    action: z.string().meta({
      description:
        'Chave da ação (`field.updated`, `list.added`, `email.opened`).',
    }),
    summary: z.string().meta({ description: 'Frase pronta, em pt-BR.' }),
    occurredAt: z.iso.datetime(),
    actor: z.object({
      id: z.string().nullable(),
      label: z.string(),
      origin: origin(),
    }),
    origin: origin(),
    channel: z.string().meta({
      description: 'Onde aconteceu, legível (`Formulário`, `API`, `WhatsApp`).',
    }),
    source: z.string().nullable(),
    before: z.unknown().nullable(),
    after: z.unknown().nullable(),
    diff: z
      .array(
        z.object({ label: z.string(), before: z.string(), after: z.string() }),
      )
      .meta({ description: 'Antes e depois campo a campo, legível.' }),
    snippet: z.string().nullable(),
    link: z
      .object({
        type: z.enum([
          ...TIMELINE_ENTITY_TYPES,
          'CAMPAIGN',
          'FORM',
          'NEWSLETTER',
          'LIST',
          'CONVERSATION',
          'DOCUMENT',
        ]),
        id: z.string(),
        label: z.string().optional(),
      })
      .nullable(),
  }),
)

export const CrmTimelinePageDTO = dto(
  'CrmTimelinePage',
  z.object({
    items: z.array(CrmTimelineEntryDTO),
    nextCursor: z.string().nullable(),
  }),
)
