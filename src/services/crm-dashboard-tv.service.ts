import { randomBytes } from 'node:crypto'
import type {
  CrmDashboard,
  CrmDashboardTvLink,
  ModuleKind,
} from '@prisma/client'
import { auditMutation } from '@/lib/axiom/audit'
import { logger } from '@/lib/axiom/logger'
import { crmTvLinkNotFound, notFound } from '@/src/errors'
import { err, ok, type Result } from '@/src/lib/result'
import {
  isWaDashboardSource,
  isWaLegacyTvSource,
  pickWaLegacyTvRows,
  pickWaTvRows,
  type WaLegacyTvSource,
} from '@/src/lib/whatsapp/dashboard-tv-rows'
import {
  toCrmDashboardTvLinkDTO,
  toCrmDashboardWidgetDTO,
} from '@/src/mappers/crm-dashboard.mapper'
import {
  CrmDashboardRepository,
  CrmDashboardTvLinkRepository,
  CrmDashboardWidgetRepository,
} from '@/src/repositories/crm-dashboard.repository'
import { WorkspaceRepository } from '@/src/repositories/workspace.repository'
import {
  ChartConfigSchema,
  type CreateCrmDashboardTvLinkDTO,
  parseDashboardSettings,
  ViewConfigSchema,
  type ViewSource,
} from '@/src/schemas/crm-dashboard.schema'
import {
  SalesConfigSchema,
  type SalesMetric,
  type SalesMetricOf,
} from '@/src/schemas/crm-sales-metrics.schema'
import type { WaDashboardSource } from '@/src/schemas/whatsapp-dashboard.schema'
import type {
  CrmDashboardTvBootDTO,
  CrmDashboardTvLinkDTO,
} from '@/types/crm-dashboard'
import {
  assertMember,
  assertModuleEnabled,
  assertModulePrivileged,
} from './authz'
import { CrmCompanyService } from './crm-company.service'
import {
  loadDashboardLookups,
  loadDashboardMemberLookups,
} from './crm-dashboard.service'
import { CrmFormService } from './crm-form.service'
import { CrmLeadService } from './crm-lead.service'
import { CrmOpportunityService } from './crm-opportunity.service'
import { CrmSalesMetricsService } from './crm-sales-metrics.service'
import { CrmTaskService } from './crm-task.service'
import { WhatsAppDashboardSourceService } from './whatsapp-dashboard-source.service'

/** 192 random bits, URL-safe: the token is the whole credential. */
const TOKEN_BYTES = 24
/** `lastUsedAt` is refreshed at most this often (every widget hits it). */
const TOUCH_EVERY_MS = 5 * 60_000

type Row = Record<string, unknown>

/** Modules whose dashboards may be shown on a TV link. */
export type TvModule = Extract<ModuleKind, 'CRM' | 'COMMUNICATION'>

function isTvModule(module: ModuleKind): module is TvModule {
  return module === 'CRM' || module === 'COMMUNICATION'
}

/**
 * Sources a TV link may show in charts and tables. People, notes and the
 * other modules stay out: a public screen never lists contacts.
 */
const TV_ROW_SOURCES = [
  'opportunities',
  'leads',
  'tasks',
  'companies',
  'forms',
] as const satisfies readonly ViewSource[]
type TvRowSource = (typeof TV_ROW_SOURCES)[number]

/** Contact data never leaves through a TV link (LGPD). */
const CONTACT_FIELD =
  /e-?mail|phone|linkedin|whatsapp|waid|address|document|cpf|cnpj/i

/**
 * Drops contact fields and custom fields (free-form, may hold anything).
 * CRM rows only: the WhatsApp sources use a per-source allowlist instead
 * (`pickWaTvRows`), because this pattern would drop `hasWhatsapp`.
 */
export function stripContactData(rows: Row[]): Row[] {
  return rows.map((row) => {
    const clean: Row = {}
    for (const [key, value] of Object.entries(row)) {
      if (key === 'customFields' || CONTACT_FIELD.test(key)) continue
      clean[key] = value
    }
    return clean
  })
}

export type TvWidgetData =
  | { type: 'SALES'; metric: SalesMetric }
  | { type: 'ROWS'; rows: Row[] }

interface ResolvedLink {
  link: CrmDashboardTvLink
  dashboard: CrmDashboard
}

async function listRows(
  actorId: string,
  workspaceId: string,
  source: TvRowSource,
): Promise<Result<Row[]>> {
  const result = await (async (): Promise<Result<object[]>> => {
    switch (source) {
      case 'opportunities':
        return CrmOpportunityService.list(actorId, workspaceId, {})
      case 'leads':
        return CrmLeadService.list(actorId, workspaceId, {})
      case 'tasks':
        return CrmTaskService.list(actorId, workspaceId, {})
      case 'companies':
        return CrmCompanyService.list(actorId, workspaceId, { icp: undefined })
      case 'forms':
        return CrmFormService.list(actorId, workspaceId)
    }
  })()
  if (!result.ok) return result
  return ok(stripContactData(result.value as Row[]))
}

function isTvRowSource(source: string): source is TvRowSource {
  return (TV_ROW_SOURCES as readonly string[]).includes(source)
}

/**
 * The dashboard of `module` behind `dashboardId`, for the link management
 * routes. A CRM route never accepts a Comunicação dashboard and vice versa.
 */
async function loadTvDashboard(
  workspaceId: string,
  dashboardId: string,
  module: TvModule,
): Promise<Result<CrmDashboard>> {
  const dashboard = await CrmDashboardRepository.findById(
    dashboardId,
    workspaceId,
  )
  if (!dashboard.ok) return dashboard
  if (dashboard.value.module !== module) return err(notFound('CrmDashboard'))
  return dashboard
}

/** Rows of a Comunicação source for a link: allowlisted keys only. */
async function listWhatsAppRows(
  workspaceId: string,
  source: WaDashboardSource,
  now: Date,
): Promise<Result<Row[]>> {
  const rows = await WhatsAppDashboardSourceService.rowsForWorkspace(
    workspaceId,
    source,
    now,
  )
  if (!rows.ok) return rows
  return ok(pickWaTvRows(source, rows.value as unknown as Row[]))
}

/** Rows of the conversations or broadcasts of a Comunicação link. */
async function listWhatsAppLegacyRows(
  workspaceId: string,
  source: WaLegacyTvSource,
): Promise<Result<Row[]>> {
  const rows = await WhatsAppDashboardSourceService.legacyRowsForWorkspace(
    workspaceId,
    source,
  )
  if (!rows.ok) return rows
  return ok(pickWaLegacyTvRows(source, rows.value))
}

export const CrmDashboardTvService = {
  /** Live TV links of a dashboard (owners and admins of its module). */
  async listLinks(
    actorId: string,
    workspaceId: string,
    dashboardId: string,
    module: TvModule = 'CRM',
  ): Promise<Result<CrmDashboardTvLinkDTO[]>> {
    const access = await assertModulePrivileged(actorId, workspaceId, module)
    if (!access.ok) return access
    const dashboard = await loadTvDashboard(workspaceId, dashboardId, module)
    if (!dashboard.ok) return dashboard

    const links =
      await CrmDashboardTvLinkRepository.listByDashboard(dashboardId)
    if (!links.ok) return links
    return ok(links.value.map(toCrmDashboardTvLinkDTO))
  },

  /**
   * Creates a read-only TV link. Publishing a module's numbers without a
   * login is an admin decision, so only owners and admins of that module
   * may do it, and only for a dashboard of the same module.
   */
  async createLink(
    actorId: string,
    workspaceId: string,
    dashboardId: string,
    dto: CreateCrmDashboardTvLinkDTO,
    module: TvModule = 'CRM',
  ): Promise<Result<CrmDashboardTvLinkDTO>> {
    const access = await assertModulePrivileged(actorId, workspaceId, module)
    if (!access.ok) return access
    const dashboard = await loadTvDashboard(workspaceId, dashboardId, module)
    if (!dashboard.ok) return dashboard

    const created = await CrmDashboardTvLinkRepository.create({
      workspaceId,
      dashboardId,
      token: randomBytes(TOKEN_BYTES).toString('base64url'),
      name: dto.name,
      createdById: actorId,
    })
    if (!created.ok) return created

    auditMutation({
      entity: 'crm_dashboard_tv_link',
      action: 'create',
      actorId,
      targetId: created.value.id,
      meta: { dashboardId, module },
    })
    return ok(toCrmDashboardTvLinkDTO(created.value))
  },

  async revokeLink(
    actorId: string,
    workspaceId: string,
    dashboardId: string,
    linkId: string,
    module: TvModule = 'CRM',
  ): Promise<Result<void>> {
    const access = await assertModulePrivileged(actorId, workspaceId, module)
    if (!access.ok) return access
    const dashboard = await loadTvDashboard(workspaceId, dashboardId, module)
    if (!dashboard.ok) return dashboard

    const link = await CrmDashboardTvLinkRepository.findById(
      linkId,
      dashboardId,
    )
    if (!link.ok) return link
    const revoked = await CrmDashboardTvLinkRepository.revoke(linkId)
    if (!revoked.ok) return revoked

    auditMutation({
      entity: 'crm_dashboard_tv_link',
      action: 'delete',
      actorId,
      targetId: linkId,
      meta: { dashboardId, module },
    })
    return ok(undefined)
  },

  /**
   * Resolves a token to its live link and dashboard (CRM or Comunicação).
   * Any broken link in the chain (revoked, dashboard deleted or of another
   * module, the dashboard's module off, creator no longer able to see
   * dashboards) answers the same not-found error.
   */
  async resolve(
    token: string,
    now: Date = new Date(),
  ): Promise<Result<ResolvedLink>> {
    if (!token || token.length > 128) return err(crmTvLinkNotFound())
    const found = await CrmDashboardTvLinkRepository.findByToken(token)
    if (!found.ok) return found
    const { dashboard, ...link } = found.value
    if (dashboard.deletedAt || !isTvModule(dashboard.module)) {
      return err(crmTvLinkNotFound())
    }

    const enabled = await assertModuleEnabled(
      link.workspaceId,
      dashboard.module,
    )
    if (!enabled.ok)
      return enabled.error.code === 'DATABASE_ERROR'
        ? enabled
        : err(crmTvLinkNotFound())
    const creator = await assertMember(link.createdById, link.workspaceId, {
      resource: 'dashboards',
      action: 'VIEW',
    })
    if (!creator.ok) {
      return creator.error.code === 'DATABASE_ERROR'
        ? creator
        : err(crmTvLinkNotFound())
    }

    if (
      !link.lastUsedAt ||
      now.getTime() - link.lastUsedAt.getTime() > TOUCH_EVERY_MS
    ) {
      const touched = await CrmDashboardTvLinkRepository.touch(link.id, now)
      if (!touched.ok) {
        logger.warn('crm_dashboard_tv.touch_failed', { linkId: link.id })
      }
    }
    return ok({ link, dashboard })
  },

  /** What the TV page needs to boot: dashboard, screens, widgets, names. */
  async boot(token: string): Promise<Result<CrmDashboardTvBootDTO>> {
    const resolved = await CrmDashboardTvService.resolve(token)
    if (!resolved.ok) return resolved
    const { link, dashboard } = resolved.value

    const [widgets, lookups, workspace, clock] = await Promise.all([
      CrmDashboardWidgetRepository.listByDashboard(dashboard.id),
      dashboard.module === 'CRM'
        ? loadDashboardLookups(link.workspaceId)
        : loadDashboardMemberLookups(link.workspaceId),
      WorkspaceRepository.findById(link.workspaceId),
      CrmSalesMetricsService.clock(link.workspaceId),
    ])
    if (!widgets.ok) return widgets
    if (!lookups.ok) return lookups
    if (!workspace.ok) return workspace
    if (!clock.ok) return clock

    return ok({
      module: dashboard.module as TvModule,
      workspaceName: workspace.value.name,
      timeZone: clock.value.timeZone,
      dashboard: {
        id: dashboard.id,
        title: dashboard.title,
        settings: parseDashboardSettings(dashboard.settings),
      },
      widgets: widgets.value
        // An iframe could frame anything; the TV link shows Steel data only.
        .filter((widget) => widget.type !== 'IFRAME')
        .map(toCrmDashboardWidgetDTO),
      lookups: lookups.value,
    })
  },

  /**
   * Data of one widget of the linked dashboard: the metric of a "Vendas"
   * widget, or the (contact-free) rows of a chart/table source.
   */
  async widgetData(
    token: string,
    widgetId: string,
    now: Date = new Date(),
  ): Promise<Result<TvWidgetData>> {
    const resolved = await CrmDashboardTvService.resolve(token, now)
    if (!resolved.ok) return resolved
    const { link, dashboard } = resolved.value

    const widget = await CrmDashboardWidgetRepository.findById(
      widgetId,
      dashboard.id,
    )
    if (!widget.ok) return widget

    if (widget.value.type === 'SALES') {
      // The "Vendas" kit is CRM only.
      if (dashboard.module !== 'CRM') return err(notFound('CrmDashboardWidget'))
      const config = SalesConfigSchema.safeParse(widget.value.config)
      if (!config.success) return err(notFound('CrmDashboardWidget'))
      const metric = await CrmSalesMetricsService.compute(
        link.workspaceId,
        config.data,
        now,
      )
      if (!metric.ok) return metric
      return ok({ type: 'SALES', metric: metric.value })
    }

    const parsed =
      widget.value.type === 'CHART'
        ? ChartConfigSchema.safeParse(widget.value.config)
        : widget.value.type === 'VIEW'
          ? ViewConfigSchema.safeParse(widget.value.config)
          : null
    if (!parsed?.success) return ok({ type: 'ROWS', rows: [] })

    // Each module serves only its own sources: a Comunicação widget never
    // reads CRM rows and a CRM widget never reads WhatsApp ones.
    const source = parsed.data.source
    if (dashboard.module === 'COMMUNICATION') {
      if (isWaLegacyTvSource(source)) {
        const legacy = await listWhatsAppLegacyRows(link.workspaceId, source)
        if (!legacy.ok) return legacy
        return ok({ type: 'ROWS', rows: legacy.value })
      }
      if (!isWaDashboardSource(source)) return ok({ type: 'ROWS', rows: [] })
      const rows = await listWhatsAppRows(link.workspaceId, source, now)
      if (!rows.ok) return rows
      return ok({ type: 'ROWS', rows: rows.value })
    }
    if (!isTvRowSource(source)) return ok({ type: 'ROWS', rows: [] })
    const rows = await listRows(link.createdById, link.workspaceId, source)
    if (!rows.ok) return rows
    return ok({ type: 'ROWS', rows: rows.value })
  },

  /** Latest wins, polled by the TV to celebrate a new one. */
  async wins(
    token: string,
    now: Date = new Date(),
  ): Promise<Result<SalesMetricOf<'wins-feed'>>> {
    const resolved = await CrmDashboardTvService.resolve(token, now)
    if (!resolved.ok) return resolved
    // The feed is CRM only. A Comunicação screen still polls it (that poll
    // is how a revoked link is noticed), so it gets an empty feed.
    if (resolved.value.dashboard.module !== 'CRM') {
      return ok({ kind: 'wins-feed', rows: [] })
    }
    const feed = await CrmSalesMetricsService.compute(
      resolved.value.link.workspaceId,
      { kind: 'wins-feed', period: 'month', stalledDays: 14, limit: 5 },
      now,
    )
    if (!feed.ok) return feed
    return ok(feed.value as SalesMetricOf<'wins-feed'>)
  },
}
