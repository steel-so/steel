# 0084 — A engrenagem do chat abre o painel completo do agente

- **Status:** Proposta
- **Data:** 2026-12-18
- **Decisores:** Tech Lead, com o membro do produto

Emenda a [0079](./0079-so-agentes-e-uma-conversa-por-agente.md) no
que ela restringe a configuração do Steel AI. A 0079 não é reescrita.

## Contexto

A 0079 deixou o agente de sistema (Steel AI) com configuração restrita: só o
avatar, em um popover aberto pela engrenagem do chat, visível apenas para
admin. Agentes comuns não tinham engrenagem no chat. O painel completo do
agente (visual, nome, cérebro, instruções, modo, memórias, habilidades,
comandos, rotinas) existia só na página do agente, e o membro não o achava a
partir do chat.

## Decisão

A engrenagem do chat existe para todo agente e abre um painel lateral que
reaproveita o mesmo componente da página do agente, sem duplicá-lo.

- Agente comum: o painel completo. Quem não pode editar vê só leitura.
- Steel AI: Visual, Cérebro (modelo e esforço) e Memórias (as do próprio
  usuário, com "Sempre usada"). Continuam fora instruções editáveis, rotinas,
  excluir, executar e testar. Editar visual e cérebro segue só para admin; as
  memórias são do próprio usuário.

## Consequências

- O membro configura o agente sem sair do chat.
- O Steel AI deixa de ser "só avatar": cérebro e memórias passam a fazer parte
  da sua configuração, o que reverte essa parte da 0079.
- Sem mudança de schema.

## Atualização

A página `/ai/agentes/[agentId]` deixa de existir como tela: ela redireciona para o chat do agente com o painel aberto (`/ai?agent=<id>&config=1`). A configuração do agente vive só nesse painel (engrenagem do chat).
