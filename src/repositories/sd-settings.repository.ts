import type { Prisma, SdSettings } from '@prisma/client'
import { prisma } from '@/src/lib/prisma'
import type { Result } from '@/src/lib/result'
import { SD_DEFAULT_TICKET_PREFIXES } from '@/src/schemas/sd-settings.schema'
import { sdDb } from './sd-config-db'

export type SdSettingsUpdateData = Omit<
  Prisma.SdSettingsUncheckedUpdateInput,
  'id' | 'workspaceId' | 'nextTicketNumber' | 'createdAt' | 'updatedAt'
>

/**
 * Garante a linha de configuração do workspace e a devolve. Idempotente sob
 * concorrência: o Prisma emula `upsert` com SELECT + INSERT aqui, então duas
 * primeiras leituras simultâneas batiam na chave única e a segunda respondia
 * 409 (`SD_CONFIG_CONFLICT`). `createMany` com `skipDuplicates` vira
 * `INSERT … ON CONFLICT DO NOTHING`, que não falha quando a outra já criou.
 */
export async function ensureSdSettings(
  client: Pick<Prisma.TransactionClient, 'sdSettings'>,
  workspaceId: string,
): Promise<SdSettings> {
  const existing = await client.sdSettings.findUnique({
    where: { workspaceId },
  })
  if (existing) return existing
  await client.sdSettings.createMany({
    data: [{ workspaceId, ticketPrefixes: SD_DEFAULT_TICKET_PREFIXES }],
    skipDuplicates: true,
  })
  return client.sdSettings.findUniqueOrThrow({ where: { workspaceId } })
}

export const SdSettingsRepository = {
  /** Lê a configuração; cria a linha com os padrões na primeira leitura. */
  async getOrCreate(workspaceId: string): Promise<Result<SdSettings>> {
    return sdDb('Failed to load ServiceDesk settings', () =>
      ensureSdSettings(prisma, workspaceId),
    )
  },

  async update(
    workspaceId: string,
    data: SdSettingsUpdateData,
  ): Promise<Result<SdSettings>> {
    return sdDb('Failed to update ServiceDesk settings', () =>
      prisma.sdSettings.upsert({
        where: { workspaceId },
        create: {
          ...(data as Prisma.SdSettingsUncheckedCreateInput),
          workspaceId,
          ticketPrefixes:
            (data.ticketPrefixes as Prisma.InputJsonValue | undefined) ??
            SD_DEFAULT_TICKET_PREFIXES,
        },
        update: data,
      }),
    )
  },

  /** A conexão do WhatsApp existe na workspace e é do módulo ServiceDesk? */
  async whatsappConnectionExists(
    workspaceId: string,
    connectionId: string,
  ): Promise<Result<boolean>> {
    return sdDb('Failed to check ServiceDesk WhatsApp connection', async () => {
      const count = await prisma.whatsAppConnection.count({
        where: { id: connectionId, workspaceId, module: 'SERVICE_DESK' },
      })
      return count > 0
    })
  },
}
