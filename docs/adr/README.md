# Architecture Decision Records (ADR)

Registro curto das decisões de arquitetura e operação do Steel que já estão
valendo. Cada ADR responde três perguntas: **qual era o contexto**, **o que foi
decidido** e **quais as consequências** (inclusive as ruins).

## Como usar

- Um arquivo por decisão: `NNNN-slug-curto.md`, numeração sequencial, nunca
  reaproveitada.
- Copie [`template.md`](./template.md) e preencha. Meia página é o tamanho
  certo; se passar de uma página, provavelmente são duas decisões.
- ADR é **append-only**: não reescreva uma decisão antiga. Se ela mudar, crie
  um ADR novo com `Status: Aceita` e marque o antigo como
  `Substituída por NNNN`.
- Status possíveis: `Proposta`, `Aceita`, `Substituída por NNNN`, `Descontinuada`.

## Índice

| #    | Decisão                                                                 | Status | Data       |
| ---- | ----------------------------------------------------------------------- | ------ | ---------- |
| 0001 | [Trunk-based em `main` com CI como gate](./0001-trunk-based-main-ci-gate.md) | Aceita | anterior a 2026-09 |
| 0002 | [`Result` em vez de exceções entre camadas](./0002-result-type-instead-of-exceptions.md) | Aceita | anterior a 2026-09 |
| 0003 | [Versionamento CalVer](./0003-calver-versioning.md)                      | Aceita | 2026-09-18 |
| 0004 | [Coleta do status page via jobs repetíveis do worker](./0004-status-collection-worker-jobs.md) | Aceita | 2026-09-18 |
| 0005 | [Runner self-hosted no servidor de produção (por ora)](./0005-self-hosted-runner-on-prod-server.md) | Aceita | 2026-09-13 |
| 0006 | [Assistente de IA central via Claude Code em container; sem dados pessoais de clientes nos prompts](./0006-central-ai-assistant-claude-code.md) | Aceita | 2026-09-13 |
| 0007 | [IA multi-provedor (OpenAI + Anthropic) habilitada por workspace](./0007-multi-provider-ai-per-workspace.md) | Aceita (implementada); regra de custo substituída em parte por 0019 | 2026-09-18 |
| 0008 | [ServiceDesk ITIL 4 com motor configurável por workspace](./0008-servicedesk-itil-configurable-engine.md) | Aceita | 2026-09-21 |
| 0009 | [Construir a imagem num runner hospedado; deploy segue no servidor](./0009-build-image-on-hosted-runner.md) | Aceita | 2026-10-01 |
| 0010 | [PRs de vida curta quando as fatias são construídas em paralelo](./0010-short-lived-prs-for-parallel-slices.md) | Aceita | 2026-10-01 |
| 0011 | [CSP com nonce, sem `strict-dynamic`, por causa do Cache Components](./0011-csp-nonce-without-strict-dynamic.md) | Aceita | 2026-10-01 |
| 0012 | [Módulos opt-in por workspace e banco próprio por módulo](./0012-modules-opt-in-and-per-module-database.md) | Aceita | anterior a 2026-09 |
| 0013 | [RBAC por perfil (recurso × ação) com negação por padrão](./0013-rbac-profiles-deny-by-default.md) | Aceita | anterior a 2026-09 |
| 0014 | [Storage S3 na imagem Silo (fork do MinIO)](./0014-minio-replaced-by-silo-fork.md) | Aceita | 2026-10-01 |
| 0015 | [Suíte dividida em projetos e piso de cobertura de 95%](./0015-test-projects-and-coverage-floor.md) | Aceita | 2026-09-19 |
| 0016 | [Risco preditivo por heurística explicável, não por modelo treinado](./0016-predictive-risk-explainable-heuristic.md) | Aceita | 2026-10-02 |
| 0017 | [Sentry e PostHog, opcionais e inertes, sem origem nova na CSP](./0017-sentry-and-posthog-optional-and-inert.md) | Aceita | 2026-10-02 |
| 0018 | [Steel AI: modo agente com confirmação no servidor](./0018-steel-ai-agent-mode-server-confirmation.md) | Aceita | 2026-10-06 |
| 0019 | [Custo real de IA por modelo com margem da plataforma](./0019-real-ai-cost-per-model-with-platform-margin.md) | Aceita | 2026-10-06 |
| 0020 | [Steel Agents: identidade do responsável, ferramenta automática ou aprovada](./0020-steel-agents-owner-identity-and-approvals.md) | Aceita | 2026-10-06 |
| 0021 | [Steel AI: modo Autopilot executa escritas sem confirmação](./0021-steel-ai-autopilot-mode.md) | Aceita | 2026-10-07 |
| 0022 | [Steel AI: memória salva sem confirmação, com guarda e desfazer](./0022-steel-ai-memory-saved-without-confirmation.md) | Aceita | 2026-10-08 |
| 0023 | [Steel AI: modo Teste simula as escritas no servidor](./0023-steel-ai-test-mode-simulates-writes-server-side.md) | Aceita | 2026-10-08 |
| 0024 | [Integrações (Slack, GitHub, GitLab) no nível do workspace](./0024-workspace-level-integrations.md) | Aceita | 2026-10-08 |
| 0025 | [Campanha multicanal: e-mail + WhatsApp opcional, sem grafo de etapas](./0025-crm-multichannel-campaign-execution.md) | Aceita | 2026-10-09 |
| 0026 | [Steel Canvas: um motor de arrastar e soltar para e-mail e sites](./0026-steel-canvas-shared-drag-and-drop-engine.md) | Aceita | 2026-10-14 |
| 0027 | [Coedição em tempo real do Steel Canvas sobre o servidor realtime da Wiki](./0027-canvas-real-time-co-editing.md) | Aceita | 2026-10-15 |
| 0029 | [Campanhas apontam para páginas de site; a atribuição acontece no site](./0029-crm-campaigns-target-site-pages.md) | Aceita | 2026-10-15 |
| 0030 | [Conectar número Meta pelo WhatsApp Embedded Signup](./0030-whatsapp-embedded-signup.md) | Aceita | 2026-10-15 |
| 0031 | [Kit de Vendas calculado no servidor e modo TV por link com token](./0031-crm-sales-tv-kit.md) | Aceita | 2026-10-15 |
| 0032 | [Servidor MCP público sobre as ferramentas do Steel AI](./0032-public-mcp-server-over-steel-ai-tools.md) | Aceita | 2026-10-17 |
| 0033 | [Identidade de integrações: OAuth por usuário e workspace](./0033-integration-identity-oauth-per-user-and-workspace.md) | Aceita | 2026-10-17 |
| 0034 | [Steel CLI e SDK em repositório próprio](./0034-steel-cli-and-sdk.md) | Aceita | 2026-10-18 |
| 0035 | [API pública v1 e tokens pessoais](./0035-public-api-v1-and-personal-tokens.md) | Aceita | 2026-10-18 |
| 0036 | [Webhooks de saída](./0036-outbound-webhooks.md) | Aceita | 2026-10-18 |
| 0037 | [Busca unificada do Steel AI: índice híbrido (texto + pgvector)](./0037-unified-knowledge-search-hybrid-pgvector.md) | Aceita | 2026-10-18 |
| 0038 | [Réplicas do app atrás de um upstream do nginx](./0038-app-replicas-behind-nginx-upstream.md) | Aceita | 2026-10-18 |
| 0039 | [Avaliação e feedback das respostas de IA](./0039-steel-ai-feedback-and-evals.md) | Aceita | 2026-10-18 |
| 0040 | [IA proativa: alertas calculados por regra e resumo diário com números do banco](./0040-steel-ai-proactive-insights-and-daily-digest.md) | Aceita | 2026-10-18 |
| 0041 | [Proteções da IA: mascaramento de dados pessoais, prompt injection e limites da resposta automática](./0041-ai-guardrails-pii-injection-auto-reply-limits.md) | Aceita | 2026-10-18 |
| 0042 | [Modelo por tarefa e contingência automática de provedor](./0042-ai-model-per-task-and-provider-failover.md) | Aceita | 2026-10-18 |
| 0043 | [Voz no PABX, fase 1: gravação, transcrição e resumo da ligação](./0043-pabx-call-recording-transcription-and-summary.md) | Aceita | 2026-10-18 |
| 0044 | [Telefone web: ligar e atender pelo navegador, direto no PABX](./0044-pabx-webphone-in-the-browser.md) | Aceita | 2026-10-20 |
| 0045 | [Campanhas de IA agem só por ações liberadas pelo administrador](./0045-whatsapp-ai-campaigns-allowlisted-actions.md) | Aceita | 2026-10-21 |
| 0046 | [Voz no PABX, fase 2: atendente de voz com IA na URA](./0046-pabx-voice-agent-ivr-realtime.md) | Aceita | 2026-10-22 |
| 0049 | [Protocolo de atendimento no Zap: um número por ciclo de atendimento](./0049-protocolo-de-atendimento-no-zap.md) | Proposta | 2026-10-22 |
| 0047 | [Fila do WhatsApp: avisos de conversa sem atendente e distribuição automática](./0047-whatsapp-queue-alerts-and-automatic-distribution.md) | Aceita | 2026-10-22 |
| 0048 | [SLA de primeira resposta e resolução no atendimento do WhatsApp](./0048-whatsapp-sla-first-response-and-resolution.md) | Aceita | 2026-10-22 |
| 0050 | [Análise de custos do WhatsApp: razão por envio, tabela de preços por workspace e orçamento que só avisa](./0050-whatsapp-cost-analysis-meta-and-zapi.md) | Aceita; item 4 substituído em parte por 0064 (números com limite em modo bloquear) | 2026-10-22 |
| 0051 | [Identidade do contato WhatsApp: telefone ou BSUID](./0051-whatsapp-contact-identity-bsuid.md) | Aceita | 2026-10-22 |
| 0052 | [Arquivamento de conversas do WhatsApp para bancos: pacote .zip com um PDF por atendimento](./0052-whatsapp-conversation-archive-for-banks.md) | Aceita | 2026-10-27 |
| 0053 | [Registro de acessos de workspaces com IP restrito](./0053-registro-de-acessos-de-workspace-com-ip-restrito.md) | Aceita | 2026-10-27 |
| 0054 | [Newsletter dentro do CRM, enviada do domínio do próprio cliente](./0054-newsletter-no-crm-com-dominio-proprio.md) | Aceita | 2026-10-28 |
| 0055 | [Campanhas só enviam de domínio verificado ou do domínio da plataforma](./0055-remetente-verificado-nas-campanhas.md) | Aceita | 2026-10-28 |
| 0056 | [Pix na conversa atrás de uma interface de PSP, só com provedor de teste](./0056-pix-na-conversa-atras-de-uma-interface-de-psp.md) | Aceita | 2026-10-29 |
| 0057 | [Saúde do cliente e do negócio pela mesma heurística explicável do risco preditivo](./0057-saude-do-cliente-e-do-negocio-pela-mesma-heuristica-do-risco-preditivo.md) | Aceita | 2026-10-30 |
| 0058 | [Instagram, Messenger e Coexistência na caixa do zap, desligados por padrão](./0058-canais-da-meta-na-caixa-do-zap.md) | Aceita | 2026-10-30 |
| 0059 | [Um só motor de horários para o agendamento do CRM e do WhatsApp](./0059-motor-unico-de-horarios-crm-e-whatsapp.md) | Aceita | 2026-10-31 |
| 0060 | [Remoção do Instagram e do Messenger da caixa do zap](./0060-remocao-do-instagram-e-messenger-da-caixa-do-zap.md) | Aceita | 2026-10-31 |
| 0061 | [Poda de escopo do arco de novembro (Q1)](./0061-poda-de-escopo-do-arco-de-novembro.md) | Aceita | 2026-10-31 |
| 0062 | [Relatório de desempenho dos atendentes do zap, ligado por workspace pelo admin global](./0062-relatorio-de-desempenho-dos-atendentes-do-zap.md) | Aceita | 2026-11-06 |
| 0063 | [Construtor de documentos no Steel Canvas, com a proposta como um tipo de documento](./0063-construtor-de-documentos-no-steel-canvas.md) | Aceita | 2026-11-11 |
| 0064 | [Limite de gasto mensal por número do WhatsApp, com o gasto real lido da Meta](./0064-limite-de-gasto-por-numero-do-whatsapp-com-dados-da-meta.md) | Aceita | 2026-11-11 |
| 0065 | [Campanha do CRM com link opcional e conteúdo primeiro](./0065-campanha-do-crm-com-link-opcional.md) | Aceita | 2026-11-13 |
| 0066 | [Cadastro único: vínculo opcional entre CRM, ServiceDesk e WhatsApp](./0066-cadastro-unico-entre-crm-servicedesk-e-whatsapp.md) | Aceita | 2026-11-13 |
| 0067 | [Uma branch de junção e um PR único para as fatias em paralelo](./0067-branch-unica-de-juncao-para-fatias-em-paralelo.md) | Aceita | 2026-11-13 |
| 0068 | [Remover o editor antigo de landing pages e apagar as não migradas](./0068-remove-legacy-landing-pages.md) | Aceita | 2026-11-14 |
| 0069 | [Linha Z-API da plataforma, gerida no admin, para validar números de qualquer workspace](./0069-instancia-zapi-da-plataforma-para-validar-numeros.md) | Aceita | 2026-11-18 |
| 0070 | [Bloqueio das campanhas de IA por qualidade vermelha do número ou template](./0070-bloqueio-de-campanhas-de-ia-por-qualidade-do-numero.md) | Aceita | 2026-11-18 |
| 0071 | [Leitura de links de inspiração e escolha do modelo na geração de sites](./0071-leitura-de-links-de-inspiracao-e-escolha-do-modelo-na-geracao-de-sites.md) | Aceita | 2026-11-18 |
| 0072 | [Geração de sites fiel às referências: captura, blueprints e refino por renderização](./0072-geracao-de-sites-fiel-as-referencias.md) | Aceita | 2026-11-19 |
| 0073 | [Ação de botão "Enviar outro template"](./0073-botao-que-envia-outro-template.md) | Aceita | 2026-11-27 |
| 0076 | [Agentes personalizados da Steel IA estendem o SteelAgent](./0076-agentes-personalizados-da-steel-ia.md) | Proposta | 2026-12-16 |
| 0077 | [Catálogo global de segmentos e keywords do Apollo](./0077-catalogo-de-segmentos-e-keywords-do-apollo.md) | Proposta | 2026-12-16 |
| 0078 | [Campanha por conversa com duas confirmações no servidor](./0078-campanha-por-conversa.md) | Proposta | 2026-12-16 |
| 0079 | [Só agentes, e uma conversa por agente e usuário](./0079-so-agentes-e-uma-conversa-por-agente.md) | Aceita | 2026-12-17 |
| 0080 | [Perguntas com opções clicáveis no chat dos agentes](./0080-perguntas-com-opcoes-clicaveis-no-chat-dos-agentes.md) | Proposta | 2026-12-17 |
| 0081 | [Mencionar agentes com "@" no chat para acionar outro agente](./0081-mencao-de-agentes-com-arroba-no-chat.md) | Proposta | 2026-12-18 |
| 0082 | [Barra lateral do Steel AI: pastas, fixados, não lidas e faixa à direita](./0082-barra-lateral-do-steel-ai-pastas-fixados-e-nao-lidas.md) | Proposta | 2026-12-18 |
| 0083 | [Mais formas de avatar e geração de avatar por descrição](./0083-formas-de-avatar-e-geracao-por-descricao.md) | Proposta | 2026-12-18 |
| 0084 | [A engrenagem do chat abre o painel completo do agente](./0084-engrenagem-do-chat-abre-o-painel-do-agente.md) | Proposta | 2026-12-18 |
| 0085 | [Card guiado de campanha em fases](./0085-card-guiado-de-campanha-em-fases.md) | Proposta | 2026-12-18 |
| 0086 | [Uma engine de busca do Apollo para o modal e a Steel IA](./0086-uma-engine-de-busca-do-apollo.md) | Proposta | 2026-12-19 |
| 0087 | [Seletor de modo volta ao chat do Steel AI](./0087-seletor-de-modo-no-chat-do-steel-ai.md) | Proposta | 2026-12-19 |
| 0088 | [Gate em estágios, imagem única e smoke na homologação](./0088-gate-em-estagios-imagem-unica-e-smoke.md) | Proposta | 2026-12-29 |
| 0089 | [Modelos GPT-6 e raciocínio desligado nas respostas curtas](./0089-modelos-gpt-6-e-raciocinio-por-chamada.md) | Aceita | 2026-12-29 |
| 0090 | [Camada de IA sobre o AI SDK da Vercel](./0090-camada-de-ia-sobre-o-ai-sdk.md) | Aceita | 2026-12-29 |
| 0091 | [A origem do texto decide se a IA pode agir sozinha](./0091-origem-do-texto-decide-a-aprovacao.md) | Aceita | 2026-12-29 |
| 0092 | [O que a IA nunca faz sozinha](./0092-o-que-a-ia-nunca-faz-sozinha.md) | Aceita | 2026-12-29 |
| 0093 | [Na resposta automática do WhatsApp, o servidor diz quem é o cliente](./0093-ferramentas-da-resposta-automatica-do-whatsapp.md) | Aceita | 2026-12-29 |
| 0094 | [O responsável aceita o agente, e a IA pode ser somente leitura](./0094-aceite-do-responsavel-e-ia-somente-leitura.md) | Aceita | 2026-12-29 |
| 0095 | [O admin diz o que uma ferramenta MCP externa faz](./0095-o-admin-diz-o-que-uma-ferramenta-mcp-faz.md) | Aceita | 2026-12-29 |
| 0096 | [Uma execução de agente interrompida é retomada sem repetir escrita](./0096-retomada-de-execucoes-de-agentes.md) | Aceita | 2026-12-29 |
| 0097 | [Uma ferramenta de leitura da IA não grava no banco](./0097-leitura-da-ia-nao-grava.md) | Aceita | 2026-12-29 |
| 0098 | [A IA lê o banco com um usuário próprio, isolado por workspace](./0098-acesso-da-ia-ao-banco.md) | Aceita | 2026-12-29 |
| 0099 | [As leituras da IA usam o usuário restrito do banco](./0099-leituras-da-ia-pelo-usuario-restrito.md) | Aceita | 2026-12-29 |
| 0100 | [Um só loop de ferramentas para toda a IA](./0100-um-so-loop-de-ferramentas.md) | Aceita | 2026-12-29 |
| 0101 | [Parar a resposta do chat interrompe também no servidor](./0101-parar-a-resposta-do-chat.md) | Aceita | 2026-12-29 |
| 0102 | [O prompt da IA fica estável para o provedor reaproveitar](./0102-cache-de-prompt.md) | Aceita | 2026-12-29 |
| 0103 | [A IA grava com um usuário restrito do banco](./0103-escrita-da-ia-com-usuario-restrito.md) | Aceita | 2026-12-29 |
| 0104 | [Segredos e confirmação humana garantidos pelo banco](./0104-segredos-e-confirmacao-no-banco.md) | Aceita | 2026-12-29 |
| 0105 | [A busca da IA é medida e entrega trechos inteiros](./0105-busca-medida-e-trechos-inteiros.md) | Aceita | 2026-12-29 |
| 0106 | [Os áudios do WhatsApp são transcritos e guardados na mensagem](./0106-transcricao-dos-audios-do-whatsapp.md) | Aceita | 2026-12-30 |
| 0107 | [Réplicas do app ligam e desligam conforme a carga](./0107-replicas-sob-demanda.md) | Aceita | 2026-12-30 |
| 0108 | [Os áudios do ServiceDesk também são transcritos](./0108-transcricao-dos-audios-no-servicedesk.md) | Aceita | 2026-12-30 |
