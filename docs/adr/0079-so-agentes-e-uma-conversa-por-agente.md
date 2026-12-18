# 0079 — Só agentes, e uma conversa por agente e usuário

- **Status:** Aceita
- **Data:** 2026-12-17
- **Decisores:** Tech Lead, com o membro do produto

Relacionado a [0018](./0018-steel-ai-agent-mode-server-confirmation.md),
[0020](./0020-steel-agents-owner-identity-and-approvals.md),
[0021](./0021-steel-ai-autopilot-mode.md) e
[0076](./0076-agentes-personalizados-da-steel-ia.md). Nenhuma delas é
reescrita; esta ADR muda o modelo de conversa que a 0076 deixou com `agentId`
opcional (nulo = "Steel AI" sem agente).

## Contexto

Com os agentes personalizados (ADR 0076), o Steel AI convive com dois modelos:
o chat sem agente (`agentId` nulo) e as conversas com agente. Isso gera um caso
especial na lista "Conversar com", uma barra lateral com "Novo chat" e
"Recentes" que mistura conversas de agentes diferentes, e um compositor que
pede modo (Ask/Build/Autopilot/Teste) e modelo a cada conversa, enquanto o
agente já tem identidade e configuração próprias. O usuário não sabe se está
falando com "o Steel AI" ou com um agente.

## Decisão

**Todo chat é com um agente, e há uma única conversa por (agente, usuário).**

1. **Steel AI vira o agente de sistema padrão de cada workspace**, usado onde
   hoje `agentId = null`. Ele aparece em "Conversar com" como um agente
   normal, sem caso especial. O conceito de chat sem agente deixa de existir.
2. **Uma conversa por (agente, usuário)**, não por workspace. Abrir o agente
   abre essa conversa. "Novo chat" e a seção "Recentes" da barra lateral saem.
3. **Conversas antigas são preservadas** como histórico acessível
   (arquivadas). Nada é apagado e não há merge destrutivo de conversas.
4. **Modo e modelo são configuração do agente**, não do compositor.
   - **Modelo e esforço** ficam no topo do chat do agente (dropdown com busca,
     opção "predefinido" e esforço) e também na seção "Cérebro" das
     configurações do agente.
   - **Modo (Ask/Build/Autopilot)** vai para as configurações do agente (seção
     "Faz" ou "Regras > Permissões"). O Autopilot continua ignorado nas
     ferramentas sempre-confirmar (ADR 0021; lista em ADR 0078).
   - O chat mostra apenas um indicador do modo; "Teste" fica como atalho de
     simulação do agente.
5. **Invariantes mantidos:** isolamento multi-tenant por workspace, kill
   switch do workspace, limites de plano, confirmação no servidor (ADR 0018) e
   Autopilot nunca aplicado às ferramentas sempre-confirmar (ADR 0021; a lista
   está no ADR 0078).
6. **Campanha por conversa (ADR 0078):** o estado da campanha fica no rascunho
   da campanha (entidade própria), não na conversa; só as pendências de
   confirmação (`AiPendingAction`) ficam ligadas à conversa. O rascunho vive
   no `CrmCampaign` (DRAFT, addendum do ADR 0078), por workspace. A conversa
   única por (agente, usuário) é só o canal em que a pessoa conduz e confirma:
   trocar para uma conversa por agente não muda onde a campanha mora nem o
   fluxo dos cartões de confirmação; cartões já confirmados continuam como
   histórico.

### Barra lateral e faixa de fixados (PR próprio, item 8)

Entra em PR separado, depois da implementação das decisões 1 e 2:

- **Barra lateral esquerda** nova: busca, botão "+", agentes fixados em
  destaque, pastas colapsáveis e uma linha por agente (avatar, nome, hora,
  prévia da última mensagem e contador de não lidas). Sem "Recentes" e sem
  "Steel AI" avulso (ele é um agente como os outros).
- **Faixa direita** com os agentes fixados.
- Pasta, fixado e ordem podem exigir migração (aditiva), com OK do membro antes
  do merge, como nas demais.
- **Os mockups são só referência visual** de outro app (OpenBot). Reproduz-se
  o layout e o comportamento com os componentes e tokens do Steel, sem copiar
  código nem marca, e adaptando termos e modelos ao Steel.

### Migração futura das decisões 1 e 2 (não faz parte desta PR)

Esta PR só registra a decisão; nenhum código nem migration muda. Quando
implementada, cada migração segue estas regras:

- **Backfill idempotente** associando as conversas com `agentId` nulo ao agente
  de sistema do workspace.
- **Unicidade lógica (agente, usuário) só para conversas novas**; as legadas
  não são unificadas nem removidas.
- **Aditiva e reversível**, sem apagar coluna ou dado.
- **Exige OK do membro antes do merge** de cada migração.

## Alternativas descartadas

- **Manter o chat sem agente:** preserva o caso especial, a duplicidade de
  modelos e a dúvida do usuário sobre com quem fala.
- **Várias conversas por agente:** mantém "Novo chat" e "Recentes", dilui o
  contexto e a memória do agente e volta a misturar conversas na barra.

## Consequências

- Um só modelo mental e menos código de exceção para `agentId` nulo.
- Memória e histórico ficam coerentes por agente e usuário.
- Custo aceito: quem usa "Novo chat" para separar assuntos perde essa opção;
  o modo e o modelo deixam de ser trocados na hora, dentro da conversa.
- **Risco, conversas legadas:** o backfill precisa ser idempotente e conferido
  por workspace; um agente de sistema ausente ou duplicado não pode deixar
  conversa órfã.
- **Risco, várias conversas antigas por agente e usuário:** a unicidade vale só
  para as novas. As antigas ficam arquivadas e acessíveis, e a interface precisa
  deixar claro qual é a conversa ativa.
- **Risco, kill switch:** o agente de sistema também obedece ao kill switch do
  workspace; desligá-lo bloqueia o chat padrão, e a interface deve explicar o
  motivo em vez de mostrar uma conversa vazia.
- Revisitar se surgir demanda real por conversas paralelas com o mesmo agente.

## Implementação e reversão

Migração `20261230100000_steel_ai_one_conversation_per_agent` (aditiva e
idempotente; só vai a produção com o OK do membro do produto):

- `steel_agents.system_key` (único por workspace) marca o agente de sistema
  `steel-ai`; `ai_conversations.archived_at` marca o histórico.
- Backfill: cria o agente de sistema (id determinístico) nos workspaces com
  conversa sem agente e aponta essas conversas para ele.
- Antes do índice, arquiva (sem apagar) as conversas ativas excedentes por
  (workspace, agente, usuário), mantendo a mais recente.
- Índice único parcial `ai_conversations_active_agent_user_key` só sobre as
  conversas ativas (`archived_at` e `deleted_at` nulos, `agent_id` não nulo).

Código: `ensureSystemAgent` cria o agente sob demanda; abrir um agente é
get-or-create (violação de unicidade relê a vencedora); conversa arquivada é
somente leitura (409). A criação do agente de sistema não conta no limite do
plano. O agente de sistema só aceita mudar avatar e modelo e não é excluído.

Reversão: `rollback.sql` na pasta da migração, executado à mão em transação:
remove o índice, devolve `agent_id` nulo às conversas do agente de sistema e
zera `archived_at`. As colunas ficam (inofensivas) e nada é apagado; a
exclusão dos agentes de sistema é opcional e vem comentada. Desfazer o
arquivamento volta a permitir várias conversas por agente e usuário.

### Ajustes da revisão

- **Modelo do agente de sistema:** o `modelKey` salvo vale como configuração do
  agente e é o primeiro candidato do chat; a lista de modelos habilitados do
  workspace continua validando, e um modelo inválido cai no padrão. O seletor
  de modelo do composer grava no agente, não na conversa.
- **Lista de gerenciamento:** `GET /agents` não devolve o agente de sistema
  (`systemKey` nulo); só `?includeSystem=true` (lista "Conversar com") o
  inclui. Seletores de delegação, atribuição e menção usam a lista padrão.
- **Personalização:** avatar e modelo do Steel AI abrem pela engrenagem do
  topo do chat (só admins), com um editor restrito que envia apenas esses dois
  campos, sem nome, instruções ou gatilho.
- **Conversa vazia:** qualquer agente, inclusive o Steel AI, mostra as
  sugestões na própria conversa; `/ai` abre a conversa do Steel AI. A tela de
  boas-vindas só aparece com `?prompt=` ou `?skill=`.
- **Decisão aceita:** `ensureSystemAgent` roda no `GET` da lista com
  `includeSystem=true` (escrita na leitura), de forma idempotente e tolerante a
  corrida, para o agente existir desde a primeira visita.
- **Índice parcial:** o índice único parcial de `ai_conversations` é criado na
  migração normal, sem `CONCURRENTLY`, depois de arquivar as conversas
  excedentes. A contagem de linhas da tabela não foi verificada (sem acesso
  de leitura ao banco). Se o QA ou o deploy notar lentidão, a alternativa é um
  índice `CONCURRENTLY` em migração separada.

## Adendo (2026-12-18) — painel do agente reorganizado

Contexto: o painel de um agente personalizado tinha oito abas (Visual,
Identidade, Cérebro, Instruções, Faz, Memória, Habilidades, Rotinas). Em 360px
elas quebravam em três linhas e cobriam o título da Rotina (QA, 13-338), e o
painel lateral ainda levava a um link "Gerenciar agentes".

Decisão (só interface; sem migração, sem mudança de API):

- **Sem abas.** O painel é uma coluna de seções e telas empilhadas com seta de
  voltar; nada quebra nem se sobrepõe em 360x844 e 375x844. As abas internas de
  Rotinas (Execuções, Versões, Simulações, Configuração) rolam na horizontal.
- **Ordem:** Visual (avatar, cor, formato); Nome e Descrição, editados no lugar
  (salvam ao sair do campo); Cérebro (modelo e esforço, como já estavam); "Sabe";
  Rotinas.
- **"Sabe":** Instruções (tela própria com textarea e "Salvar"); Modo (lista
  suspensa com as opções do #331, aplicada na hora); Memórias (tela própria: busca
  "Buscar memórias", "Memória nova" e lista pela API de memórias já existente,
  filtrada pelo agente; a lista recebe grupos, então "Sempre usadas" e "Usadas
  quando relevantes" entram depois sem mexer nas linhas); Habilidades (modal que
  reaproveita o seletor de ferramentas); Comandos (as skills `/`, antes na aba
  Habilidades).
- **Ativo/Pausado** ao lado do nome: interruptor e selo "Pausado" clicável, com
  aviso (toast) a cada mudança. Respeita `canEdit` do servidor. Com a pausa de
  emergência global ligada, aparece o aviso "retome em Governança" (só gestores
  leem o estado da pausa).
- **Agente de sistema (Steel AI)** só mostra Visual e Cérebro.
- **"Gerenciar agentes"** sai da lista "Conversar com"; a rota `/ai/agentes`
  continua (e `Ajustes > Agentes` redireciona para ela).
- Links antigos `?tab=` seguem valendo: `instructions`, `memory`, `routines` abrem a
  tela correspondente e `skills` abre o modal de Habilidades.

Consequências: a troca do seletor de modelo (#342) e o agrupamento das memórias
entram nas mesmas seções sem refazer a navegação. As "Comandos" ficaram como
linha própria porque a aba antiga de Habilidades misturava dois conceitos
(skills `/` e ferramentas); renomear ou fundir fica para a revisão de produto.
