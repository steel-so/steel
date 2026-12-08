import z from 'zod'

/**
 * Campaigns for customers (CRM > Campanhas, source "Clientes") and the
 * win-back presets. The filters live inside the campaign `audience` JSON.
 */

export const CRM_CUSTOMER_AUDIENCE_STATUSES = ['ACTIVE', 'INACTIVE'] as const

const Day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Data inválida')
  .refine((value) => !Number.isNaN(Date.parse(`${value}T00:00:00-03:00`)), {
    message: 'Data inválida',
  })

/** Days without activity that make an active customer "at risk" by default. */
export const CRM_AT_RISK_DEFAULT_DAYS = 60

/**
 * Who, among the customers, receives the campaign. Every filter narrows the
 * audience (AND); an empty object means every customer. `atRisk` is the one
 * exception: it keeps ACTIVE customers with no activity for `noActivityDays`
 * (default 60) OR with an expired contract and no live one.
 */
export const CrmCampaignCustomerFiltersSchema = z
  .object({
    /** Empty = both. */
    statuses: z
      .array(z.enum(CRM_CUSTOMER_AUDIENCE_STATUSES))
      .max(2)
      .default([]),
    /** Customers that have (or had) a contract for any of these products. */
    productIds: z.array(z.string().min(1)).max(50).default([]),
    /** A live contract renews or ends within N days. */
    contractExpiringInDays: z.number().int().min(1).max(730).optional(),
    /** An expired contract and no live one. */
    contractExpired: z.boolean().optional(),
    /** No activity for N days. */
    noActivityDays: z.number().int().min(1).max(3650).optional(),
    atRisk: z.boolean().optional(),
    /** Customer since, both ends inclusive (America/Sao_Paulo). */
    customerSinceFrom: Day.optional(),
    customerSinceTo: Day.optional(),
    accountOwnerIds: z.array(z.string().min(1)).max(50).default([]),
  })
  .refine(
    (v) =>
      !v.customerSinceFrom ||
      !v.customerSinceTo ||
      v.customerSinceFrom <= v.customerSinceTo,
    {
      message: 'O início do período não pode ser depois do fim',
      path: ['customerSinceTo'],
    },
  )

export type CrmCampaignCustomerFilters = z.infer<
  typeof CrmCampaignCustomerFiltersSchema
>

export const CRM_CUSTOMER_CAMPAIGN_PRESET_IDS = [
  'winback-inactive',
  'winback-expired-contract',
  'at-risk',
] as const

export const CrmCustomerCampaignPresetIdEnum = z.enum(
  CRM_CUSTOMER_CAMPAIGN_PRESET_IDS,
)

export type CrmCustomerCampaignPresetId = z.infer<
  typeof CrmCustomerCampaignPresetIdEnum
>

export const CreateCrmCampaignFromPresetSchema = z.object({
  presetId: CrmCustomerCampaignPresetIdEnum,
  /** Defaults to the preset name. */
  name: z.string().trim().min(1, 'Dê um nome à campanha').max(120).optional(),
})

export type CreateCrmCampaignFromPresetDTO = z.infer<
  typeof CreateCrmCampaignFromPresetSchema
>
