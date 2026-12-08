import { prisma } from '@/src/lib/prisma'
import { provisionCrmReports } from '@/src/services/crm-report-provision.service'

/**
 * Creates the default CRM > Relatórios entries ("Campanhas" and "Desempenho
 * comercial") for the workspaces that already had the CRM enabled before the
 * hub existed. Idempotent — safe to run more than once.
 *
 *   pnpm seed:crm-reports
 */
async function main() {
  const grants = await prisma.workspaceModuleAccess.findMany({
    where: { module: 'CRM', enabled: true },
    select: { workspaceId: true },
  })

  console.log(`${grants.length} workspace(s) com o CRM habilitado.`)

  let created = 0
  let present = 0
  let failed = 0

  for (const grant of grants) {
    const result = await provisionCrmReports(grant.workspaceId)
    if (!result.ok) {
      failed += 1
      console.error(`✗ ${grant.workspaceId}: ${result.error.code}`)
      continue
    }
    if (result.value.created.length > 0) {
      created += 1
      console.log(`✓ ${grant.workspaceId}: ${result.value.created.join(', ')}`)
    } else {
      present += 1
    }
  }

  console.log(
    `Concluído: ${created} workspace(s) atualizado(s), ${present} já estavam em dia, ${failed} falha(s).`,
  )
}

main()
  .catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
