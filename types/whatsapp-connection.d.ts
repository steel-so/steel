export type WhatsAppProviderDTO = 'ZAPI' | 'META' | 'WIDGET'

export type WhatsAppConnectionStatusDTO =
  | 'CONNECTING'
  | 'CONNECTED'
  | 'DISCONNECTED'
  | 'ERROR'

export interface WhatsAppConnectionDTO {
  id: string
  workspaceId: string
  provider: WhatsAppProviderDTO
  label: string
  phoneNumber: string
  status: WhatsAppConnectionStatusDTO
  statusError: string | null
  captureLeads: boolean
  zapiInstanceId: string | null
  metaPhoneNumberId: string | null
  metaWabaId: string | null
  createdById: string
  createdAt: string
  updatedAt: string
  // Z-API only, and only for workspace admins: the full webhook URL (with the
  // secret) to paste into the Z-API panel.
  webhookUrl?: string
}

// Only returned once, right after creation, so the admin can configure the
// webhook URL on the provider's dashboard. Never included in list/update responses.
export interface WhatsAppConnectionCreatedDTO extends WhatsAppConnectionDTO {
  webhookSecret: string
}
