import { prisma } from '@/src/lib/prisma'
import {
  missingCrmDashboardTemplates,
  provisionCrmDashboards,
} from '@/src/services/crm-dashboard-provision.service'

/**
 * Creates the default CRM > Painéis dashboards ("Campanhas" and "Desempenho
 * comercial") for the workspaces that already had the CRM enabled. Idempotent
 * (one dashboard per template key; deleted ones are not recreated) — safe to
 * run more than once.
 *
 *   pnpm seed:crm-dashboards                              # every workspace with the CRM on
 *   pnpm seed:crm-dashboards --workspace stratus-lab      # by slug, id or (part of the) name
 *   pnpm seed:crm-dashboards --dry-run                    # lists what would be created
 */
function optionOf(name: string): string | undefined {
  const args = process.argv.slice(2)
  const inline = args.find((arg) => arg.startsWith(`--${name}=`))
  if (inline) return inline.slice(name.length + 3)
  const index = args.indexOf(`--${name}`)
  return index >= 0 ? args[index + 1] : undefined
}

async function main() {
  const filter = optionOf('workspace')?.trim()
  const dryRun = process.argv.includes('--dry-run')

  const grants = await prisma.workspaceModuleAccess.findMany({
    where: {
      module: 'CRM',
      enabled: true,
      ...(filter
        ? {
            workspace: {
              OR: [
                { id: filter },
                { slug: filter },
                { name: { contains: filter, mode: 'insensitive' } },
              ],
            },
          }
        : {}),
    },
    select: { workspaceId: true, workspace: { select: { slug: true } } },
  })

  console.log(
    `${grants.length} workspace(s) com o CRM habilitado${filter ? ` (filtro "${filter}")` : ''}${dryRun ? ' [dry-run]' : ''}.`,
  )

  let created = 0
  let present = 0
  let failed = 0

  for (const grant of grants) {
    const label = grant.workspace.slug
    if (dryRun) {
      const missing = await missingCrmDashboardTemplates(grant.workspaceId)
      if (!missing.ok) {
        failed += 1
        console.error(`✗ ${label}: ${missing.error.code}`)
      } else if (missing.value.length > 0) {
        created += 1
        console.log(
          `~ ${label}: criaria ${missing.value.map((t) => t.templateKey).join(', ')}`,
        )
      } else {
        present += 1
      }
      continue
    }
    const result = await provisionCrmDashboards(grant.workspaceId)
    if (!result.ok) {
      failed += 1
      console.error(`✗ ${label}: ${result.error.code}`)
      continue
    }
    if (result.value.created.length > 0) {
      created += 1
      console.log(`✓ ${label}: ${result.value.created.join(', ')}`)
    } else {
      present += 1
    }
  }

  console.log(
    `Concluído: ${created} workspace(s) ${dryRun ? 'a atualizar' : 'atualizado(s)'}, ${present} já estavam em dia, ${failed} falha(s).`,
  )
}

main()
  .catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
