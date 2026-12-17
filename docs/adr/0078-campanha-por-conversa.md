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
