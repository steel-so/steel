/** Query values that open the agent panel of the chat (`?config=`). */
export const AGENT_CONFIG_PARAM = 'config'
export const AGENT_FROM_TEMPLATE_PARAM = 'from'

/**
 * Link to the chat of an agent with its side panel open. The agent is
 * configured only there (the gear of the chat), never on a page of its own.
 * `tab` opens a screen of the panel (`instructions`, `memories`, `skills`,
 * `routines`); anything else opens its home.
 */
export function agentConfigHref(
  slug: string,
  agentId: string,
  options: { tab?: string; fromTemplate?: boolean } = {},
): string {
  const params = new URLSearchParams({ agent: agentId })
  params.set(AGENT_CONFIG_PARAM, options.tab || '1')
  if (options.fromTemplate) params.set(AGENT_FROM_TEMPLATE_PARAM, 'template')
  return `/${slug}/ai?${params.toString()}`
}
