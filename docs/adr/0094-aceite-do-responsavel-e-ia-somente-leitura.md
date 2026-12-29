# 0094 — O responsável aceita o agente, e a IA pode ser somente leitura

- **Status:** Aceita
- **Data:** 2026-12-29
- **Decisores:** Gusttavo Castro

## Contexto

Um Steel Agent age com as permissões do responsável, que pode não ser quem o
criou nem quem o editou por último. E as permissões da pessoa valiam por inteiro
para a IA: não dava para deixar alguém editar um lead na tela sem deixar a IA
dessa pessoa editar também.

## Decisão

1. **O responsável aceita.** `steel_agents.owner_accepted_at` guarda o aceite.
   Sem ele o agente não executa, não testa, não simula, não recebe menção nem
   delegação, e uma ação dele não pode ser aprovada.
2. **O aceite cai** quando o responsável muda, ou quando alguém que não é o
   responsável nem OWNER/ADMIN muda o que o agente faz: instruções, ferramentas,
   gatilho, delegações ou o "somente leitura". Para o conteúdo versionado, cai
   quando a versão entra no ar, antes de ela rodar.
3. **O aceite vale para o que foi lido.** A tela envia o `updatedAt` do agente;
   se ele mudou, a API responde `CONFLICT`.
4. **IA somente leitura** em três lugares: na pessoa (`memberships`), no perfil
   de acesso (`profiles`) e no agente (`steel_agents`). Basta um deles. A regra
   fica em `hasToolAccess`, por onde passam o chat, os agentes, o MCP, o
   WhatsApp e a voz, e é conferida de novo na aprovação.
5. **Agente novo nasce somente leitura**, a menos que uma ferramenta de escrita
   seja escolhida. Um agente somente leitura só delega a outro igual.
6. **A regra da pessoa segue a do cargo**: OWNER e ADMIN mudam a dos membros, só o
   OWNER muda a de um ADMIN, e ninguém muda a própria.

## Consequências

- Os agentes que já existem contam como aceitos e continuam podendo escrever: a
  migração não muda o comportamento de nenhum.
- Um OWNER ou ADMIN edita o agente de outra pessoa sem pedir novo aceite: ele já
  pode fazer tudo no workspace.
- A regra do perfil é mais fraca que a da pessoa: um ADMIN pode editar perfis e
  trocar o próprio. Para limitar um ADMIN, use a regra da pessoa.
- "Somente leitura" vale para a IA. O que a pessoa faz na tela continua sendo
  decidido pelo perfil de acesso.
