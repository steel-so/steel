# 0078 — Campanha por conversa com duas confirmações no servidor

- **Status:** Proposta
- **Data:** 2026-12-16
- **Decisores:** dono do produto

Complementa as ADRs [0018](./0018-steel-ai-agent-mode-server-confirmation.md),
[0021](./0021-steel-ai-autopilot-mode.md) e
[0070](./0070-bloqueio-de-campanhas-de-ia-por-qualidade-do-numero.md).

## Contexto

O usuário quer pedir, em uma conversa, "prospecte clínicas em Curitiba e mande
uma campanha". Isso encadeia Apollo (buscar e importar contatos), lista,
template e disparo, com dois pontos de risco real: gastar créditos do Apollo e
enviar mensagem a terceiros (WhatsApp ou e-mail), onde a reputação do número
está em jogo (ADR 0070).

## Decisão

**O agente orquestra o fluxo Apollo → lista → template → disparo, com duas
confirmações obrigatórias no servidor:**

1. **Importar** os contatos (é aqui que se gasta crédito do Apollo).
2. **Iniciar** o disparo.

Cada uma é uma `AiPendingAction` (ADR 0018) com prévia (quantidade, custo
estimado em créditos, lista, template, canal), confirmada por humano em rota
que o modelo não alcança.

- **Nunca em Autopilot** (ADR 0021): estas duas ações ignoram o modo e sempre
  pedem confirmação, mesmo com `autopilotEnabled` ligado.
- **Sem gasto de crédito Apollo sem confirmação:** buscas por contagem (0
  crédito) rodam livres; enriquecer ou importar pede a confirmação 1.
- **Canais:** WhatsApp e e-mail liberados, com aviso de opt-in na tela de
  confirmação, descadastro obrigatório nas mensagens e respeito ao opt-out
  existente.
- **Trava de qualidade (ADR 0070):** `assertCampaignSendAllowed` continua
  sendo o portão; número ou template `RED` recusa o início e pausa a campanha.
- O serviço de domínio segue como autoridade (RBAC e módulo do usuário).

## Consequências

- Um prompt injetado pode no máximo propor importação ou disparo; ninguém
  recebe mensagem nem consome crédito sem dois cliques humanos.
- Custo aceito: dois cliques por campanha, mesmo para quem usa Autopilot.
- O aviso de opt-in é orientação, não prova de consentimento; a
  responsabilidade pela base continua do workspace.
- Revisitar se surgir pedido de confirmação única para listas pequenas ou de
  agendamento de disparo.

## Adendo (2026-12-16): implementação do PR 3b

- O rascunho da campanha fica em `CrmCampaign` com status `DRAFT`, e não em
  `AiProcedure`, que modela passos conversacionais. É a mesma tabela que o
  disparo lê; salvar o rascunho não envia nem agenda nada.
- Teto por importação como trava de segurança: 200 contatos, 1000 créditos
  (teto) e 10 páginas de busca. Acima disso a importação é recusada.
- A lista "sempre confirma" (`always-confirm.ts`) ignora o Autopilot: a
  importação só ocorre após o clique humano, em qualquer modo.
- Deduplicação da importação: antes do enriquecimento só se descartam
  pessoas já importadas do Apollo (por id do Apollo, sem crédito). Depois do
  `bulk_match` e antes de criar o lead, `CrmLeadService.intake` já evita
  duplicar por e-mail/telefone (contra leads em aberto) e conta como
  `duplicate_lead`, coberto em `crm-apollo-import-runner.service.test.ts`.
  Limitação: o e-mail só é conhecido após o enriquecimento, então o crédito
  daquela pessoa já foi gasto; o teto (novos × 9) não desconta leads de outra
  origem (cadastro manual, CSV).
- Permissão das leituras: preview, estimativa, duplicados e plano de importação exigem `leads` CREATE e também `leads` VIEW, pois expõem `alreadyImported` e as contagens de já importados; sem VIEW a recusa não devolve dados parciais.

## Adendo (2026-12-17): implementação do PR 3c (confirmação 2)

- Sem infraestrutura nova de envio: `crm_campaign_propose_launch` só propõe;
  ao confirmar, o servidor revalida e chama o `CrmCampaignService.launch`
  existente sobre o rascunho `DRAFT` (plano, opt-out/descadastro, janela e
  ritmo, link de clique/abertura e webhook do Resend, ADR 0065). Entra na
  lista "sempre confirma": ignora Autopilot no chat, MCP, Steel Agents e
  WhatsApp.
- Travas antes de propor e de novo ao confirmar: campanha em `DRAFT` sem
  pendências, número/template `RED` recusa (`assertCampaignSendAllowed`,
  ADR 0070), público alcançável maior que zero (opt-out e bloqueio já fora) e
  limite mensal de mensagens de WhatsApp da Comunicação. Campanhas de e-mail
  não têm limite de plano próprio (o teto mensal é o da newsletter), então a
  prévia mostra "sem limite aplicável".
- Idempotência: o claim `PENDING → EXECUTED` da ADR 0018 e a transição
  só-`DRAFT` do disparo impedem enviar duas vezes; se o resumo mudar entre a
  prévia e o clique, vale o fingerprint (`AI_PENDING_ACTION_CHANGED`).
- A prévia traz o aviso de opt-in (orientação, não prova de consentimento) e
  mostra só contagens; auditoria `crm_campaign`/`accept` e logs sem dados
  pessoais.
- Canais: o rascunho e o disparo aceitam WhatsApp (template Meta aprovado) e
  e-mail, com o descadastro e o link de clique do fluxo existente.
- Limite de plano: `docs/plans-review.md` só traz o limite de e-mails de
  newsletter (`newsletterEmailsPerMonth`) e o de mensagens de WhatsApp por mês.
  Campanhas de e-mail do CRM não têm limite de plano próprio, então o resumo
  mostra "Sem limite aplicável"; só o WhatsApp é checado contra o saldo mensal.
- Remetente e base legal: nenhuma tool aceita `emailFrom`, `emailLegalBasis`
  nem `whatsappLegalBasis`. Só o default do serviço (último rascunho do próprio
  workspace) os preenche; o que faltar vira pendência (`issues`) e a resposta
  diz onde completar (CRM > E-mail > Campanhas > abrir o rascunho, etapa do
  assistente indicada pelo `step`). O resumo do disparo mostra remetente e base
  legal para o humano conferir.
- Declaração da base legal: como a rota manual (`LaunchCrmCampaignSchema`,
  `confirmLegalBasis: true`), o `launch` do serviço de disparo por IA recusa
  sem a declaração e não chama o disparo. Só a execução após o clique no card
  a envia; o campo não existe no schema da tool, então o modelo nunca o passa.
  O card diz "Ao confirmar, você declara a base legal X" e a auditoria
  (`crm_campaign`/`accept`) registra `legalBasisDeclared` (quem e a base de cada
  canal ativo). Base vazia no canal ativo é pendência e bloqueia.

## Adendo (2026-12-17): Agente de Campanhas pré-pronto (PR 4)

- O "Agente de Campanhas" é um modelo do catálogo existente
  (`CHAT_AGENT_TEMPLATES`, id `campaigns`), criado com um clique no assistente
  de novo agente. Não há sistema paralelo: o modelo só preenche nome,
  descrição, instruções e a lista de tools do agente comum.
- Tools: prévia, duplicados e estimativa (leitura, automáticas), mais
  `crm_apollo_propose_import`, `crm_campaign_save_draft` e
  `crm_campaign_propose_launch`, todas em aprovação. Nenhuma tool de envio
  direto. Importar e disparar seguem na lista "sempre confirma": mesmo
  configuradas como AUTO, o runner (`effectiveToolMode`) as transforma em
  `AiPendingAction`, e só o clique humano executa (ADR 0018/0021).
- Rotina semanal: nada é agendado na criação (gatilho manual, sem cron). A
  pedido explícito, o agente chama `agent_set_routine` (modo `BOTH`) com
  `0 8 * * 1`; no código a rotina nasce **pausada** (`enabled` padrão `false`,
  o card mostra "Pausada") e a pessoa a liga na tela do agente. A confirmação
  da tool é o OK humano.
- Regra do `enabled`: a chave governa só a execução autônoma (o runner e o
  despacho agendado pulam agentes desligados) e **nunca** o chat. Mudança
  desta PR: `resolveChatAgent` deixou de recusar agente desligado; continuam
  valendo `agentAcceptsChat` e o kill switch do workspace. Antes, pausar o
  agente também pausava a conversa.
  Agente desligado também recusa execução manual e atribuição: não trabalha
  sozinho nem recebe trabalho, mas pode ser consultado no chat (Tech Lead).
- A execução agendada não recebe `crm_campaign_save_draft` nem
  `crm_campaign_propose_launch`, qualquer que seja a configuração do agente
  (`SCHEDULED_RUN_BLOCKED_TOOLS`, filtrado no runner com gatilho `SCHEDULE`):
  só prévia, duplicados, custo estimado e a proposta de importação
  (pendência). O relatório final traz contagens e custo, sem dados pessoais.
  Rascunho e disparo (2ª confirmação) ficam para a conversa, depois que a
  importação é aprovada, pois dependem da lista criada por ela e de remetente
  e base legal que só a pessoa define.
- Melhoria futura: postar o relatório da execução agendada no chat do agente
  (hoje ele fica no resumo da execução).
- Execução simultânea: o despacho agendado reivindica cada ocorrência de forma
  atômica (`claimOccurrence`) e cada execução é reivindicada uma vez
  (`QUEUED → RUNNING`); não foi criada trava nova. Auditoria e logs são os do
  serviço de agentes e do runner (`steel_agent`, `steel_agent_run`), sem PII.
- `crm_campaign_propose_launch` com id desconhecido ou fora de `DRAFT` devolve
  os rascunhos disponíveis (nome e id, no máximo 10), como a lista de listas
  do rascunho; a descrição manda usar o id de `crm_campaign_save_draft`, nunca
  o nome.

## Adendo (2026-12-21): card guiado completo e disparo pedido na conversa

Acréscimo datado: o texto aceito acima não foi alterado; a decisão não mudou.

- O card guiado (ADR 0085) passou a coletar o que faltava para o rascunho
  sair sem pendências: variáveis do template do WhatsApp (mesmas fontes do
  editor manual; botão de URL começa em `link_code`), destino do link
  (formulário, página de site ou link externo http/https, mais `utmMedium`),
  remetente do e-mail e base legal (LGPD).
- Remetente e base legal continuam decisão só do humano: quem os digita é a
  pessoa, no card (ou na tela da campanha). Nenhuma ferramenta de IA os
  preenche; `crm_campaign_save_draft` segue sem esses campos.
- Quando o usuário pede para enviar o rascunho ("podemos enviar agora?"), o
  agente chama `crm_campaign_propose_launch` com o `campaignId` da seção do
  rascunho em andamento, no mesmo turno. A ferramenta é oferecida para esse
  pedido mesmo sem palavra-chave do CRM (`wantsDraftLaunch`). Se houver
  pendências, o agente diz o que falta; ele nunca manda "confirmar na tela"
  sem ter proposto.
- O disparo não mudou: só PROPÕE, o cartão de confirmação é obrigatório em
  qualquer modo (inclusive Autopilot) e não existe ferramenta que envie direto.

## Atualização 2026-12-23 (PR #426)

O teto por importação feita por IA passa de 1000 para 10000 créditos, por
pedido do dono do produto. Os 200 contatos por importação, as 10 páginas de
busca e a confirmação na tela, em qualquer modo, continuam valendo. Com 200
contatos o pior caso real é de cerca de 1800 créditos (200 x 9, com celular).
