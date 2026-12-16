# 0076 — Agentes personalizados da Steel IA estendem o SteelAgent

- **Status:** Proposta
- **Data:** 2026-12-16
- **Decisores:** dono do produto

Complementa as ADRs [0018](./0018-steel-ai-agent-mode-server-confirmation.md),
[0020](./0020-steel-agents-owner-identity-and-approvals.md),
[0021](./0021-steel-ai-autopilot-mode.md) e
[0022](./0022-steel-ai-memory-saved-without-confirmation.md). Nenhuma delas é
reescrita.

## Contexto

Queremos que cada pessoa ou workspace tenha agentes próprios da Steel IA, com
nome, aparência, memória, habilidades e rotinas, e que se possa conversar com
eles. O `SteelAgent` já tem instruções, gatilho (cron, evento ou manual),
versões, evals, aprovação por ferramenta, delegação e MCP. Criar uma entidade
paralela duplicaria tudo isso e dividiria a governança da ADR 0020. Hoje
memória, habilidades e conversas são do workspace ou do usuário, sem escopo por
agente.

## Decisão

**Estender o `SteelAgent`; não criar entidade nova.** Um "agente
personalizado" é um `SteelAgent` com identidade, modo e escopo próprios.

- **Identidade:** `avatarConfig` (JSON) e `modelKey`.
- **Modo:** `CHAT | AUTONOMOUS | BOTH`. O padrão é `AUTONOMOUS`, para que os
  agentes atuais continuem exatamente como são.
- **Agente só de conversa** usa `triggerType = MANUAL`, valor que já existe em
  `SteelAgentTriggerType`: não há migration de enum.
- **Escopo por agente:** `agentId` opcional em `AiConversation`, `AiMemory` e
  `AiSkill`; as rotinas já pertencem ao agente. `agentId` nulo mantém o
  comportamento atual (escopo do workspace/usuário).
- **Exclusão do agente:** memórias e habilidades dele saem por soft delete
  (`deletedAt`, reversível); as conversas ficam (`agentId` vira nulo) e passam
  a aparecer no histórico do Steel IA padrão. É intencional: o usuário não perde
  o que conversou.
- **Memória por agente** usa a mesma guarda (`memory-guard`), a mesma
  deduplicação e o mesmo "Desfazer" da ADR 0022.
- **Escritas de autogestão** (o agente alterar a própria identidade, memória
  ampla, habilidades ou rotinas) passam por confirmação no servidor (ADR 0018)
  e pela governança da ADR 0020: responsável, ferramenta automática ou
  aprovada, exclusão sempre aprovada. O agente roda com as permissões do
  responsável.
- **Pendente do dono do produto:** o limite de agentes por plano ainda **não
  foi definido**. Esta ADR não fixa número; até a decisão, vale apenas o limite
  opcional de execuções por mês da ADR 0020.

## Consequências

- Reaproveita versões, evals, aprovação, delegação, MCP, cota e kill switches
  sem código novo de governança.
- Migration aditiva (colunas e `agentId` anulável): agentes e conversas
  existentes não mudam.
- Custo aceito: o `SteelAgent` fica mais largo (autônomo e conversacional);
  consultas de memória e habilidades precisam filtrar por `agentId`.
- Revisitar quando o dono definir o limite por plano, e se a delegação entre
  agentes (hoje restrita) precisar de escopo de memória compartilhada.
