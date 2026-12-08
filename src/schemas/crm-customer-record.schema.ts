import z from 'zod'
import type { RenewalStatus as CrmRenewalStatusValue } from '@/src/lib/crm-customer-renewals'

/**
 * Clientes (CRM > Relacionamento > Clientes): the customer entity. A person
 * and/or company that became a customer, the products it bought (contracts)
 * and an active/inactive status. The derived "won deals" view lives in
 * `crm-customer.schema.ts`; this one is the stored record.
 */

export const CRM_CUSTOMER_STATUSES = ['ACTIVE', 'INACTIVE'] as const
export type CrmCustomerStatus = (typeof CRM_CUSTOMER_STATUSES)[number]

export const CRM_CUSTOMER_CONTRACT_STATUSES = [
  'ACTIVE',
  'EXPIRED',
  'CANCELED',
  'RENEWED',
] as const
export type CrmCustomerContractStatus =
  (typeof CRM_CUSTOMER_CONTRACT_STATUSES)[number]

export const CRM_CUSTOMER_BILLING_TYPES = [
  'ONE_TIME',
  'MONTHLY',
  'YEARLY',
] as const
export type CrmCustomerBillingType = (typeof CRM_CUSTOMER_BILLING_TYPES)[number]

const Id = z.string().trim().min(1).max(64)
const Reason = z.string().trim().min(1, 'Informe o motivo').max(500)
const IsoDate = z.coerce.date()

export const ListCrmCustomerRecordsSchema = z.object({
  status: z.enum(CRM_CUSTOMER_STATUSES).optional(),
  q: z.string().trim().max(120).optional(),
  ownerId: Id.optional(),
  productId: Id.optional(),
})
export type ListCrmCustomerRecordsQuery = z.infer<
  typeof ListCrmCustomerRecordsSchema
>

export const CreateCrmCustomerSchema = z
  .object({
    personId: Id.optional(),
    companyId: Id.optional(),
    accountOwnerId: Id.nullish(),
    customerSince: IsoDate.optional(),
  })
  .refine((dto) => dto.personId || dto.companyId, {
    message: 'Informe o contato ou a empresa do cliente',
  })
export type CreateCrmCustomerDTO = z.infer<typeof CreateCrmCustomerSchema>

export const UpdateCrmCustomerSchema = z
  .object({
    accountOwnerId: Id.nullable().optional(),
    customerSince: IsoDate.optional(),
  })
  .refine((dto) => Object.values(dto).some((value) => value !== undefined), {
    message: 'Informe ao menos um campo',
  })
export type UpdateCrmCustomerDTO = z.infer<typeof UpdateCrmCustomerSchema>

export const SetCrmCustomerStatusSchema = z
  .object({
    status: z.enum(CRM_CUSTOMER_STATUSES),
    reason: Reason.optional(),
  })
  .refine((dto) => dto.status === 'ACTIVE' || dto.reason, {
    message: 'Informe o motivo para inativar o cliente',
    path: ['reason'],
  })
export type SetCrmCustomerStatusDTO = z.infer<typeof SetCrmCustomerStatusSchema>

export const CreateCrmCustomerFromLeadSchema = z.object({
  leadId: Id,
  opportunityId: Id.optional(),
})
export type CreateCrmCustomerFromLeadDTO = z.infer<
  typeof CreateCrmCustomerFromLeadSchema
>

const ContractFields = {
  name: z.string().trim().min(1, 'Informe o nome').max(200),
  productId: Id.nullish(),
  opportunityId: Id.nullish(),
  value: z.coerce.number().min(0).max(999_999_999_999),
  billingType: z.enum(CRM_CUSTOMER_BILLING_TYPES),
  startDate: IsoDate,
  endDate: IsoDate.nullish(),
  renewalDate: IsoDate.nullish(),
  status: z.enum(CRM_CUSTOMER_CONTRACT_STATUSES),
  autoRenew: z.boolean(),
}

const datesInOrder = (dto: {
  startDate?: Date
  endDate?: Date | null
}): boolean => !dto.startDate || !dto.endDate || dto.endDate >= dto.startDate

export const CreateCrmCustomerContractSchema = z
  .object({
    ...ContractFields,
    billingType: ContractFields.billingType.default('ONE_TIME'),
    startDate: ContractFields.startDate.default(() => new Date()),
    status: ContractFields.status.default('ACTIVE'),
    autoRenew: ContractFields.autoRenew.default(false),
    value: ContractFields.value.default(0),
  })
  .refine(datesInOrder, {
    message: 'O fim não pode ser anterior ao início',
    path: ['endDate'],
  })
export type CreateCrmCustomerContractDTO = z.infer<
  typeof CreateCrmCustomerContractSchema
>

export const UpdateCrmCustomerContractSchema = z
  .object(ContractFields)
  .partial()
  .refine((dto) => Object.values(dto).some((value) => value !== undefined), {
    message: 'Informe ao menos um campo',
  })
  .refine(datesInOrder, {
    message: 'O fim não pode ser anterior ao início',
    path: ['endDate'],
  })
export type UpdateCrmCustomerContractDTO = z.infer<
  typeof UpdateCrmCustomerContractSchema
>

export interface CrmCustomerContractDTO {
  id: string
  customerId: string
  productId: string | null
  opportunityId: string | null
  name: string
  value: number
  billingType: CrmCustomerBillingType
  startDate: string
  endDate: string | null
  renewalDate: string | null
  /** `renewalDate` when set, else `endDate`: when this contract is next due. */
  dueAt: string | null
  status: CrmCustomerContractStatus
  autoRenew: boolean
  renewalStatus: CrmRenewalStatusValue
  churnReason: string | null
  renewalResolvedAt: string | null
  createdAt: string
  updatedAt: string
}

export interface CrmCustomerLeadRefDTO {
  id: string
  name: string
  stage: string
  closeResult: string | null
  closedAt: string | null
}

export interface CrmCustomerRecordDTO {
  id: string
  personId: string | null
  companyId: string | null
  /** Person name when there is one, else the company name. */
  name: string
  email: string | null
  phone: string | null
  avatar: string | null
  companyName: string | null
  status: CrmCustomerStatus
  statusReason: string | null
  statusChangedAt: string
  statusAuto: boolean
  customerSince: string
  sourceLeadId: string | null
  accountOwnerId: string | null
  accountOwnerName: string | null
  /** Names of the products in an active contract. */
  products: string[]
  activeContracts: number
  /** Monthly recurring revenue of the active contracts. */
  mrr: number
  /** Sum of the value of the active contracts. */
  totalValue: number
  nextDueAt: string | null
  lastActivityAt: string
  createdAt: string
  updatedAt: string
}

export interface CrmCustomerDetailDTO extends CrmCustomerRecordDTO {
  contracts: CrmCustomerContractDTO[]
  sourceLead: CrmCustomerLeadRefDTO | null
}

export interface CrmCustomerCountsDTO {
  all: number
  active: number
  inactive: number
}

export interface CrmCustomerRecordListDTO {
  items: CrmCustomerRecordDTO[]
  counts: CrmCustomerCountsDTO
}

export interface CrmCustomerInactivityScanDTO {
  workspaces: number
  inactivated: number
  reactivated: number
  errors: number
}
