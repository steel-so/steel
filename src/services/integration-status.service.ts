import { auditMutation } from '@/lib/axiom/audit'
import { badRequest, forbidden } from '@/src/errors'
import {
  deriveIntegrationView,
  type IntegrationKind,
  type IntegrationSnapshot,
  type IntegrationView,
  type ReconnectStrategy,
} from '@/src/lib/integrations/registry'
import {
  INTEGRATIONS_RETURN_PARAM,
  INTEGRATIONS_RETURN_VALUE,
} from '@/src/lib/integrations/return-to'
import { recordIntegrationSync } from '@/src/lib/integrations/status'
import { err, ok, type Result } from '@/src/lib/result'
import { CrmGoogleConnectionRepository } from '@/src/repositories/crm-google-presence.repository'
import { IntegrationStatusRepository } from '@/src/repositories/integration-status.repository'
import { WorkspaceRepository } from '@/src/repositories/workspace.repository'
import { crmPlatformToSlug } from '@/src/schemas/crm-social.schema'
import { assertMember } from './authz'
import { syncReviews } from './crm-google-sync.service'
import { SendingDomainService } from './sending-domain.service'
import { WhatsAppConnectionService } from './whatsapp-connection.service'
import { WorkspaceIntegrationService } from './workspace-integration.service'

/**
 * Ajustes > Integrações, the unified status view. Members read; OWNER/ADMIN
 * or the user who connected an integration may reconnect or sync it. The
 * delegated flows keep their own module-level checks.
 */

export interface ReconnectOutcomeDTO {
  strategy: ReconnectStrategy
  /** The connection works again (re-validated or re-paired) with no redirect. */
  ok: boolean
  /** Browser must go here to finish (OAuth consent, QR code, settings). */
  redirectUrl: string | null
  message: string
}

export interface SyncOutcomeDTO {
  ok: boolean
  message: string
}

const NO_SYNC = 'Esta integração não tem sincronização manual.'

function errorMessage(error: unknown): string {
  return error instanceof Error && error.message
    ? error.message
    : 'Falha ao falar com o provedor.'
}

function canManage(
  actorId: string,
  isPrivileged: boolean,
  snapshot: IntegrationSnapshot,
): boolean {
  return isPrivileged || snapshot.ownerId === actorId
}

function oauthStartUrl(snapshot: IntegrationSnapshot): string | null {
  const returnTo = `${INTEGRATIONS_RETURN_PARAM}=${INTEGRATIONS_RETURN_VALUE}`
  const base = `/api/workspaces/${snapshot.workspaceId}`
  switch (snapshot.kind) {
    case 'SOCIAL':
      return `${base}/crm/social/${crmPlatformToSlug(snapshot.provider as Parameters<typeof crmPlatformToSlug>[0])}/connect?${returnTo}`
    case 'GOOGLE_BUSINESS':
      return `${base}/crm/google/connect?${returnTo}`
    case 'WORKSPACE_INTEGRATION':
      return snapshot.provider === 'SLACK'
        ? `${base}/integrations/slack/connect`
        : null
    default:
      return null
  }
}

async function managePath(snapshot: IntegrationSnapshot): Promise<string> {
  const workspace = await WorkspaceRepository.findById(snapshot.workspaceId)
  const slug = workspace.ok ? workspace.value.slug : ''
  return `/${slug}${snapshot.manageUrl}`
}

async function revalidate(
  actorId: string,
  snapshot: IntegrationSnapshot,
): Promise<Result<SyncOutcomeDTO>> {
  const { id, workspaceId } = snapshot
  switch (snapshot.kind) {
    case 'WHATSAPP': {
      const result = await WhatsAppConnectionService.refreshStatus(
        actorId,
        workspaceId,
        id,
      )
      if (!result.ok) {
        await recordIntegrationSync('WHATSAPP', id, {
          ok: false,
          error: result.error.message,
        })
        return result
      }
      const connected = result.value.status === 'CONNECTED'
      await recordIntegrationSync('WHATSAPP', id, {
        ok: connected,
        error: result.value.statusError,
      })
      return ok({
        ok: connected,
        message: connected
          ? 'Conexão verificada: o número está conectado.'
          : (result.value.statusError ?? 'O número não está conectado.'),
      })
    }
    case 'WORKSPACE_INTEGRATION': {
      const result = await WorkspaceIntegrationService.test(
        actorId,
        workspaceId,
        snapshot.provider as 'SLACK' | 'GITHUB' | 'GITLAB' | 'APOLLO',
      )
      if (!result.ok) return result
      await recordIntegrationSync('WORKSPACE_INTEGRATION', id, {
        ok: result.value.ok,
        error: result.value.ok ? null : result.value.message,
      })
      return ok({ ok: result.value.ok, message: result.value.message })
    }
    case 'SENDING_DOMAIN': {
      const result = await SendingDomainService.verify(actorId, workspaceId, id)
      if (!result.ok) {
        await recordIntegrationSync('SENDING_DOMAIN', id, {
          ok: false,
          error: result.error.message,
        })
        return result
      }
      const verified = result.value.status === 'VERIFIED'
      await recordIntegrationSync('SENDING_DOMAIN', id, {
        ok: verified,
        error: verified ? null : 'O DNS ainda não está correto.',
      })
      return ok({
        ok: verified,
        message: verified
          ? 'Domínio verificado.'
          : 'O DNS ainda não está correto. Revise os registros do domínio.',
      })
    }
    default:
      return err(badRequest(NO_SYNC))
  }
}

export const IntegrationStatusService = {
  async list(
    actorId: string,
    workspaceId: string,
    now: Date = new Date(),
  ): Promise<Result<IntegrationView[]>> {
    const membership = await assertMember(actorId, workspaceId)
    if (!membership.ok) return membership

    const loaded =
      await IntegrationStatusRepository.listByWorkspace(workspaceId)
    if (!loaded.ok) return loaded
    const views = loaded.value.snapshots.map((snapshot) =>
      deriveIntegrationView(
        snapshot,
        loaded.value.states.get(
          IntegrationStatusRepository.stateKey(snapshot.kind, snapshot.id),
        ) ?? null,
        now,
      ),
    )
    return ok(views)
  },

  async reconnect(
    actorId: string,
    workspaceId: string,
    kind: IntegrationKind,
    id: string,
  ): Promise<Result<ReconnectOutcomeDTO>> {
    const membership = await assertMember(actorId, workspaceId)
    if (!membership.ok) return membership
    const found = await IntegrationStatusRepository.findOne(
      workspaceId,
      kind,
      id,
    )
    if (!found.ok) return found
    const { snapshot } = found.value
    if (!canManage(actorId, membership.value.isPrivileged, snapshot)) {
      return err(forbidden())
    }

    const view = deriveIntegrationView(snapshot, found.value.state)
    const strategy = view.reconnectStrategy
    auditMutation({
      entity: 'integration',
      action: 'reconnect',
      actorId,
      targetId: id,
      meta: { workspaceId, kind, strategy },
    })

    if (strategy === 'NONE') {
      return err(badRequest('Esta integração não tem reconexão automática.'))
    }

    if (strategy === 'OAUTH_REDIRECT') {
      const redirectUrl = oauthStartUrl(snapshot)
      if (!redirectUrl) return err(badRequest('Reconexão indisponível.'))
      return ok({
        strategy,
        ok: false,
        redirectUrl,
        message: 'Redirecionando para a autorização do provedor.',
      })
    }

    const outcome = await revalidate(actorId, snapshot)
    if (!outcome.ok) return outcome
    const needsManualStep =
      !outcome.value.ok &&
      (strategy === 'ZAPI_QR' || strategy === 'META_REFRESH')
    return ok({
      strategy,
      ok: outcome.value.ok,
      redirectUrl: needsManualStep ? await managePath(snapshot) : null,
      message: needsManualStep
        ? strategy === 'ZAPI_QR'
          ? 'O celular não está pareado. Leia o QR Code para reconectar.'
          : 'Não foi possível renovar o acesso. Refaça a conexão com a Meta.'
        : outcome.value.message,
    })
  },

  async sync(
    actorId: string,
    workspaceId: string,
    kind: IntegrationKind,
    id: string,
  ): Promise<Result<SyncOutcomeDTO>> {
    const membership = await assertMember(actorId, workspaceId)
    if (!membership.ok) return membership
    const found = await IntegrationStatusRepository.findOne(
      workspaceId,
      kind,
      id,
    )
    if (!found.ok) return found
    const { snapshot } = found.value
    if (!canManage(actorId, membership.value.isPrivileged, snapshot)) {
      return err(forbidden())
    }

    const view = deriveIntegrationView(snapshot, found.value.state)
    if (!view.canSync) return err(badRequest(NO_SYNC))

    if (kind === 'GOOGLE_BUSINESS') {
      const connection =
        await CrmGoogleConnectionRepository.findByWorkspace(workspaceId)
      if (!connection.ok) return connection
      if (!connection.value) return err(badRequest(NO_SYNC))
      try {
        const synced = await syncReviews(connection.value)
        await recordIntegrationSync('GOOGLE_BUSINESS', id, {
          ok: synced.ok,
          error: synced.ok ? null : synced.error.message,
        })
        if (!synced.ok) return synced
        return ok({
          ok: true,
          message: `${synced.value.synced} avaliações sincronizadas.`,
        })
      } catch (error) {
        await recordIntegrationSync('GOOGLE_BUSINESS', id, {
          ok: false,
          error: errorMessage(error),
        })
        return ok({ ok: false, message: errorMessage(error) })
      }
    }

    return revalidate(actorId, snapshot)
  },
}
