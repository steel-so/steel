import type { WhatsAppConnection } from '@prisma/client'
import { runAsSystem, tenantScope } from '@/src/lib/db-scope'
import { prisma } from '@/src/lib/prisma'

/**
 * The connection with what is needed to call the provider. Inside a tool the
 * login of the AI cannot read those columns (ADR 0104).
 */
export async function withCredentials<T extends Pick<WhatsAppConnection, 'id'>>(
  connection: T,
): Promise<T> {
  const scope = tenantScope()
  if (!scope) return connection
  const credentials = await runAsSystem(() =>
    prisma.whatsAppConnection.findFirst({
      where: { id: connection.id, workspaceId: scope.workspaceId },
      select: {
        encryptedZapiToken: true,
        encryptedZapiClientToken: true,
        encryptedMetaAccessToken: true,
      },
    }),
  )
  return { ...connection, ...credentials }
}
