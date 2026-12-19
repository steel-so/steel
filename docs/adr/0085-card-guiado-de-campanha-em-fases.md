# 0085 — Card guiado de campanha em fases

- **Status:** Proposta
- **Data:** 2026-12-18
- **Decisores:** Tech Lead, com o membro do produto

Emenda a [0080](./0080-perguntas-com-opcoes-clicaveis-no-chat-dos-agentes.md)
no que ela diz sobre montar a campanha por vários cartões de escolha. A 0080
não é reescrita: os cartões de escolha seguem valendo para o resto do chat.

## Contexto

Criar campanha pelo chat encadeava cartões soltos (formato, template,
assunto, lista, nome). O modelo se perdia no meio, a conversa enchia de
cartões e, quando o modelo respondia vazio, o chat mostrava "Não consegui
gerar uma resposta agora".

## Decisão

"Criar campanha" chama uma única ferramenta, `crm_campaign_open_wizard`, e o
chat mostra UM card com cinco fases:

1. Formato: E-mail e/ou WhatsApp (WhatsApp só com Comunicação e número ativo).
2. Template do WhatsApp (pulada sem WhatsApp; o número é automático quando só
   há um).
3. Template de e-mail, com a mesma miniatura da tela de campanha, e três
   sugestões de assunto da IA do workspace, editáveis.
4. Listas de contatos, com contagem, rolagem e "mostrar mais" (sem limite de
   12 opções).
5. Resumo, com nome sugerido pela IA e editável, e o botão "Criar rascunho".

Regras:

- Cada fase é gravada no rascunho; atualizar a página reabre onde parou.
  "Nova campanha" reaproveita o rascunho recente depois de perguntar uma vez.
- Só cria RASCUNHO. Nada é enviado nem agendado; disparar continua exigindo
  `crm_campaign_propose_launch` e a confirmação na tela (ADR 0077/0078).
- Mesmas permissões de `crm_campaign_save_draft` (CRM > e-mail, por workspace).
- Remetente e base legal ficam na tela da campanha (aviso com link no resumo).
- Funciona também no modo Ask: o card só abre (leitura) e o rascunho nasce do
  clique do usuário, com o RBAC dele; o Tech Lead aceitou isso em 18/12. Um
  card guiado mais antigo vira "expirado" quando surge um mais novo.
- A ferramenta é `onDemand`: não pesa nos 5000 tokens do primeiro turno.
- Sugestões de assunto e nome: `POST /crm/email-ai/campaign-copy`, com o
  mesmo portão do assistente de e-mail (permissão, recurso e cota).

## Consequências

- Sem migração de banco; muda o schema da API (nova rota e valor
  `campaign_wizard` no card), então o OpenAPI precisa ser regenerado.
- Os cartões de escolha de campanha deixam de ser usados no fluxo guiado.
