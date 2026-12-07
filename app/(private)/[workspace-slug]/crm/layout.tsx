import {
  ChartHistogramIcon,
  DashboardSquare01Icon,
  DocumentValidationIcon,
  FunnelIcon,
  Home01Icon,
  MailSend01Icon,
  Megaphone01Icon,
  Settings02Icon,
  Share08Icon,
  StickyNote01Icon,
  TargetDollarIcon,
  TaskDone01Icon,
  UserMultipleIcon,
  WebDesign01Icon,
} from '@hugeicons-pro/core-stroke-rounded'
import { notFound } from 'next/navigation'
import type { ReactNode } from 'react'
import { ModuleRail } from '@/app/_components/navigation/module-rail'
import {
  ContextHeader,
  ContextSidebar,
  NavGroup,
  NavItem,
} from '@/app/_components/navigation/sidebar-context'
import { NavGroupAccordion } from '@/app/_components/navigation/sidebar-context/navigation-sidebar-context-accordion'
import { RouteShortcuts } from '@/app/_components/shortcuts/route-shortcuts'
import { hasModuleAccess } from '@/src/lib/module-access-guard'

export default async function CrmLayout({
  children,
  params,
}: {
  children: ReactNode
  params: Promise<{ 'workspace-slug': string }>
}) {
  const { 'workspace-slug': slug } = await params
  if (!(await hasModuleAccess(slug, 'CRM'))) notFound()
  const base = `/${slug}/crm`

  return (
    <>
      <ModuleRail base={base} ownRail={['/settings']}>
        <ContextSidebar>
          <ContextHeader title='CRM' />
          <NavGroup>
            <NavItem href={base} icon={Home01Icon}>
              Início
            </NavItem>
            <NavItem
              href={`${base}/tasks`}
              icon={TaskDone01Icon}
              activePaths={[`${base}/tasks`]}
            >
              Seu trabalho
            </NavItem>
            <NavItem
              href={`${base}/notes`}
              icon={StickyNote01Icon}
              activePaths={[`${base}/notes`]}
            >
              Notas adesivas
            </NavItem>
            <NavItem
              href={`${base}/dashboards`}
              icon={DashboardSquare01Icon}
              activePaths={[`${base}/dashboards`]}
            >
              Painéis
            </NavItem>
            <NavItem
              href={`${base}/reports`}
              icon={ChartHistogramIcon}
              activePaths={[`${base}/reports`]}
            >
              Relatórios
            </NavItem>
          </NavGroup>
          <NavGroup>
            <NavGroupAccordion
              defaultOpen
              label='Marketing'
              icon={Megaphone01Icon}
            >
              <NavItem
                href={`${base}/social`}
                icon={Share08Icon}
                activePaths={[
                  `${base}/social/instagram`,
                  `${base}/social/facebook`,
                  `${base}/social/youtube`,
                  `${base}/social/tiktok`,
                  `${base}/social/competitors`,
                  `${base}/social/hook-vault`,
                  `${base}/social/trending`,
                ]}
              >
                Redes Sociais
              </NavItem>
              <NavItem
                href={`${base}/campaigns`}
                icon={MailSend01Icon}
                activePaths={[
                  `${base}/campaigns`,
                  `${base}/newsletters`,
                  `${base}/email-templates`,
                  `${base}/email-campaigns`,
                  `${base}/mailing-lists`,
                  `${base}/segments`,
                ]}
              >
                Campanhas
              </NavItem>
              <NavItem
                href={`${base}/sites`}
                icon={WebDesign01Icon}
                activePaths={[
                  `${base}/sites`,
                  `${base}/social/google_analytics`,
                  `${base}/social/google_ads`,
                  `${base}/banners`,
                  `${base}/google`,
                  `${base}/forms`,
                ]}
              >
                Site
              </NavItem>
            </NavGroupAccordion>
          </NavGroup>
          <NavGroup>
            <NavGroupAccordion
              defaultOpen
              label='Vendas'
              icon={TargetDollarIcon}
            >
              <NavItem
                href={`${base}/leads`}
                icon={UserMultipleIcon}
                data-tour='crm-home-leads'
                activePaths={[
                  `${base}/leads`,
                  `${base}/people`,
                  `${base}/companies`,
                  `${base}/duplicates`,
                ]}
              >
                Relacionamento
              </NavItem>
              <NavItem
                href={`${base}/opportunities`}
                icon={FunnelIcon}
                activePaths={[
                  `${base}/opportunities`,
                  `${base}/products`,
                  `${base}/pipelines`,
                  `${base}/forecast`,
                ]}
              >
                Oportunidades
              </NavItem>
              <NavItem
                href={`${base}/documents`}
                icon={DocumentValidationIcon}
                activePaths={[
                  `${base}/documents`,
                  `${base}/proposals`,
                  `${base}/proposal-templates`,
                ]}
              >
                Documentos
              </NavItem>
            </NavGroupAccordion>
          </NavGroup>
          <NavGroup>
            <NavItem href={`${base}/settings`} icon={Settings02Icon}>
              Configurações
            </NavItem>
          </NavGroup>
        </ContextSidebar>
      </ModuleRail>
      <RouteShortcuts
        routes={[
          { id: 'crm.go-leads', href: `${base}/leads` },
          { id: 'crm.go-opportunities', href: `${base}/opportunities` },
          { id: 'crm.go-people', href: `${base}/people` },
          { id: 'crm.go-companies', href: `${base}/companies` },
          { id: 'crm.go-tasks', href: `${base}/tasks` },
          { id: 'crm.go-proposals', href: `${base}/documents?kind=PROPOSAL` },
        ]}
      />
      {children}
    </>
  )
}
