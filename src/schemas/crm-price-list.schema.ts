import z from 'zod'

const DateRangeRefine = (dto: {
  validFrom?: Date | null
  validUntil?: Date | null
}) => !dto.validFrom || !dto.validUntil || dto.validFrom <= dto.validUntil

const RANGE_MESSAGE = 'O início da validade não pode ser depois do fim'

export const CreateCrmPriceListSchema = z
  .object({
    name: z.string().min(1, 'Nome é obrigatório').max(200),
    currency: z.string().min(1).max(10).default('BRL'),
    active: z.boolean().default(true),
    validFrom: z.coerce.date().optional(),
    validUntil: z.coerce.date().optional(),
  })
  .refine(DateRangeRefine, { message: RANGE_MESSAGE, path: ['validUntil'] })

export type CreateCrmPriceListDTO = z.infer<typeof CreateCrmPriceListSchema>

export const UpdateCrmPriceListSchema = z
  .object({
    name: z.string().min(1, 'Nome é obrigatório').max(200).optional(),
    currency: z.string().min(1).max(10).optional(),
    active: z.boolean().optional(),
    validFrom: z.coerce.date().nullable().optional(),
    validUntil: z.coerce.date().nullable().optional(),
  })
  .refine(DateRangeRefine, { message: RANGE_MESSAGE, path: ['validUntil'] })

export type UpdateCrmPriceListDTO = z.infer<typeof UpdateCrmPriceListSchema>

export const CrmPriceListItemInputSchema = z
  .object({
    productId: z.string().min(1),
    price: z.number().min(0),
    validFrom: z.coerce.date().nullable().optional(),
    validUntil: z.coerce.date().nullable().optional(),
  })
  .refine(DateRangeRefine, { message: RANGE_MESSAGE, path: ['validUntil'] })

/** Replaces the whole item set of a price list. */
export const ReplaceCrmPriceListItemsSchema = z
  .object({
    items: z.array(CrmPriceListItemInputSchema).max(500),
  })
  .refine(
    (dto) =>
      new Set(dto.items.map((item) => item.productId)).size ===
      dto.items.length,
    {
      message: 'Cada produto pode aparecer uma vez por tabela',
      path: ['items'],
    },
  )

export type ReplaceCrmPriceListItemsDTO = z.infer<
  typeof ReplaceCrmPriceListItemsSchema
>

export const ResolveCrmPricesSchema = z.object({
  priceListId: z.string().min(1).optional(),
  productIds: z
    .string()
    .min(1)
    .transform((value) => [...new Set(value.split(',').filter(Boolean))])
    .pipe(z.array(z.string()).min(1).max(100)),
})

export type ResolveCrmPricesDTO = z.infer<typeof ResolveCrmPricesSchema>
