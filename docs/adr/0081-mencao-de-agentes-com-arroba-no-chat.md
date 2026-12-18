# 0081 — Mencionar agentes com "@" no chat para acionar outro agente

- **Status:** Proposta
- **Data:** 2026-12-18
- **Decisores:** dono do produto, com o Tech Lead

Relacionado a [0018](./0018-steel-ai-agent-mode-server-confirmation.md),
[0020](./0020-steel-agents-owner-identity-and-approvals.md),
[0076](./0076-agentes-personalizados-da-steel-ia.md),
[0079](./0079-so-agentes-e-uma-conversa-por-agente.md) e
[0080](./0080-perguntas-com-opcoes-clicaveis-no-chat-dos-agentes.md). Nenhuma
delas é reescrita. Esta ADR reaproveita o motor de delegação entre agentes (A7:
`delegate_to_agent`, execução filha com `parentRunId` e `depth`) e a
governança (A6/A8), e só acrescenta a porta de entrada pelo chat.

## Contexto

Todo chat é com um agente (ADR 0079). Hoje, para pedir algo a outro agente, a
pessoa precisa trocar de conversa e repetir o contexto. A delegação existente
(A7) só serve a execuções de agente: o administrador configura, no agente,
uma lista fixa de destinos, e o modelo decide delegar. A ADR 0079 já prevê um
seletor de "menção" que usa a lista padrão de agentes (sem o agente de sistema).

Falta um jeito de a **pessoa** dizer, no chat, "peça ao agente X" e o servidor
cumprir isso com os mesmos limites e as mesmas travas de governança.

## Decisão

**Digitar `@` no compositor permite mencionar um agente. O agente do chat
(quem recebeu a mensagem) aciona o mencionado como uma execução filha e recebe
a resposta dele de volta para compor a sua.** A menção é uma intenção da
pessoa, validada no servidor; o modelo nunca ganha destinos que a pessoa não
citou.

### Experiência no compositor

- `@` no início do texto ou depois de espaço abre uma lista de agentes (nome,
  avatar e descrição curta), filtrada pelo que se digita. Setas navegam,
  Enter/Tab escolhem, Esc fecha. Mesmo padrão e acessibilidade do seletor de
  skills ("/"): `combobox` + `listbox`, operável por teclado, uso confortável
  em 375 px.
- A lista traz só agentes que a pessoa executa (ver "Permissão"), sem o
  agente de sistema, sem o próprio agente da conversa e sem agentes pausados
  ou que não aceitam chat.
- Escolher um agente insere `@Nome ` no texto e mostra um **chip** removível
  acima do campo (como a bandeja de anexos). O campo continua um `textarea`;
  o chip é a fonte de verdade da menção, e apagar o `@Nome` do texto remove o
  chip. No máximo **3 menções** por mensagem, sem repetir o mesmo agente.
- Na mensagem enviada, `@Nome` aparece como destaque (não clicável). O
  histórico mostra o passo da delegação ("Consultou o agente X") como os
  demais passos de ferramenta.

### Armazenamento

- O texto digitado fica em `AiMessage.content` com o `@Nome` literal (o
  modelo lê o texto normal).
- As menções validadas ficam em `AiMessage.raw` (Json) da mensagem `USER`:
  `{ mentions: [{ agentId, name }] }`. Não há migração: o `raw` já existe
  (ADR 0080 faz o mesmo para respostas de cartão).
- O corpo de `POST .../ai/conversations/:id/messages` ganha
  `mentions?: { agentId: string }[]` (máx. 3). O cliente envia só ids; o nome
  salvo vem do servidor.

### Comportamento no servidor

1. **Validação (antes de chamar o modelo).** Cada `agentId` é resolvido no
   workspace da conversa; id inexistente, de outro workspace ou fora das
   regras de permissão derruba a mensagem inteira com erro claro (nada é
   salvo, nenhum modelo é chamado). Duplicados são fundidos.
2. **Ferramenta de menção.** O turno ganha uma ferramenta de leitura
   `ask_agent` com `{ agentId, task }`, em que `agentId` é um *enum* limitado
   aos agentes mencionados nessa mensagem. O prompt do turno diz ao agente que
   a pessoa mencionou esses agentes e que deve acioná-los com uma tarefa
   completa (o outro agente não vê a conversa). Sem menção, a ferramenta não
   existe. A delegação por configuração (`delegate_to_agent`) segue como está
   e não é ampliada pela menção.
3. **Execução filha.** `ask_agent` cria uma `SteelAgentRun` (`MANUAL`,
   `startedById` = a pessoa, `parentRunId`/`depth` conforme abaixo, `isTest`
   quando o chat está em Teste) e a executa inline pelo mesmo caminho da
   delegação A7, devolvendo ao agente do chat o resumo (cortado em 4.000
   caracteres) como resultado da ferramenta. O agente do chat escreve a
   resposta final à pessoa.
4. **Identidade e permissões (interseção).** O agente mencionado usa as
   ferramentas dele, mas as permissões efetivas da execução filha são a
   **interseção** entre a pessoa que mencionou e o responsável do agente
   (ADR 0020): uma ferramenta só é oferecida se **os dois** a podem usar
   (módulo e RBAC), e a pessoa é avaliada no modo do chat de onde mencionou
   (em Explorar nenhuma escrita é oferecida). A menção nunca empresta ao
   agente o que a pessoa não tem, nem a pessoa ganha o que só o responsável
   tem. A marca `principal` (modo do chat) viaja no `triggerPayload`, também
   para as delegações abaixo da menção. Se a pessoa deixa de ser membro, a
   execução é pulada.
5. **Política de aprovação (a mais restritiva).** Uma escrita que o agente
   roda sozinha (AUTO) só segue assim se a pessoa também a liberaria: em chat
   Explorar/Build/Teste toda escrita vai para aprovação; em Autopilot vale o
   AUTO do agente, desde que o perfil da pessoa **e** o do responsável o
   permitam na política do workspace (A8). Exclusões e ferramentas "sempre
   confirmar" seguem como já eram. A aprovação **pede a quem mencionou**: essa
   pessoa pode decidir a ação da própria menção (além do responsável e de quem
   gerencia agentes) e, ao aprovar, a ferramenta é conferida de novo contra as
   permissões dela e as do responsável. O retorno da menção informa que há
   ações aguardando aprovação humana.

### Limites

| Limite | Valor | Observação |
| --- | --- | --- |
| Profundidade | **2** | Chat (nível 0) → mencionado (1) → seu destino configurado (2). O nível 2 não delega mais. O teto vale para cadeias que nascem em menção; o limite 3 das execuções comuns não muda. |
| Ciclo | proibido | Um agente já presente na cadeia (incluindo o agente do chat) não pode ser chamado de novo. A cadeia é lida pelo `parentRunId`; a execução filha de uma menção guarda o agente do chat em `triggerPayload.delegatedBy`, que `runChain` passa a considerar como raiz. |
| Menções por mensagem | 3 | E no máximo 3 execuções filhas por turno. |
| Orçamento da cadeia | **200 mil tokens** (entrada + saída) somados, por turno, contando só as execuções filhas das menções e os seus descendentes (os tokens do próprio turno do chat seguem a cota de IA já existente) | Constante em código, sem coluna nova. Antes de cada execução filha, o servidor desconta o já gasto; cada filha recebe o saldo restante e encerra com o que tem ao esgotá-lo (regra de guarda no runner). Esgotado, `ask_agent` recusa com mensagem. O teto **pode ser ultrapassado em até uma resposta do modelo**: a checagem ocorre entre as rodadas, e uma rodada em andamento não é interrompida. |
| Tempo | **60 s** por menção (execução filha e descendentes); rota com `maxDuration = 300` | A filha roda inline na requisição de streaming. O prazo (`deadlineAt`, epoch ms em `triggerPayload`, repassado aos descendentes) funciona como o orçamento: ao vencer, o runner força a resposta final com o que tem, sem novas ferramentas. Uma chamada ao modelo em andamento não é cancelada, então o limite é aproximado. 3 menções × 60 s mais o turno do chat cabem nos 300 s da rota. |
| Cota e custo | existentes | Cada execução filha passa pelo `AiUsageService.prepare` (cota mensal do workspace) e conta no `monthlyRunCap` do agente-alvo. O custo da filha entra no custo da execução e no uso do workspace; nada de orçamento paralelo. |

### Permissão e governança

- **A pessoa** precisa ser membro com permissão de ver `steel-agents` (a
  mesma da lista "Conversar com") e o agente-alvo precisa estar no mesmo
  workspace, aceitar chat, **estar ativo** e ter responsável **ainda membro do
  workspace**. A checagem ocorre no envio: se o responsável saiu, a menção é
  recusada com mensagem em português ("O responsável pelo agente … não é mais
  membro do workspace"). O `preflight` do runner mantém o mesmo salto
  (`SKIPPED`) caso a saída aconteça depois do envio.
- **Quem pode mencionar (mesma regra do "Executar"):** só agentes que a
  pessoa **executa manualmente**: ela é a responsável pelo agente ou gerencia
  agentes (`canRunSteelAgent`, helper compartilhado com o botão "Executar" e
  a simulação; o botão na tela usa a mesma regra). O autocomplete lista apenas
  esses agentes e o servidor recusa os demais com **403** e mensagem em
  português. A execução filha usa a interseção (pessoa ∩ responsável) e a
  aprovação segue quem mencionou. Abrir a menção a qualquer membro depende de
  levar a identidade de quem mencionou ao contexto das ferramentas
  (acompanhamento planejado, ver "Riscos conhecidos").
- **Agente pausado** (`enabled = false`): não aparece no autocomplete e a
  menção é recusada. Aqui a pausa vale também para a menção, mesmo que o chat
  direto com o agente ignore o interruptor.
- **Parada de emergência** (kill switch do workspace, A6), cota de IA esgotada,
  modo agente desligado (quando o alvo tem escritas) e workspace suspenso: o
  `preflight` do runner já os verifica a cada execução filha e a menção herda
  a recusa sem exceção.
- **Quem chama** (o agente do chat) já é um agente que a pessoa pode usar; não
  há lista de permissão por agente. A configuração do agente do chat não
  restringe a quem ele pode mencionar, pois a escolha é da pessoa.
- **Auditoria:** cada menção grava a execução filha (passos, status, tokens e
  custo, já exibidos na tela de execuções) e um evento `auditMutation`
  (`steel_agent_run`, ação `start`, `via: 'mention'`) com **somente ids e números**:
  workspace, conversa, agente do chat, agente-alvo, execução filha, nível,
  status e tokens. Texto da mensagem, da tarefa ou do resumo nunca vai para
  log ou auditoria (LGPD). A recusa por limite ou governança também é
  registrada, com o motivo (código), sem conteúdo.

### Falhas

- A falha do alvo (recusa, erro, cota, pausa, orçamento) **não derruba o
  turno**: `ask_agent` devolve ao agente do chat um erro curto em português e
  ele explica à pessoa o que não foi possível, seguindo sem o alvo.
- Execução filha que termina aguardando aprovação conta como sucesso parcial,
  com o aviso de que nada foi executado ainda.
- Falha de validação da menção (antes do modelo) devolve erro HTTP e o
  compositor mantém o texto e os chips.
- Tempo: vale o limite de rodadas de cada agente; não há timeout novo. O
  turno pode demorar mais, e o indicador de ferramenta em andamento aparece
  como nos demais passos.

## Fora do escopo

- Mencionar pessoas, páginas, registros do CRM ou arquivos (só agentes).
- Menção em execuções autônomas, WhatsApp, voz ou MCP (só o chat do Steel AI).
- Permitir que o modelo mencione agentes por conta própria, sem a pessoa
  citar; isso continua sendo a delegação configurada (A7).
- Resposta em paralelo de vários agentes na tela, conversa em grupo entre
  agentes, e interromper uma execução filha em andamento.
- Orçamento configurável por workspace ou por agente (constante em código nesta
  fase) e novos campos de cota.
- Editar uma mensagem já enviada para alterar suas menções.

## Alternativas descartadas

- **Abrir a conversa com o agente mencionado e copiar o contexto:** quebra a
  regra de uma conversa por agente e usuário (ADR 0079).
- **Deixar o modelo escolher o destino entre todos os agentes:** amplia a
  superfície de injeção de prompt; a menção da pessoa é o que autoriza.
- **Rodar o alvo só com as permissões da pessoa ou só com as do responsável:**
  o primeiro quebra a identidade do agente (ADR 0020); o segundo permite
  escalada de privilégio (a pessoa usaria, via agente, o que não pode). Vale a
  interseção.

## Riscos conhecidos

- **Checagens por registro ainda valem para o responsável.** A interseção de
  permissões cobre o filtro de ferramentas (módulo e RBAC) e a aprovação. Dentro
  dos serviços de domínio (por exemplo, a visibilidade de um chamado), o
  `ctx.actorId` continua sendo o responsável pelo agente. A lacuna de **leitura**
  (alcançar um registro que só o responsável enxerga) está **fechada neste
  lançamento pela restrição**: só mencionam quem é o responsável (que já vê o
  que o agente vê) ou quem gerencia agentes (a mesma pessoa que já pode
  executá-lo manualmente). Escritas passam por aprovação de quem mencionou
  (exceto em Autopiloto) e a aprovação reconfere as duas permissões.
- **Acompanhamento planejado:** levar a identidade da pessoa ao contexto das
  ferramentas e reavaliar a visibilidade por registro com ela (interseção também
  no nível do registro). Só então a menção pode ser aberta a qualquer membro
  com `VIEW`. A issue de acompanhamento é aberta pelo time (fora deste PR).
- **Caixa de aprovações:** a ação pendente de uma execução por menção aparece na
  caixa e gera notificação para quem mencionou (`startedById`), além do
  responsável e dos gestores; quem não tem relação com a execução não a vê.

## Consequências

- A pessoa aciona especialistas sem trocar de conversa; o encadeamento reaproveita
  motor, auditoria e travas já testados.
- Custo aceito: um turno com menção custa mais (execuções filhas) e demora mais;
  o teto de 200 mil tokens e as 3 menções limitam o pior caso.
- A mudança no corpo da mensagem altera o OpenAPI (`mentions`); a regeneração
  fica com o Tech Lead. Não há migração nem alteração de schema Prisma.
- `runChain` passa a considerar o agente do chat como raiz da cadeia: o teste
  de ciclo cobre esse caso.
- Revisitar o valor do orçamento e a profundidade 2 com o uso real, e se surgir
  demanda por orçamento configurável.

## Plano de entrega

Commits pequenos, em um PR:

1. Esta ADR.
2. Schema e validação das menções (servidor), com `raw` e testes.
3. Constantes e funções puras de limites (profundidade, ciclo, orçamento).
4. Ferramenta `ask_agent` e execução filha, com permissão, auditoria e testes.
5. Compositor: autocomplete de "@", chip e envio de `mentions`, com teste de
   componente.
