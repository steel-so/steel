# 0089 — Modelos GPT-6 e raciocínio desligado nas respostas curtas

- **Status:** Aceita
- **Data:** 2026-12-29
- **Decisores:** Gusttavo Castro

## Contexto

A OpenAI desligou `gpt-5` e `gpt-5-mini` em 11/12/2026 e desliga `gpt-4o-mini`
e `gpt-4.1-mini` em 14/01/2027. Eram todos os modelos OpenAI do catálogo, e o
`gpt-4o-mini` era o padrão de todas as funcionalidades.

Os substitutos raciocinam por padrão, e o provedor conta esse raciocínio dentro
do limite de saída. Num teste real com limite de 60 tokens, o `gpt-6-luna`
gastou 57 raciocinando e 19 sem raciocinar. Eles também cobram a gravação no
cache de prompt, que fazem sozinhos a partir de 1.024 tokens.

## Decisão

1. O catálogo OpenAI passa a ser `gpt-6-luna`, `gpt-6.1-terra` e `gpt-6.2-sol`.
2. O padrão deixa de ser um modelo só e passa a ser um por classe de tarefa
   (`DEFAULT_AI_TASK_MODELS`, complementa a ADR 0042): Luna para classificação
   e atendimento, Terra para assistente e agentes.
3. Chamada com limite de saída de até 4.000 tokens e sem esforço pedido roda
   **sem raciocínio**. Se o modelo não permite desligar (Sol), usa esforço
   baixo e ganha 2.000 tokens de reserva. A regra vale para OpenAI e Claude e
   fica em `aiReasoningPlan`.
4. O custo (ADR 0019) passa a incluir a gravação no cache.
5. Uma migração troca as escolhas salvas. O histórico de chamadas mantém o
   modelo que respondeu.

## Consequências

- Quem chama a IA não precisa saber se o modelo raciocina.
- Assistente e agentes ficam mais caros por token: US$ 1,00/5,00 por milhão no
  Terra, contra US$ 0,15/0,60 no `gpt-4o-mini`. Atendimento e classificação
  ficam mais baratos (US$ 0,10/0,50).
- Preço dobrado acima de 272 mil tokens de entrada não é tratado: nenhuma
  chamada do Steel chega perto.
- Os Claude 5.5 e 5.6 ficam para a troca dos adapters pelo AI SDK, porque
  recusam mudanças no histórico que o Steel faz hoje.
