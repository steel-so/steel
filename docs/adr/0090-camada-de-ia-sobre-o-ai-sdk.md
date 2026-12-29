# 0090 — Camada de IA sobre o AI SDK da Vercel

- **Status:** Aceita
- **Data:** 2026-12-29
- **Decisores:** Gusttavo Castro

## Contexto

O Steel fala com a OpenAI e com a Anthropic por dois adapters próprios, um por
SDK oficial (ADR 0007). Cada novidade dos provedores (cache de prompt,
raciocínio preservado, novos formatos de histórico) precisa ser escrita duas
vezes, e o loop dos agentes também é nosso.

## Decisão

1. Os adapters passam a usar `generateText` e `streamText` do AI SDK 7
   (`src/lib/ai/sdk-provider.ts`), por trás da mesma interface `AiProvider`.
   Proteções, failover, cota e cobrança não mudam.
2. As chamadas vão direto à OpenAI e à Anthropic. O AI Gateway da Vercel fica
   bloqueado: um modelo passado como texto é recusado.
3. As tools vão sem `execute`: o SDK só devolve a chamada, e o Steel continua
   decidindo o que roda.
4. As conversas não ficam guardadas na OpenAI (`store: false`).
5. O histórico salvo pelo SDK leva a marca `format: 'ai-sdk'`. Cada adapter só
   reenvia o formato que ele grava; o resto vai como texto e chamadas de tool.
   Por isso dá para ligar e desligar sem converter dados.
6. A troca é por provedor, em `AI_SDK_PROVIDERS`. Os adapters antigos saem
   quando os dois estiverem no SDK.
7. A busca web nativa saiu da interface: nenhuma funcionalidade usava.

## Consequências

- `ai-provider-contract.test.ts` descreve o contrato em HTTP e roda nos
  adapters antigos e nos novos.
- Quando há outro modelo para tentar, a primeira falha já troca de modelo, sem
  novas tentativas no mesmo, e a chamada que passou do tempo é cancelada.
- O pacote `openai` continua, para áudio e embeddings.
