import { aiToolNotAllowed } from '@/src/errors/app-error'
import { runReadOnly } from '@/src/lib/db-scope'
import { err } from '@/src/lib/result'
import type { AiToolContext, AnySteelAiTool } from './types'

type Preview = NonNullable<AnySteelAiTool['preview']>

/**
 * What a write would do. It only looks things up, so it runs under the rules
 * of a read tool (ADR 0097), whatever service it goes through.
 */
export function previewTool(
  tool: Pick<AnySteelAiTool, 'name' | 'preview'>,
  ctx: AiToolContext,
  args: Parameters<Preview>[1],
): ReturnType<Preview> {
  return runReadOnly(
    {
      label: `${tool.name} (preview)`,
      workspaceId: ctx.workspaceId,
      userId: ctx.actorId,
    },
    async () => (await tool.preview?.(ctx, args)) ?? err(aiToolNotAllowed()),
  )
}
