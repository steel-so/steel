# 0093 — Na resposta automática do WhatsApp, o servidor diz quem é o cliente

- **Status:** Aceita
- **Data:** 2026-12-29
- **Decisores:** Gusttavo Castro

## Contexto

Quem escreve no WhatsApp é um desconhecido, e a resposta automática age com as
permissões de um administrador. As tools foram feitas para a equipe: aceitam
qualquer contato, cliente ou registro como argumento.

## Decisão

1. **Lista fechada.** Só `act_lookup`, `act_run`, `sd_create_ticket` e
   `crm_create_lead` podem ser usadas (`src/lib/ai-actions/zap-tools.ts`). A API
   recusa outra ferramenta, e uma já salva é ignorada.
2. **O modelo diz o que o cliente quer; o servidor diz quem ele é.** Contato,
   cliente, empresa, telefone e origem saem da conversa
   (`src/lib/whatsapp/ai-reply-scope.ts`). O que o modelo mandar nesses campos é
   descartado, também na ação que espera aprovação.
3. **Chamado** aberto por aqui é incidente ou requisição, sem responsável,
   prioridade nem campos personalizados.
4. **Conectores** que declaram `contactPhone` ou `conversationId` recebem esses
   valores do servidor, para o sistema do cliente conferir quem está pedindo.

## Consequências

- Um conector que não declara `contactPhone` continua sem saber de quem é o
  pedido. O manual recomenda declarar.
- No assistente e nos agentes nada muda: lá quem pede é a equipe.
