# Documentos — CRM > Documentos

Decisão de arquitetura: [ADR 0063](../adr/0063-construtor-de-documentos-no-steel-canvas.md).
Motor: [Steel Canvas](../canvas/README.md).

Construtor de documentos (propostas, contratos, orçamentos, apresentações,
termos, relatórios) sobre o Steel Canvas, com link público rastreado, aceite,
campos, tabela de preços, PDF e montagem por IA a partir de PDF ou de um
pedido em texto. A proposta é um tipo de documento.

## Peças

| Onde | O quê |
|---|---|
| `prisma/schema.prisma` (`// documents`) | `Document`, `DocumentVersion`, `DocumentRecipient`, `DocumentResponse`, `DocumentSession`, `DocumentSectionStat`, `DocumentEvent`, `DocumentExport`, `DocumentImport` |
| `src/schemas/document.schema.ts` | Contrato Zod: criar, editar, salvar conteúdo, listar, enviar, destinatários, aceitar/recusar/enviar campos, sinal de leitura, exportação e importação |
| `src/errors/codes.ts` (`DOCUMENT_*`) | Erros do domínio |
| `src/lib/canvas-document/` | Catálogo `document`: constantes, contexto de render, componentes, inspetor, render (editor, público e impressão), seções, preços, campos, rastreador |
| `src/services/document*.service.ts` | Regras: documento, modelo, versão, envio, link público, analytics, exportação, importação |
| `app/(private)/[workspace-slug]/crm/documents/` | Lista (Documentos e Modelos), editor e página do documento |
| `app/(public)/d/[token]/` | Link público |
| `app/api/workspaces/[id]/crm/documents/**` | API autenticada |
| `app/api/documents/[token]/**` | API do link público (sem sessão, com limite por IP) |
| Worker | `documents-analytics` (flush do buffer de leitura), `documents-pdf` (Chromium), `documents-ai` (importação), `documents-expiry` (validade) e `documents-legacy-import` (migração das propostas) |

## Catálogo `document`

- Raiz `document`; filhos diretos são `section` — a **seção** é a unidade do
  analytics, do sumário e das quebras de página. O nome da seção vem do nome
  da camada, senão do primeiro título, senão "Seção N" (`documentSections`).
- Conteúdo: `container`, `columns`/`column`, `heading`, `text`, `list`,
  `quote`, `callout`, `table`, `button`, `divider`, `spacer`, `page-break`,
  `image`, `icon`, `video`, `gallery`, `accordion`, `stats`, `testimonials`,
  `logos`, `toc`, `contact-card`.
- Funcionais: `accept`, `pricing-table`, `payment`, `attachments`, `validity`,
  `meeting`.
- Campos: `field-text`, `field-textarea`, `field-email`, `field-phone`,
  `field-number`, `field-date`, `field-select`, `field-checkbox`, `field-cpf`,
  `field-cnpj`. As respostas são indexadas pelo id do nó.
- **Modos de render** (`DocumentRenderContext.mode`): `editor` (visual),
  `public` (os funcionais leem e escrevem o `DocumentRuntime` do link) e
  `print` (HTML estático para o PDF, sem scripts).
- **Layouts** (`settings.layout`): `web` (rolagem contínua, responsivo) e
  `paged` (folhas A4 ou Carta, retrato ou paisagem, com quebras).
- **Variáveis**: `{{contato.nome}}` e as demais de `DOCUMENT_VARIABLES`,
  resolvidas por destinatário no link e no PDF; o editor mostra exemplos.

### Contrato com o rastreador

O render público e o de impressão põem atributos no elemento mais externo:

| Atributo | Onde |
|---|---|
| `data-doc-section="<id>"` e `data-doc-section-name` | Cada `section` |
| `data-doc-track="link"` / `"video"` / `"attachment"` | Links, vídeos e anexos |
| `data-doc-end` | Marcador do fim do documento |

## Editor: mídia e checklist de envio

- Aba **Mídia** (`app/_components/documents/editor/document-media-tab.tsx`,
  `extraTabs` do editor): `MediaLibrary` sobre o `mediaProvider` dos
  documentos (busca, envio, soltar, excluir com confirmação) mais o texto
  alternativo da imagem selecionada (`ImageAltField`: alt ou
  `decorative`). O bloco `image` usa o controle `kind: 'image'` (enviar,
  "Escolher da biblioteca", endereço, alt) em vez do campo de URL.
- Soltar ou colar uma imagem no canvas coloca a imagem (`placeImageUrl`).
- Redimensionar: imagem e divisor (largura em %) e espaço (altura em px)
  declaram `resizable` no catálogo; ver `docs/canvas/README.md`.
- O diálogo "Enviar" mostra `documentChecklist`
  (`src/lib/canvas-document/checklist.ts`): **erros** (`PRICING_EMPTY`,
  `FIELD_LABEL_EMPTY`) desativam "Enviar"; **avisos** (`IMAGE_ALT_MISSING`,
  `LINK_EMPTY`, `HEADING_EMPTY`, `TEXT_EMPTY`, `VIDEO_URL_EMPTY`) só
  recomendam.
- O salvamento é o `PUT .../documents/<id>/content`; se falhar, o editor
  guarda um rascunho local e o oferece na reabertura.

## Ciclo de vida

```
DRAFT ──enviar──▶ SENT ──1ª leitura──▶ VIEWED ──aceite──▶ ACCEPTED
                                          └──recusa──▶ DECLINED
SENT/VIEWED ──validade──▶ EXPIRED      qualquer ──arquivar──▶ ARCHIVED
```

- **Enviar** congela uma versão (`DocumentVersion`, número sequencial, SHA-256
  do JSON canônico de conteúdo + tema + configurações), cria os destinatários
  (link, e-mail ou WhatsApp) e calcula `totalValue` pela tabela de preços.
- **Editar depois de enviar** muda só o rascunho; o link continua mostrando a
  versão atual até um novo envio ("Atualizar versão").
- **Aceite e recusa** são finais. Guardam nome, e-mail, campos, seleção da
  tabela de preços, total, versão + hash, hash do IP e navegador. Uma proposta
  aceita com oportunidade vinculada avança a oportunidade (como no C6).
- **Sem assinatura** (decisão do product owner).

## Analytics de leitura

1. O rastreador (`startDocumentTracker`) conta tempo só com a aba visível e
   com interação nos últimos 30 s, por seção visível (≥ 50% na tela ou a maior
   parte da tela), e manda um sinal a cada ~15 s e ao sair (`sendBeacon`).
2. `POST /api/documents/<token>/track` valida (`DocumentTrackSchema`), limita
   por IP e acumula no Redis. O primeiro sinal da sessão grava o evento
   `OPENED` e avisa o dono ("abriu agora").
3. O worker (`documents-analytics`, a cada minuto) grava `DocumentSession` e
   `DocumentSectionStat`.
4. O painel mostra tempo total e médio, leitores únicos, revisitas,
   encaminhamentos (visitante novo no link pessoal de alguém), dispositivos,
   % lido, tempo por seção, onde o leitor parou e a linha do tempo. Nos
   modelos, o agregado dos documentos criados a partir deles.

LGPD: IP só com hash; visitante identificado por um id anônimo do navegador.

### Detalhes da implementação

- **Sessão**: um `sessionKey` por aba (sessionStorage; recarregar continua a
  sessão, 30 min sem sinal abre outra) e um `visitorId` duradouro
  (localStorage, ou só em memória quando o navegador bloqueia). O primeiro
  sinal de cada sessão cria a `DocumentSession`; sinais repetidos com o mesmo
  `sessionKey` não duplicam nada.
- **Visualizado**: a primeira sessão marca `firstViewedAt`/`lastViewedAt` do
  documento e do destinatário e passa `SENT → VIEWED` (documento) e
  `PENDING → VIEWED` (destinatário) em SQL direto, sem mexer em
  `documents.updated_at` — o autosave do editor usa esse campo para detectar
  conflito.
- **Encaminhado**: `FORWARDED` quando um link pessoal é aberto por um
  navegador novo depois de outro já ter lido (uma vez por navegador).
- **Aviso "abriu agora"**: notificação `CRM_DOCUMENT_VIEWED` para o dono e
  e-mail quando `settings.notifyOnView`; no máximo um aviso a cada 30 min por
  leitor (Redis).
- **Buffer**: os sinais só somam contadores num hash do Redis
  (`doc:analytics:buffer`). O worker renomeia o hash para
  `doc:analytics:flushing`, grava tudo numa transação e só então apaga — uma
  falha deixa o lote para a próxima rodada, sem contar duas vezes.
- **Eventos**: cliques em links, downloads de anexos e play de vídeo viram
  `DocumentEvent` (até 60 por sessão por hora). O IP é guardado como HMAC
  com o segredo do servidor e o referrer só como domínio.
- **Painel**: `GET .../documents/<id>/analytics?days=7|30|90|all`, com as
  seções da versão atual (seções que saíram aparecem como "Seção removida")
  e dias no fuso de Brasília. Num modelo, soma os documentos criados a partir
  dele. Os números chegam com até 1 minuto de atraso.

## PDF

- O dono exporta o documento (rascunho ou versão enviada); o destinatário
  baixa a versão atual quando `settings.allowDownload`.
- O worker monta o HTML com `renderDocumentHtml` (modo `print`) e imprime com
  Chromium headless (`playwright-core`). O arquivo vai para o MinIO
  (bucket `documents`, `<workspace>/<documento>/exports/<exportação>.pdf`).
- Fila `documents-pdf`: um Chromium por job, sempre fechado no fim, um job
  por vez, JavaScript desligado na página e toda requisição filtrada — só
  dados embutidos e hosts públicos http(s) carregam (nada de `localhost`, IP
  privado ou serviço interno do Docker). Limites: 30 s para abrir o navegador
  e 90 s para carregar e imprimir. Falhou → `FAILED` com uma mensagem para o
  usuário; o motivo técnico vai para o log.
- O dono exporta pela API (`POST .../documents/<id>/exports`) e acompanha até
  `READY`; o download passa pelo app (`.../exports/<id>/download`), porque a
  API do MinIO nunca é pública. Uma exportação pronta da mesma versão é
  reaproveitada; a do rascunho só enquanto ele não for editado de novo.
- O link público baixa por `GET /api/documents/<token>/pdf`: a primeira
  chamada enfileira e responde 202, as seguintes (`?exportId=`) acompanham, e
  a última devolve o arquivo. Cada download vira `PDF_DOWNLOADED` na linha do
  tempo. Cada destinatário tem o seu PDF (as variáveis são dele).
- Guarda: 7 dias. Todo dia às 03:45 o worker apaga arquivo e registro das
  exportações vencidas e das que ficaram presas ou falharam.

## Paginação automática

- **PDF:** o Chromium pagina com `@page` (tamanho e margem das configurações) e
  as regras de quebra de `printCss` (`styles.ts`): cartões, linhas de tabela,
  figuras, itens de lista e citações não se partem (`break-inside:avoid`),
  títulos ficam com o conteúdo seguinte (`break-after:avoid`), parágrafos usam
  `orphans/widows` e o cabeçalho das tabelas se repete. O bloco "Quebra de
  página" e `pageBreakBefore` das seções continuam valendo.
- **Pré-visualização e link público (layout `paged`):** o documento vira folhas
  separadas por uma faixa de 24 px (overlay `::before` de `.d-doc`) e um
  indicador "Página X de N". `src/lib/canvas-document/paginate.ts` empurra com
  margem os blocos que cairiam na faixa; `paginator.tsx` roda a passada
  (ResizeObserver, fontes) e mostra o indicador. Só a partir de 600 px de
  largura do contêiner; abaixo disso (celular) o documento segue contínuo.
  O layout `web` continua contínuo na tela (o PDF é paginado nos dois).
  Limite: um parágrafo mais alto que a área útil da folha pode ser cortado.

## Cabeçalho, rodapé, numeração e marca d'água

Quatro chaves opcionais em `documents.settings` (JSON, sem migração; `null` limpa):
`header`, `footer` (`{ text, imageUrl?, align }`, o texto aceita variáveis),
`pageNumbers` (`{ enabled, format, align, position }`, com `{n}` e `{total}`) e
`watermark` (`{ text, imageUrl?, opacity, angle }`). Código em
`src/lib/canvas-document/page-furniture.ts`.

- **PDF:** cabeçalho, rodapé e numeração vão pelos templates de header/footer do
  Chromium (repetem em todas as páginas; a imagem vira `data:` no worker, até
  1 MB). A margem de cima/baixo cresce até 16 mm quando há faixa. A capa, se for
  a primeira seção, sai de ponta a ponta e sem faixa. A marca d'água é uma camada
  `position: fixed` (`.d-doc::after`), que o Chromium repete por página.
- **Tela (editor e link):** cabeçalho e rodapé aparecem uma vez, em volta do
  documento; a numeração só existe no PDF (precisa do total de páginas). O texto
  da marca d'água repete a cada folha no layout paginado; a imagem fica centrada
  e fixa. A inclinação vale só para o texto.

## Importação de PDF (sem IA)

Desde 19/11/2026 importar PDF não usa IA: cada página do arquivo vira um PNG e o
documento sai com uma seção por página. O worker renderiza com `pdftoppm`
(poppler-utils, instalado na imagem — `src/lib/document-ai/pages.ts`) a 130 dpi;
a página cujo PNG passa de 5 MB é renderizada de novo a 80 dpi. Os PNGs vão para a
biblioteca do workspace (`crm-email-images`). Página em proporção A4 vira a imagem
de fundo da seção (preenche a folha); outras proporções (paisagem, Carta) entram
como bloco de imagem. O texto não fica editável, mas campos, aceite e demais
blocos podem ser acrescentados por cima. Não consome cota nem exige o recurso
`crm.aiAssistant`. Falha ao renderizar ou guardar apaga as imagens já gravadas.
DOCX e "Gerar com IA" continuam usando o modelo (abaixo).

**Atualizar com novo PDF:** na página do documento, "Mais ações → Atualizar com novo PDF" (permissão de edição) envia um PDF com `documentId` no mesmo `POST .../imports`. O fluxo é o mesmo da criação, mas o worker troca o `content` do documento (`DocumentImportRepository.completeReplace`, numa transação) e zera cabeçalho, rodapé, numeração, marca d'água e sumário, que cobririam as imagens; título, vínculos do CRM, destinatários, tema e as versões já enviadas ficam. O rascunho passa a diferir da versão atual ("Atualizar versão" publica). Imagens de importações anteriores não são apagadas, porque versões enviadas ainda as usam.

## IA

- Entrada: DOCX até 20 MB, ou um pedido em texto (PDF não passa pela IA, ver acima).
- A saída é um plano estruturado (seções → blocos do catálogo),
  validado por Zod e montado com os presets, nunca HTML livre. Linhas como
  "Nome: ____" viram campos; valores e nomes, variáveis sugeridas.
- Usa o provedor e a cota de IA do CRM; o progresso aparece ao vivo.
- Detalhes do fluxo, regras e falhas: [ia.md](ia.md).

## Migração das propostas

- Cada `CrmProposalTemplate` vira um modelo (`kind = PROPOSAL`,
  `legacyTemplateId`) e cada `CrmProposal` um documento (`legacyProposalId`,
  mesmo token público), com as nove seções convertidas para o catálogo. A
  seção de assinatura vira um bloco de aceite.
- Aceites, visualizações e status são preservados; as assinaturas antigas
  ficam nas tabelas antigas, só para consulta.
- A migração é idempotente e roda no worker.
- `/crm/proposals`, `/crm/proposal-templates` e `/p/<token>` redirecionam.

## Catálogo `document` — para quem integra

Arquivos em `src/lib/canvas-document/`:

| Arquivo | O quê |
|---|---|
| `catalog.tsx` | `createDocumentCatalog(ctx)`, `buildDocumentCatalog(ctx, getDocument)`, `validateDocumentContent` (envelope + árvore + regras + props, mensagem em pt-BR) |
| `components/` | `layout.tsx` (raiz, seção, caixa, colunas, divisor, espaço, quebra), `content.tsx` (textos, mídia, destaques, sumário, contato), `functional.tsx` (aceite, preços, pagamento, anexos, validade, reunião, campos), `views.tsx` (peças sem hooks), `live.tsx` (`'use client'`: o que lê o `DocumentRuntime`) |
| `theme.ts` | Tema (paleta `token:<id>`, fontes, tamanhos, espaçamentos, cantos, largura, margem da página); `parseDocumentTheme` completa e corrige; sem `secondary`/`highlight`, ambos derivam da cor principal |
| `styles.ts` | `documentCss(theme, { mode, settings })`: variáveis do tema, regras dos elementos (classes `d-*`), folha paginada e CSS de impressão com `@page`. Tudo dentro de `.d-root` |
| `variables.ts` / `variables-tab.tsx` | Variáveis `{{chave}}` e a aba "Variáveis" do editor (`documentVariablesTab()`) |
| `view.tsx` / `render.tsx` | `DocumentView` (link público, com a própria folha de estilo), `DocumentStyles` (`frameHead` do editor) e `renderDocumentHtml` (PDF) |
| `outline.ts` / `starters.ts` / `presets.ts` | Plano → documento, os 8 modelos da galeria e as seções prontas |

Regras:

- **Modos**: `editor` mostra exemplos (variáveis destacadas, campos e aceite
  como prévia); `public` usa os elementos vivos; `print` é estático (sem
  campos), com as respostas do destinatário quando o contexto as traz
  (`fieldValues`, `selection`, `acceptedByName`, `acceptedAt`).
- **Sem `react-dom/server`**: o Next recusa esse import em módulos que podem
  virar Server Component ou rota. `renderDocumentHtml` usa um serializador
  próprio (`html.ts`) e os componentes de impressão não usam hooks — roda no
  worker, numa rota ou num teste.
- **Variáveis**: chave conhecida sem valor vira vazio no link e no PDF;
  chave desconhecida fica como foi escrita.
- **Aceite e pagamento** são únicos por documento. O pagamento só aparece
  com `paymentEnabled`; no editor, um aviso explica quando ele liga.
- **Layout paginado**: no editor e no link a folha mostra onde cada página
  termina; as quebras reais vêm de "Quebra de página", de "Começar em nova
  página" na seção e do próprio motor de impressão. A primeira seção do tipo
  Capa sai sem margem no PDF.
- **Fontes**: as mesmas famílias dos sites (a CSP do app só serve fontes do
  próprio domínio). O PDF carrega a Geist do Google Fonts.
## Backend (regras de negócio)

- **Permissão**: módulo CRM + recurso `documents` (como as propostas):
  membro cria, edita e envia; só OWNER/ADMIN excluem. Mudar a validade de um
  documento `EXPIRED` o reabre e é só para OWNER/ADMIN, com data futura.
- **Autosave** (`PUT .../content`): o conteúdo passa pelo catálogo; com
  `baseUpdatedAt` antigo responde `409 DOCUMENT_SAVE_CONFLICT`. Enviar ou
  editar também muda o `updatedAt`, então o editor usa o valor devolvido como
  próxima base.
- **Envio**: e-mail (`components/emails/document-shared.tsx`), WhatsApp por
  um número conectado na Comunicação (Z-API primeiro; Meta só entrega texto
  dentro da janela de 24 h) ou só o link. Sem número, telefone inválido ou
  recusa do WhatsApp, o destinatário fica como `LINK` e `deliveries` avisa
  quem enviou.
- **Link genérico × pessoal**: `linkEnabled` desliga só o link genérico; o
  link pessoal acaba quando o destinatário é removido. Na identificação do
  link genérico, o leitor ganha um link pessoal (APPROVER) para que leituras e
  respostas fiquem no nome dele.
- **Leitura**: a página marca a primeira leitura (SENT → VIEWED) no servidor,
  ignorando prévias de link (WhatsApp, Slack, robôs). O evento `OPENED` e o
  aviso "abriu agora" são do analytics.
- **Respostas**: aceite e recusa só com o documento aberto, dentro da validade
  e na versão atual; campos validados como os campos personalizados do CRM
  (CPF, CNPJ, e-mail, telefone, data); o total usa a seleção do leitor e vira
  o `totalValue` do documento. O envio de campos é um por destinatário.
- **Depois do aceite/recusa**: notificação no Steel e e-mail ao dono, evento
  de Steel Agents (`crm.document.accepted` / `crm.document.declined`) e, numa
  proposta com oportunidade, a oportunidade vai para a primeira etapa ganha
  com uma anotação.
- **Validade**: vale até o fim do dia (America/Sao_Paulo; ainda não há fuso
  por workspace). O worker `documents-expiry` roda às 00:10, marca
  `EXPIRED`, avisa o dono no Steel e, se o aviso por e-mail das propostas
  estiver ligado nas configurações do CRM, por e-mail.

- A migração é idempotente e roda no worker: `documents-legacy-import`
  entra uma vez a cada boot (job id fixo), abre um job por workspace e migra
  os modelos e depois as propostas, em lotes. O que falhar fica para o
  próximo boot.
- `/crm/proposals` vai para `/crm/documents?kind=PROPOSAL`,
  `/crm/proposal-templates[/id]` para a aba Modelos, `/crm/proposals/<id>`
  para o documento migrado e `/p/<token>` para `/d/<token>` (mesmo token).
  Se o worker ainda não chegou na proposta, ela é convertida na hora.
- Conversão (`src/lib/canvas-document/convert-proposal.ts`): capa → seção
  `cover`; apresentação, necessidade, solução, escopo e termos → títulos,
  textos, listas e imagens; produtos e valores → tabela de preços (o desconto
  absoluto vira o mesmo percentual em cada linha); condições comerciais →
  tabela (ou textos, se longas); assinatura → bloco de aceite. Sem seção de
  assinatura, a proposta ganha um bloco de aceite no fim (a página antiga
  sempre deixava aceitar). Seções desligadas ficam de fora.
- Visualizações viram sessões de leitura (sem tempo por seção), o aceite vira
  uma resposta `ACCEPT` na versão 1 e cada assinatura antiga vira um evento
  `ACCEPTED` com `legacySignature: true`.
- Continuam lendo as tabelas antigas: as rotas públicas
  `/api/crm/proposals/<token>/**` (links antigos), as rotas autenticadas
  `/api/workspaces/<id>/crm/proposals/**` e `proposal-templates/**`, e a
  ferramenta `crm_list_proposals` do Steel AI/MCP.

## Propostas a partir do CRM

- **Funil de leads**: "Criar e avançar para Proposta" cria um documento
  `PROPOSAL` ligado ao lead; as apresentações apontam para o documento.
- **Oportunidade e renovação**: "Gerar proposta"
  (`POST /api/workspaces/<id>/crm/opportunities/<id>/proposal`) cria a
  proposta com a empresa, o contato e os itens da oportunidade na tabela de
  preços.
- **Sala de negociação**: mostra um documento da oportunidade
  (`documentId`), só depois do envio.
- **Steel AI**: `crm_create_proposal` e `crm_list_proposal_documents`.
- O job `crm-proposal-expiry` foi desligado; `documents-expiry` cuida da
  validade.
