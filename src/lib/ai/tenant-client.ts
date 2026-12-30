import { PrismaPg } from '@prisma/adapter-pg'
import { Prisma, PrismaClient } from '@prisma/client'
import { crmTimelineCapture } from '@/src/lib/crm-timeline/capture'
import { readOnlyGuard, tenantScope } from '@/src/lib/db-scope'

/*
 * The client of the AI logins (ADR 0099): each statement runs in a
 * transaction that first says which workspace it is for, and the policies of
 * ADR 0098 do the rest. The setting is local to the transaction, so a pooled
 * connection never carries it to the next one.
 */
type Adapter = Awaited<ReturnType<PrismaPg['connect']>>
type Transaction = Awaited<ReturnType<Adapter['startTransaction']>>
type Query = Parameters<Adapter['queryRaw']>[0]

const statement = (sql: string): Query => ({ sql, args: [], argTypes: [] })
const text = { scalarType: 'string', arity: 'scalar' } as const

async function abandon(tx: Transaction): Promise<void> {
  // The connection may be gone already; releasing it is what matters.
  await tx.executeRaw(statement('ROLLBACK')).catch(() => undefined)
  await tx.rollback()
}

class TenantAdapterFactory extends PrismaPg {
  override async connect(): Promise<Adapter> {
    const adapter = await super.connect()
    const start = adapter.startTransaction.bind(adapter)

    const begin: Adapter['startTransaction'] = async (isolation) => {
      const tenant = tenantScope()
      if (!tenant) throw new Error('The AI database login needs a workspace')
      const tx = await start(isolation)
      try {
        await tx.queryRaw({
          sql: "SELECT set_config('app.workspace_id', $1, true), set_config('app.user_id', $2, true), set_config('app.action_id', $3, true)",
          args: [tenant.workspaceId, tenant.userId, tenant.actionId ?? ''],
          argTypes: [text, text, text],
        })
        return tx
      } catch (cause) {
        await abandon(tx)
        throw cause
      }
    }
    const alone = async <T>(run: (tx: Transaction) => Promise<T>) => {
      const tx = await begin()
      try {
        const result = await run(tx)
        await tx.executeRaw(statement('COMMIT'))
        await tx.commit()
        return result
      } catch (cause) {
        await abandon(tx)
        throw cause
      }
    }

    adapter.startTransaction = begin
    adapter.queryRaw = (query) => alone((tx) => tx.queryRaw(query))
    adapter.executeRaw = (query) => alone((tx) => tx.executeRaw(query))
    return adapter
  }
}

interface UniqueHook {
  model: string
  operation: string
  args: { where: Record<string, unknown> }
  query: (args: unknown) => Promise<unknown>
  __internalParams?: { transaction?: unknown }
}

/** `{ userId_workspaceId: { … } }` only exists in unique lookups. */
export function flattenUniqueWhere(where: Record<string, unknown>) {
  return Object.fromEntries(
    Object.entries(where).flatMap(([key, value]) =>
      key.includes('_') && value && typeof value === 'object'
        ? Object.entries(value)
        : [[key, value]],
    ),
  )
}

/**
 * Prisma merges equal `findUnique` calls made in the same tick into one
 * query, which would answer two workspaces under the setting of the first.
 */
const separateLookups = Prisma.defineExtension((client) => {
  const instead = (operation: 'findFirst' | 'findFirstOrThrow') =>
    function lookup({ model, args, query, __internalParams }: UniqueHook) {
      if (__internalParams?.transaction) return query(args)
      const key = `${model[0].toLowerCase()}${model.slice(1)}`
      const delegate = (
        client as unknown as Record<
          string,
          Record<string, (args: unknown) => Promise<unknown>>
        >
      )[key]
      return delegate[operation]({
        ...args,
        where: flattenUniqueWhere(args.where),
      })
    }
  return client.$extends({
    name: 'separate-lookups',
    query: {
      $allModels: {
        findUnique: instead('findFirst') as never,
        findUniqueOrThrow: instead('findFirstOrThrow') as never,
      },
    },
  })
})

/**
 * The columns `ai_access.hide` keeps from the logins of the AI (ADR 0104).
 * Prisma selects every column unless told otherwise, and would be refused.
 */
const HIDDEN = {
  aiActionConnector: { encryptedHeaders: true },
  crmApolloImport: { webhookTokenHash: true },
  crmDealRoom: { token: true },
  crmSocialConnection: { accessToken: true, refreshToken: true },
  documentRecipient: { token: true },
  satisfactionSurvey: { token: true },
  sdIntegration: { encryptedToken: true, encryptedSigningSecret: true },
  sdInventorySnmpTarget: {
    communityEnc: true,
    v3AuthKeyEnc: true,
    v3PrivKeyEnc: true,
  },
  sdTicketApproval: { tokenHash: true },
  whatsAppAiConfig: { encryptedOpenaiApiKey: true },
  whatsAppConnection: {
    webhookSecret: true,
    encryptedZapiToken: true,
    encryptedZapiClientToken: true,
    encryptedMetaAccessToken: true,
    encryptedMetaPin: true,
  },
  whatsAppFlowResponse: { flowToken: true },
  whatsAppPhoneCall: { callbackTokenHash: true },
  workspaceIntegration: { encryptedToken: true, encryptedSigningSecret: true },
  workspaceInvitation: { token: true },
} satisfies Prisma.GlobalOmitConfig

export function createTenantClient(
  connectionString: string,
  max: number,
): PrismaClient {
  return new PrismaClient({
    adapter: new TenantAdapterFactory({ connectionString, max }),
    omit: HIDDEN,
  })
    .$extends(crmTimelineCapture)
    .$extends(readOnlyGuard)
    .$extends(separateLookups) as unknown as PrismaClient
}

/**
 * `prisma` as every service imports it, answering from the login of the AI
 * inside a tool, where there is one, and from `main` everywhere else.
 */
export function routeByScope(
  main: PrismaClient,
  logins: { read?: () => PrismaClient; write?: () => PrismaClient },
): PrismaClient {
  return new Proxy(main, {
    get(target, property) {
      const scope = tenantScope()
      const client = (scope && logins[scope.mode]?.()) || target
      const value = Reflect.get(client, property, client)
      // `$transaction` and the raw queries read private state from `this`.
      return typeof value === 'function' ? value.bind(client) : value
    },
  })
}
