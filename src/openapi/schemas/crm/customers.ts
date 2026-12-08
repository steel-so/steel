import { z } from 'zod'
import { dto } from '../../common'

/** DTOs da visão Clientes (CRM > Fidelizar > Clientes). */

export const CrmCustomerRowDTO = dto(
  'CrmCustomerRowDTO',
  z.object({
    kind: z.enum(['COMPANY', 'PERSON']),
    id: z.string().meta({ description: 'ID da empresa ou da pessoa.' }),
    name: z.string(),
    subtitle: z.string().nullable().meta({
      description: 'Domínio da empresa; empresa da pessoa.',
    }),
    deals: z.number().int().meta({ description: 'Negócios ganhos.' }),
    totalWon: z.number().meta({ example: 48000 }),
    averageTicket: z.number().meta({ example: 12000 }),
    firstWonAt: z.iso.datetime().nullable(),
    lastWonAt: z.iso.datetime().nullable(),
    nextRenewalAt: z.iso.datetime().nullable().meta({
      description:
        'Fim do contrato ativo mais próximo (o da empresa, para uma pessoa).',
    }),
    ownerId: z.string().nullable(),
    ownerName: z.string().nullable(),
    health: z
      .object({
        level: z.enum(['LOW', 'MEDIUM', 'HIGH']),
        score: z.number().int().meta({ description: '0-100, 100 = saudável.' }),
      })
      .nullable(),
  }),
)

export const CrmCustomersPageDTO = dto(
  'CrmCustomersPageDTO',
  z.object({
    items: z.array(CrmCustomerRowDTO),
    total: z.number().int(),
    page: z.number().int(),
    pageSize: z.number().int(),
    totals: z.object({
      customers: z.number().int(),
      revenue: z.number(),
      deals: z.number().int(),
      averageTicket: z.number(),
    }),
  }),
)

export const CrmCustomerOptionsDTO = dto(
  'CrmCustomerOptionsDTO',
  z.object({
    pipelines: z.array(z.object({ id: z.string(), name: z.string() })),
    products: z.array(z.object({ id: z.string(), name: z.string() })),
  }),
)

/** DTOs do cliente armazenado (CRM > Relacionamento > Clientes). */

const CustomerStatus = z.enum(['ACTIVE', 'INACTIVE'])

export const CrmCustomerContractDTO = dto(
  'CrmCustomerContractDTO',
  z.object({
    id: z.string(),
    customerId: z.string(),
    productId: z.string().nullable(),
    opportunityId: z.string().nullable(),
    name: z.string().meta({ description: 'Nome do produto na venda.' }),
    value: z.number().meta({ example: 120 }),
    billingType: z.enum(['ONE_TIME', 'MONTHLY', 'YEARLY']),
    startDate: z.iso.datetime(),
    endDate: z.iso.datetime().nullable(),
    renewalDate: z.iso.datetime().nullable(),
    dueAt: z.iso.datetime().nullable().meta({
      description: 'Renovação, ou fim quando não há: o próximo vencimento.',
    }),
    status: z.enum(['ACTIVE', 'EXPIRED', 'CANCELED', 'RENEWED']),
    autoRenew: z.boolean(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  }),
)

const customerRecordShape = {
  id: z.string(),
  personId: z.string().nullable(),
  companyId: z.string().nullable(),
  name: z.string().meta({ description: 'Nome do contato, ou da empresa.' }),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  avatar: z.string().nullable(),
  companyName: z.string().nullable(),
  status: CustomerStatus,
  statusReason: z.string().nullable(),
  statusChangedAt: z.iso.datetime(),
  statusAuto: z.boolean().meta({
    description: 'O worker inativou sozinho (um contrato ativo o reativa).',
  }),
  customerSince: z.iso.datetime(),
  sourceLeadId: z.string().nullable(),
  accountOwnerId: z.string().nullable(),
  accountOwnerName: z.string().nullable(),
  products: z.array(z.string()).meta({
    description: 'Produtos dos contratos ativos.',
  }),
  activeContracts: z.number().int(),
  mrr: z.number().meta({ description: 'Receita mensal recorrente ativa.' }),
  totalValue: z.number().meta({ description: 'Soma dos contratos ativos.' }),
  nextDueAt: z.iso.datetime().nullable(),
  lastActivityAt: z.iso.datetime(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
}

export const CrmCustomerRecordDTO = dto(
  'CrmCustomerRecordDTO',
  z.object(customerRecordShape),
)

export const CrmCustomerDetailDTO = dto(
  'CrmCustomerDetailDTO',
  z.object({
    ...customerRecordShape,
    contracts: z.array(CrmCustomerContractDTO),
    sourceLead: z
      .object({
        id: z.string(),
        name: z.string(),
        stage: z.string(),
        closeResult: z.string().nullable(),
        closedAt: z.iso.datetime().nullable(),
      })
      .nullable()
      .meta({ description: 'O lead de origem, que segue intacto.' }),
  }),
)

export const CrmCustomerRecordListDTO = dto(
  'CrmCustomerRecordListDTO',
  z.object({
    items: z.array(CrmCustomerRecordDTO),
    counts: z.object({
      all: z.number().int(),
      active: z.number().int(),
      inactive: z.number().int(),
    }),
  }),
)

export const CrmCustomerFromLeadDTO = dto(
  'CrmCustomerFromLeadDTO',
  z.object({
    customerId: z.string(),
    created: z.boolean().meta({
      description: '`false` quando o lead já tinha virado cliente.',
    }),
  }),
)

export const CrmCustomerLeadLinkDTO = dto(
  'CrmCustomerLeadLinkDTO',
  z
    .object({ id: z.string(), status: CustomerStatus })
    .nullable()
    .meta({ description: 'O cliente em que o lead virou, ou `null`.' }),
)
