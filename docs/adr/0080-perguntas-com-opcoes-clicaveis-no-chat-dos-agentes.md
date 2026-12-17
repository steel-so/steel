# 0080 — Perguntas com opções clicáveis no chat dos agentes

- **Status:** Proposta
- **Data:** 2026-12-17
- **Decisores:** dono do produto, com o Tech Lead

Relacionado a [0018](./0018-steel-ai-agent-mode-server-confirmation.md),
[0021](./0021-steel-ai-autopilot-mode.md),
[0078](./0078-campanha-por-conversa.md) e
[0079](./0079-so-agentes-e-uma-conversa-por-agente.md). Nenhuma delas é
reescrita; esta ADR acrescenta um jeito de o agente *perguntar*, sem mudar o
jeito de *escrever*.

## Contexto

Quando o agente precisa de uma informação estruturada (canal, lista, template,
janela de envio), hoje ele pergunta em texto: pede "o ID da lista", enumera
campos para o usuário digitar ou despeja uma lista numerada. Isso é ruim por
três motivos:

- o usuário não sabe IDs e erra o que digita; o modelo ainda precisa interpretar
  a resposta livre;
- o fluxo de campanha (ADR 0078) tem várias escolhas em sequência e vira um
  questionário em texto, com ida e volta longa;
- ID digitado ou lido do texto é entrada não confiável: o modelo pode inventar
  ou trocar um ID, e um valor injetado num dado lido (nome de lista, de
  template) pode virar "instrução".

A ADR 0018 já resolveu a *escrita* (`AiPendingAction` + clique em Confirmar).
Falta resolver a *pergunta*, que não grava nada.

## Decisão

**O agente não faz perguntas estruturadas em texto.** Ele chama a ferramenta de
leitura `ask_user_choice`, e a tela mostra um cartão com opções clicáveis.

### A ferramenta

- Somente leitura: sem efeito colateral, **não cria `AiPendingAction`**, não
  é afetada pelo Autopilot (ADR 0021) e **não entra** na lista "sempre
  confirma".
- Entrada:

  ```ts
  {
    question: string
    kind: 'single' | 'multi' | 'entity' | 'confirm'
    entityType?: 'mailing_list' | 'whatsapp_template' | 'campaign_channel' | 'whatsapp_connection' | 'segment' | …
    options?: { id: string; label: string; description?: string }[]
    allowOther?: boolean
  }
  ```

- `single`: uma opção (botões/chips). `multi`: várias (caixas de seleção).
  `confirm`: sim/não de uma pergunta de conversa. `entity`: escolha de um
  registro do workspace.
- Em `entity`, **o servidor resolve as opções** a partir do `entityType`, no
  tenant (workspace) e com as permissões do usuário. O modelo não envia IDs
  nem rótulos desse tipo: ids vindos do modelo não são confiáveis. Os rótulos
  mostram nome e contagem (ex.: "Clínicas PR — 312 contatos"), nunca dado
  pessoal (LGPD).

### Relação com a ADR 0018

Escolha **não é confirmação de escrita.** Clicar numa opção só informa o
agente; qualquer escrita que venha depois continua passando por
`AiPendingAction`, prévia e Confirmar (e pelas duas confirmações da ADR 0078).
Um `confirm` não substitui nem dispensa essa confirmação; ele serve para
perguntas de conversa ("quer incluir o canal e-mail também?").

### Cartão no transcript

- O cartão é desenhado a partir do resultado persistido da mensagem `TOOL` da
  ferramenta (`AiMessage.toolName`, `content`, `raw`). Não se espera migração.
- A mensagem `TOOL` guarda em `raw` as opções oferecidas (ids e labels, as já
  resolvidas pelo servidor no caso de `entity`), mais `kind` e `entityType`. A
  resposta do usuário é revalidada no servidor contra essas opções (`single`,
  `multi` e `entity`), nunca contra ids vindos do modelo ou do cliente.
- Controles: botões/chips (`single`), caixas (`multi`), seletor com busca para
  listas e templates (`entity`) e, quando `allowOther`, a opção "Outro...".
- Ao clicar, o cartão vira uma mensagem `USER` legível ("Canal: WhatsApp"),
  com o payload estruturado (ids) em `AiMessage.raw` (Json).
- Depois de respondido, o cartão fica só leitura e mostra a escolha.
- Cartão sem resposta **expira** quando o usuário digita outra mensagem; isso
  é derivado da ordem das mensagens, sem estado novo.
- Acessível: operável por teclado, com papéis e rótulos `aria`, foco gerenciado
  e uso confortável em 375 px de largura.

### Regras de prompt

- Nunca pedir ID nem listar campos em texto.
- Uma pergunta por cartão.
- Padrões sensatos já pré-selecionados.
- Fluxo de campanha: coletar canal da campanha (WhatsApp ou e-mail; `campaign_channel`), o número de WhatsApp (`whatsapp_connection`, só se o canal for WhatsApp), listas, template e janela/intervalo com
  cartões; então chamar `crm_campaign_save_draft` e mostrar o cartão de
  campanha existente (`steel-ai-campaign-card`), em vez de perguntas em texto.

## Riscos e mitigações

- **Multi-tenant:** opções `entity` só do workspace e só do que o usuário pode
  ver; o serviço de domínio segue como autoridade.
- **Prompt injection:** rótulos vêm de dados do usuário; são renderizados como
  texto, nunca como instrução, e o resultado da escolha entra no histórico como
  resposta do usuário, não como regra do sistema. Os ids do payload da resposta
  são **revalidados no servidor** contra as opções que foram oferecidas.
- **Migração:** só seria necessária se o schema de mensagens não comportasse o
  bloco; não é esperado (`raw` é Json).
- **Custo e latência:** poucas chamadas por pergunta (uma ferramenta, uma
  resposta); o resolvedor de `entity` é uma leitura simples e paginada.

## Alternativas consideradas

- **Texto livre com parsing:** mantém o problema de IDs e ambiguidade e
  depende do modelo interpretar certo.
- **Pergunta como `AiPendingAction`:** mistura pergunta com confirmação de
  escrita, polui o registro de ações e exige Confirmar para algo que não grava.
- **Tabela dedicada de perguntas:** rejeitada, pois exigiria migração e o
  schema de mensagens já comporta o bloco.

## Consequências

- Menos digitação e menos erro; o fluxo de campanha fica em cliques.
- IDs deixam de passar pelo modelo nas perguntas `entity`.
- Custo aceito: um novo tipo de cartão no transcript, a manter com acessibilidade
  e testes, e um resolvedor por `entityType`.
- Um cartão não respondido some da interação quando o usuário segue em texto;
  o agente precisa tratar a resposta livre normalmente.
- Revisitar se surgirem tipos de entidade demais para o resolvedor ou pedido de
  perguntas com campos múltiplos num só cartão.

## Plano de entrega

Quatro PRs pequenos:

1. Esta ADR.
2. Ferramenta `ask_user_choice` e resolvedor `entity` (servidor, com
   revalidação dos ids da resposta).
3. Cartão no transcript (renderização, resposta, expiração, acessibilidade).
4. Prompt e fluxo de campanha com cartões até `crm_campaign_save_draft`.
