import type { OpenApiRegistry, RouteConfig } from '../registry'
import { crmActivitiesRoutes } from './crm/activities'
import { crmApolloRoutes } from './crm/apollo'
import { crmBannerRoutes } from './crm/banners'
import { crmBioLinksRoutes } from './crm/bio-links'
import { crmCadenceRoutes } from './crm/cadences'
import { crmCampaignRoutes } from './crm/campaigns'
import { crmCnpjRoutes } from './crm/cnpj'
import { crmCommunicationBlockRoutes } from './crm/communication-blocks'
import { crmCustomer360Routes } from './crm/customer-360'
import { crmCustomerLinkRoutes } from './crm/customer-links'
import { crmCustomerRoutes } from './crm/customers'
import { crmDealsRoutes } from './crm/deals'
import { crmDocumentAnalyticsRoutes } from './crm/document-analytics'
import { crmDocumentExportsRoutes } from './crm/document-exports'
import { crmDocumentImportRoutes } from './crm/document-imports'
import { crmDocumentsRoutes } from './crm/documents'
import { crmDuplicateRoutes } from './crm/duplicates'
import { crmEmailRoutes } from './crm/email'
import { crmEmailEditorRoutes } from './crm/email-editor'
import { crmForecastRoutes } from './crm/forecast'
import { crmFormsRoutes } from './crm/forms'
import { crmGoalRoutes } from './crm/goals'
import { crmGoogleRoutes } from './crm/google'
import { crmHealthRoutes } from './crm/health'
import { crmHookVaultRoutes } from './crm/hook-vault'
import { crmImportRoutes } from './crm/import'
import { crmIntegrationsRoutes } from './crm/integrations'
import { crmLeadsRoutes } from './crm/leads'
import { crmNewsletterAutomationRoutes } from './crm/newsletter-automation'
import { crmNewsletterBridgeRoutes } from './crm/newsletter-bridge'
import { crmNewsletterEngageRoutes } from './crm/newsletter-engage'
import { crmNewsletterIssueRoutes } from './crm/newsletter-issues'
import { crmNewsletterSegmentRoutes } from './crm/newsletter-segments'
import { crmNewsletterDigestAiRoutes } from './crm/newsletter2-digest-ai'
import { crmNewsletterRoutes } from './crm/newsletters'
import { crmNotificationRoutes } from './crm/notifications'
import { crmOpportunitiesRoutes } from './crm/opportunities'
import { crmPeopleRoutes } from './crm/people'
import { crmProductsRoutes } from './crm/products'
import { crmProposalsRoutes } from './crm/proposals'
import { crmReportsRoutes } from './crm/reports'
import { crmSalesReportRoutes } from './crm/reports-sales'
import { crmSegmentRoutes } from './crm/segments'
import { crmSettingsRoutes } from './crm/settings'
import { crmSiteAiRoutes } from './crm/site-ai'
import { crmSiteBlogRoutes } from './crm/site-blog'
import { crmSiteExperimentRoutes } from './crm/site-experiments'
import { crmSitePlatformRoutes } from './crm/site-platform'
import { crmSiteSearchRoutes } from './crm/site-search'
import { crmSiteSeoRoutes } from './crm/site-seo'
import { crmSiteStudioRoutes } from './crm/site-studio'
import { crmSitesRoutes } from './crm/sites'
import { crmSocialRoutes } from './crm/social'
import { crmStickyNoteRoutes } from './crm/sticky-notes'
import { crmWorkflowsRoutes } from './crm/workflows'

/**
 * CRM interno — `app/api/workspaces/[id]/crm/**` (sessão + membro do
 * workspace + módulo CRM habilitado + permissão recurso × ação; peças comuns
 * em `./crm/shared.ts`). As APIs públicas do CRM (`/crm/*`) ficam em
 * `./public.ts`. Cada grupo de tags tem seu arquivo em `./crm/`; os DTOs de
 * resposta ficam em `../schemas/crm/`.
 */
const routes: RouteConfig[] = [
  ...crmActivitiesRoutes,
  ...crmApolloRoutes,
  ...crmBioLinksRoutes,
  ...crmCampaignRoutes,
  ...crmCnpjRoutes,
  ...crmCommunicationBlockRoutes,
  ...crmCadenceRoutes,
  ...crmDuplicateRoutes,
  ...crmCustomerLinkRoutes,
  ...crmDealsRoutes,
  ...crmCustomer360Routes,
  ...crmHealthRoutes,
  ...crmEmailRoutes,
  ...crmEmailEditorRoutes,
  ...crmForecastRoutes,
  ...crmGoalRoutes,
  ...crmFormsRoutes,
  ...crmHookVaultRoutes,
  ...crmBannerRoutes,
  ...crmImportRoutes,
  ...crmIntegrationsRoutes,
  ...crmLeadsRoutes,
  ...crmOpportunitiesRoutes,
  ...crmPeopleRoutes,
  ...crmProductsRoutes,
  ...crmProposalsRoutes,
  ...crmReportsRoutes,
  ...crmSalesReportRoutes,
  ...crmNotificationRoutes,
  ...crmSettingsRoutes,
  ...crmSitesRoutes,
  ...crmSiteStudioRoutes,
  ...crmSiteAiRoutes,
  ...crmSitePlatformRoutes,
  ...crmSiteBlogRoutes,
  ...crmSiteSearchRoutes,
  ...crmSiteSeoRoutes,
  ...crmSiteExperimentRoutes,
  ...crmSocialRoutes,
  ...crmStickyNoteRoutes,
  ...crmGoogleRoutes,
  ...crmWorkflowsRoutes,
  ...crmNewsletterRoutes,
  ...crmNewsletterIssueRoutes,
  ...crmNewsletterBridgeRoutes,
  ...crmNewsletterSegmentRoutes,
  ...crmSegmentRoutes,
  ...crmCustomerRoutes,
  ...crmNewsletterEngageRoutes,
  ...crmNewsletterAutomationRoutes,
  ...crmNewsletterDigestAiRoutes,
  ...crmDocumentExportsRoutes,
  ...crmDocumentImportRoutes,
  ...crmDocumentsRoutes,
  ...crmDocumentAnalyticsRoutes,
]

export function registerCrmPaths(registry: OpenApiRegistry): void {
  for (const route of routes) registry.registerRoute(route)
}
