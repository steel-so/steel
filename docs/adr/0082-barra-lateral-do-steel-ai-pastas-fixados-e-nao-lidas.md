# 0082 — Barra lateral do Steel AI: pastas, fixados, não lidas e faixa à direita

- **Status:** Proposta
- **Data:** 2026-12-18
- **Decisores:** Tech Lead, com o membro do produto

Detalha o item 8 da [0079](./0079-so-agentes-e-uma-conversa-por-agente.md)
(barra lateral e faixa de fixados). Nenhuma ADR anterior é reescrita. A
migração proposta está também em
[`proposals/0082-sidebar-folders-migration.md`](./proposals/0082-sidebar-folders-migration.md)
e **não foi adicionada ao `prisma/migrations`**: espera o OK do membro.

## Contexto

Depois da 0079 a barra lateral lista um agente por linha (`SteelAiAgentsNav`),
cada um com uma única conversa ativa por (agente, usuário) e o histórico
arquivado num popover. Faltam organização (pastas), fixados em destaque,
indicação de mensagens novas e acesso rápido aos fixados.

Já existe `ai_conversations.pinned_at` (usado em `PATCH` com `pinned` e na
ordenação da listagem) e `ai_messages(conversation_id, created_at)` é
indexado. Não existe pasta, ordem manual nem marcador de leitura. A listagem
atual (`GET /ai/conversations`) filtra por um agente por vez.

Como há uma conversa ativa por (agente, usuário), **fixar, pôr em pasta e
contar não lidas na conversa ativa equivale a fazê-lo no agente, para aquele
usuário**. Tudo aqui é preferência privada do usuário.

## Decisão

### Pastas

- Pasta é **do usuário** (por workspace): `(workspace_id, user_id)`; ninguém
  mais as vê, nem admins. Guardam as conversas ativas (uma linha por agente).
- **Profundidade máxima 2** (pasta e subpasta), validada no serviço e na
  interface; no máximo 50 pastas por usuário e workspace; nome de 1 a 60
  caracteres, sem exigir unicidade.
- Uma conversa está em no máximo uma pasta (`folder_id`); sem pasta, fica na
  raiz. Excluir pasta é lógico (`deleted_at`) e devolve as conversas à raiz;
  nenhuma conversa é apagada. Subpastas são excluídas junto.
- **Ordem:** `position` inteiro com folga (passos de 1024) para pastas
  irmãs e `sort_order` para conversas dentro da pasta ou da raiz. Reordenar é
  `PATCH` de uma linha; se a folga acabar, o serviço renumera os irmãos.
  Empates desempatam por `created_at`. Reordenação por arrastar tem
  alternativa por teclado (mover para cima e para baixo).
- `collapsed` guarda se a pasta está recolhida (preferência do usuário).

### Fixados

- Fixar usa o `pinned_at` já existente (a faixa e a seção "Fixados" da barra
  leem dele); `pinned_position` ordena os fixados manualmente (nulo = por
  `pinned_at` desc). Um agente fixado aparece na seção "Fixados" e na faixa,
  e **não** é repetido na pasta onde estiver; ao desafixar, volta à pasta.
- Sem limite rígido de fixados; a faixa rola.

### Não lidas

- **Marcador por usuário e conversa:** `ai_conversations.last_read_at`
  (a conversa já é de um só usuário, então basta uma coluna).
- **Cálculo:** `unread = count(ai_messages)` da conversa com
  `role = ASSISTANT` e `created_at > last_read_at`. Mensagens do usuário,
  de ferramenta e de sistema não contam. Contagem exibida limitada a `99+`.
- `last_read_at` **nulo = sem rastreio = lida** (conversas anteriores à
  migração e as criadas pelo código N-1 não aparecem como não lidas; sem
  backfill). O código novo grava `now()` ao criar a conversa.
- **Quando marca como lida:** `POST /ai/conversations/{id}/read` quando a
  conversa está aberta e visível (aba em foco) e ao fim de cada turno
  recebido com ela aberta. Nunca por listar a barra.
- Alternativa descartada: comparar só a "última mensagem" com `updated_at`
  (não diz quantas, nem quem escreveu, e `updated_at` muda por renomear/fixar).
- Respostas assíncronas (execuções de agente que escrevem na conversa)
  contam como não lidas, pois são `ASSISTANT` posteriores a `last_read_at`.

### Faixa fixa à direita

- Contém **só os agentes fixados** do usuário: avatar, indicador de não lidas
  (contagem ou ponto) e tooltip com o nome. Clicar abre a conversa; o agente
  em foco fica marcado (`aria-current`).
- **Recolhida (padrão, 56 px):** só avatares e indicadores. **Expandida
  (240 px):** avatar, nome, prévia e contador. Alternância por botão com
  `aria-expanded`; a escolha é guardada no navegador (`localStorage`) por
  usuário. Fica à direita do conteúdo do chat, de altura total, sem cobrir o
  compositor.
- **Mobile (375x844):** a faixa **não é exibida** (a barra esquerda já é um
  painel deslizante). Em vez dela, "Fixados" é a primeira seção do painel da
  barra, e os não lidos aparecem nas linhas. Alvos de toque de pelo menos
  44 px e sem rolagem horizontal; a conversa continua ocupando a largura toda.
- Sem fixados, a faixa não é desenhada (sem trilho vazio).

### Barra esquerda

Busca, "+" (novo agente), seção "Fixados", pastas colapsáveis e as demais
linhas na raiz. Cada linha: avatar, nome, hora, prévia da última mensagem e
contador de não lidas (0079). O mockup é só referência visual.

### Permissões e isolamento

- Toda rota exige sessão e vínculo com o workspace e filtra por
  `(workspaceId, userId)`; id de pasta ou conversa de outro usuário ou
  workspace responde 404 (sem vazar existência).
- Mover conversa para pasta valida que a pasta é do mesmo usuário e workspace.
- Conversa arquivada (histórico) não entra em pastas, fixados nem contagem.
- Kill switch e limites do plano não mudam: organizar a barra não chama o
  modelo e não consome cota. Sem dados pessoais nos logs (só ids).

### Modelo de dados

Tabela nova `ai_conversation_folders` (`id`, `workspace_id`, `user_id`,
`parent_id`, `name`, `position`, `collapsed`, `created_at`, `updated_at`,
`deleted_at`) e quatro colunas em `ai_conversations`: `folder_id` (FK,
`SET NULL`), `sort_order` (default 0), `pinned_position` (nulo) e
`last_read_at` (nulo). Índices por `(workspace_id, user_id, deleted_at,
position)` nas pastas e `(workspace_id, user_id, folder_id)` nas conversas.
SQL completo e reversão em
[`proposals/0082-sidebar-folders-migration.md`](./proposals/0082-sidebar-folders-migration.md).

### API (proposta)

- `GET /workspaces/{id}/ai/sidebar`: uma resposta com pastas, e por agente
  chat do usuário: `conversationId`, `pinnedAt`, `pinnedPosition`,
  `folderId`, `sortOrder`, `unreadCount`, `lastMessagePreview`,
  `lastMessageAt`. Evita uma requisição por agente (a listagem atual é por
  agente). O `unreadCount` vem de um `groupBy` em `ai_messages`.
- `POST|PATCH|DELETE /ai/folders[/{folderId}]` e `PATCH /ai/folders/order`.
- `PATCH /ai/conversations/{id}` ganha `folderId`, `sortOrder` e
  `pinnedPosition`; `POST /ai/conversations/{id}/read`.
- Schemas no OpenAPI (`src/openapi/schemas/steel-ai.ts`) e DTOs no mesmo
  commit das rotas.

### Migração

Aditiva, idempotente e compatível com N-1 (o código anterior ignora tabela e
colunas novas; `ai_conversations` continua válida para ele). Sem backfill.
Reversão em `rollback.sql`: passo seguro que só solta FK e índice, e passo
destrutivo opcional (comentado) que remove as colunas e a tabela, perdendo só
preferência de barra. **Exige OK do membro antes do merge.**

### Entrega em partes

1. Esta ADR e a proposta de migração.
2. Sem migração: faixa de fixados e seção "Fixados" lendo `pinned_at`
   existente (componentes e testes).
3. Com a migração aprovada: pastas, ordem, `last_read_at`, `GET /ai/sidebar`
   e contadores.

## Alternativas descartadas

- **Pasta por workspace/compartilhada:** conversa é privada; vazaria
  organização e nomes.
- **Tabela separada de preferências por (usuário, agente):** permitiria
  pasta para agente sem conversa, mas duplica o `pinned_at` já existente e
  exige sincronizar com a conversa única da 0079.
- **Não lidas só no navegador (`localStorage`):** não acompanha o usuário
  entre dispositivos e não vê respostas assíncronas.
- **Profundidade ilimitada:** complica a interface em 375 px e a validação
  sem demanda real.

## Consequências

- Um agente ainda sem conversa só entra em pasta ou fixados depois de aberto
  (a ação de organizar cria a conversa por get-or-create, como em 0079).
- Fixados vêm de uma coluna já em produção, então a faixa não depende da
  migração; pastas e não lidas dependem.
- Custo: `groupBy` de mensagens por abertura da barra; o índice
  `(conversation_id, created_at)` cobre, e o resultado é cacheado no cliente
  e invalidado a cada turno. Revisitar se a contagem pesar.
- Risco: dois dispositivos abertos marcam como lida um ao outro; aceito.
- Risco: `last_read_at` nulo esconde não lidas de conversas antigas; aceito
  para evitar backfill e falso alarme na implantação.
- Revisitar o limite de profundidade e de pastas com uso real.
