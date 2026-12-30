# Runbooks — operação do Steel

Procedimentos passo a passo para a equipe de TI operar o Steel **sem depender
do engenheiro de produto**. Cada runbook diz quando usar, o que rodar e como
confirmar que deu certo.

| Situação | Runbook |
| -------- | ------- |
| "O sistema está no ar?" / alguém reportou lentidão ou erro | [Verificar se o sistema está no ar](./health-check.md) |
| Um serviço travou, precisa reiniciar | [Reiniciar um serviço](./restart-service.md) |
| Perda de dados, banco corrompido, servidor perdido | [Restaurar um backup](./restore-backup.md) |
| Tabela nova, restore manual ou dúvida sobre o que a IA enxerga no banco | [Acesso da IA ao banco](./acesso-da-ia-ao-banco.md) |
| Cliente encerrou / pediu exclusão dos dados | [Excluir um workspace](./delete-workspace.md) |
| CI vermelho, deploy não saiu ou saiu quebrado | [CI vermelho / deploy falhou](./ci-deploy-failure.md) |
| Wiki não sincroniza / instalar o realtime no nginx | [Servidor realtime da Wiki](./realtime-wiki.md) |
| Claude/ChatGPT/Cursor não conectam ao Steel / instalar o MCP no proxy | [Proxy de borda do servidor MCP](./mcp-edge-proxy.md) |
| Um cliente de IA (MCP) abusando, errando em série ou com token vazado | [Cliente MCP com mau comportamento](./mcp-incident.md) |
| Réplicas do app: instalar o upstream do nginx, réplica `unhealthy`, PgBouncer, teste de capacidade | [Réplicas do app](./app-replicas.md) |
| Ligar a busca semântica do Steel AI (instalar o pgvector no `steel-db`) | [pgvector no Postgres](./postgres-pgvector.md) |
| Ligar a gravação, transcrição e resumo das ligações num PABX | [Gravação das ligações no PABX](./pabx-call-recording.md) |
| Liberar o telefone web (ligar e atender pelo navegador) ou instalá-lo num PABX | [Telefone web](./pabx-webphone.md) |
| Ligar o arquivamento de conversas do WhatsApp, gerar e entregar um pacote a um banco | [Arquivamento de conversas do WhatsApp](./whatsapp-archive.md) |
| Ligar o relatório de desempenho dos atendentes (tabulação) do WhatsApp para um cliente | [Relatório de atendentes do WhatsApp](./whatsapp-agent-report.md) |
| App fora do ar com "No space left on device", `steel-db` em loop, runner caiu no deploy | [Disco cheio no servidor da aplicação](./disco-cheio.md) |
| Status dos formulários (Flows) não atualiza / assinar o campo `flows` do app da Meta | [Webhook `flows` da Meta](./whatsapp-flows-webhook.md) |
| Domínio de e-mail da newsletter não verifica, deixou de verificar ou está "já cadastrado" | [Domínios de e-mail da newsletter](./sending-domains.md) |

## Referência rápida do servidor

| O quê | Onde |
| ----- | ---- |
| Diretório da aplicação | `/var/www/steel` (`docker-compose.yml` + `.env`) |
| Infra (banco, Redis, MinIO) | `docker-compose.infra.yml` (containers `steel-db`, `steel-redis`, `steel-minio`) |
| App / worker | réplicas `nextjs-app` (3000), `steel-app-2` (127.0.0.1:3001) e `steel-app-3` (127.0.0.1:3002) atrás do upstream `steel_app` do nginx (a 2 e a 3 ligam conforme a carga: `/var/www/steel/autoscale.sh status`); `steel-worker` — ver [réplicas](./app-replicas.md) |
| Rede Docker | `steel_default` |
| Status público | `https://<domínio>/status` |
| Painel das filas | `https://<domínio>/jobs` (usuário/senha `WORKBENCH_USER`/`WORKBENCH_PASS` do `.env`) |
| Painel admin (workspaces, backups, visão geral) | `https://<domínio>/admin` (conta `@stratustelecom.com.br` com admin global) — ver [painel admin](../admin-panel.md) |
| Logs centralizados | Axiom, dataset `NEXT_PUBLIC_AXIOM_DATASET` |
| Segredos | `secrets/production.enc.env` (SOPS); decriptado em `/var/www/steel/.env` a cada deploy |

> `<domínio>`: o CD publica hoje em `homologacao.stratustelecom.com.br`; o
> domínio de marca é `steel.stratustelecom.com.br`. Use o que estiver ativo.

Regras gerais:

- Nunca rode `docker compose down -v` (o `-v` **apaga os volumes**, ou seja,
  o banco e os arquivos).
- Nunca edite `/var/www/steel/.env` à mão para "consertar" algo: o próximo
  deploy sobrescreve com o conteúdo do SOPS. Mudanças de segredo vão em
  `secrets/production.enc.env`.
- Anote o que fez (horário, comando, resultado) no canal de incidentes.
