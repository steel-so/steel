export type CrmCommunicationBlockKindDTO = 'EMAIL' | 'PHONE' | 'DOMAIN'
export type CrmCommunicationBlockScopeDTO = 'ALL' | 'EMAIL' | 'WHATSAPP'
export type CrmCommunicationBlockReasonDTO =
  | 'MANUAL'
  | 'COMPLAINT'
  | 'LEGAL_REQUEST'
  | 'OPT_OUT'
  | 'HARD_BOUNCE'
  | 'COMPETITOR'
  | 'DO_NOT_CONTACT'
  | 'OTHER'
export type CrmCommunicationBlockSourceDTO = 'USER' | 'IMPORT' | 'AUTO'

export interface CrmCommunicationBlockDTO {
  id: string
  kind: CrmCommunicationBlockKindDTO
  value: string
  channelScope: CrmCommunicationBlockScopeDTO
  reason: CrmCommunicationBlockReasonDTO
  note: string | null
  source: CrmCommunicationBlockSourceDTO
  createdById: string | null
  createdAt: string
  expiresAt: string | null
  removedAt: string | null
  removedById: string | null
  removedReason: string | null
}

export interface CrmCommunicationBlockListDTO {
  items: CrmCommunicationBlockDTO[]
  total: number
  page: number
  pageSize: number
}

export interface CrmCommunicationBlockImportPreviewDTO {
  valid: number
  invalid: number
  duplicatesInFile: number
  alreadyBlocked: number
  invalidRows: { line: number; raw: string; error: string }[]
}

export interface CrmCommunicationBlockImportResultDTO
  extends CrmCommunicationBlockImportPreviewDTO {
  created: number
}

/** What the guard answers when a target is blocked. */
export interface CrmCommunicationBlockMatchDTO {
  /** `blocklist` = a row of the list; `legacy_opt_out` = an older opt-out. */
  origin: 'blocklist' | 'legacy_opt_out'
  blockId: string | null
  kind: CrmCommunicationBlockKindDTO
  value: string
  reason: CrmCommunicationBlockReasonDTO
}

export interface CrmCommunicationBlockCheckDTO {
  blockedEmail: CrmCommunicationBlockMatchDTO | null
  blockedPhone: CrmCommunicationBlockMatchDTO | null
}
