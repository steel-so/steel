const MODEL_REFUSED_ERROR =
  'O provedor recusou o modelo escolhido (acesso ou chave). Troque o modelo e tente de novo; um administrador pode conferir a chave em Ajustes > Steel IA.'

const REFUSAL_TEXT =
  /must be verified|api key|authentication|model.*(not found|does not exist)|not have access/i

/**
 * The text of a provider failure. A refusal tied to the model or key (401,
 * 403, 404, "organization must be verified") says so, so the person can pick
 * another model; anything else keeps the generic outage text. Never echoes
 * the provider message.
 */
export function providerFailureMessage(
  cause: unknown,
  generic: string,
): string {
  const status = (cause as { status?: unknown } | null)?.status
  const text = cause instanceof Error ? cause.message : ''
  const refused =
    status === 401 ||
    status === 403 ||
    status === 404 ||
    REFUSAL_TEXT.test(text)
  return refused ? MODEL_REFUSED_ERROR : generic
}
