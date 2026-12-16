import { prisma } from '@/src/lib/prisma'
import { ApolloSegmentSeedService } from '@/src/services/apollo-segment-seed.service'

/**
 * Cria os segmentos candidatos do catálogo da Apollo, INATIVOS (pendentes de
 * revisão do membro), com as palavras-chave de origem SEED. Idempotente:
 * nunca sobrescreve o que já existe. Ativar um segmento é feito no admin.
 *
 *   pnpm seed:apollo-segments
 */
async function main() {
  const result = await ApolloSegmentSeedService.seed()
  if (!result.ok) {
    console.error(`✗ ${result.error.code}: ${result.error.message}`)
    process.exitCode = 1
    return
  }
  console.log(
    `✓ ${result.value.segments} segmento(s), ` +
      `${result.value.keywordsCreated} palavra(s)-chave nova(s). ` +
      'Segmentos novos ficam inativos até a revisão.',
  )
}

main()
  .catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
