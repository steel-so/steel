import type {
  CrmCommunicationBlockKindDTO,
  CrmCommunicationBlockReasonDTO,
  CrmCommunicationBlockScopeDTO,
  CrmCommunicationBlockSourceDTO,
} from '@/types/crm-communication-block'

export const BLOCK_KIND_LABEL: Record<CrmCommunicationBlockKindDTO, string> = {
  EMAIL: 'E-mail',
  PHONE: 'Telefone',
  DOMAIN: 'Domínio',
}

export const BLOCK_SCOPE_LABEL: Record<CrmCommunicationBlockScopeDTO, string> =
  {
    ALL: 'Todos os canais',
    EMAIL: 'Só e-mail',
    WHATSAPP: 'Só WhatsApp',
  }

export const BLOCK_REASON_LABEL: Record<
  CrmCommunicationBlockReasonDTO,
  string
> = {
  MANUAL: 'Manual',
  COMPLAINT: 'Reclamação',
  LEGAL_REQUEST: 'Pedido jurídico',
  OPT_OUT: 'Descadastro',
  HARD_BOUNCE: 'E-mail inválido (bounce)',
  COMPETITOR: 'Concorrente',
  DO_NOT_CONTACT: 'Não contatar',
  OTHER: 'Outro',
}

export const BLOCK_SOURCE_LABEL: Record<
  CrmCommunicationBlockSourceDTO,
  string
> = {
  USER: 'Usuário',
  IMPORT: 'Importação',
  AUTO: 'Automático',
}
