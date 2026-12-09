# Tabela base do CRM

Toda lista do CRM usa `CrmRecordTable` (`app/_components/crm/records/crm-record-table.tsx`): mesma barra de ferramentas, cabeçalho, paginação, seleção com exclusão em massa e estados de erro/vazio dos Leads. O motor antigo `DataTable` (`app/_components/crm/table/data-table.tsx`) continua no repositório só até a última tela migrar; depois ele e `grid.tsx` (editores de célula) saem.

## Peças

| Peça | Para quê |
| --- | --- |
| `CrmRecordTable` | Tabela de apresentação: recebe linhas, colunas e callbacks. Leads, Contatos, Clientes e Renovações usam direto. |
| `CrmResourceTable` (`records/crm-resource-table.tsx`) | Receita pronta sobre `CrmRecordTable` para listas guiadas por `GridColumn[]`: busca, diálogo de criação, painel lateral opcional, renomear, excluir em massa e por linha. Use este nas telas simples. |
| `gridRecordColumns` (`records/crm-grid-columns.tsx`) | Converte `GridColumn[]` em colunas de leitura (formato por tipo, ordenação por coluna). |
| `CreateRecordDialog` / `RecordPanel` (`table/`) | Criação e edição por campos (`GridColumn`). Substituem a edição inline de célula. |
| `useHorizontalWheelScroll` (`table/use-horizontal-wheel-scroll.ts`) | Roda do mouse rola a tabela na horizontal quando ela é mais larga que o contêiner. Já ligado em `CrmRecordTable` e `DataTable`. |

### Props novas de `CrmRecordTable` (todas opcionais, Leads/Contatos/Clientes/Renovações não mudam)

- `onOpen(row)`: clique ou Enter na linha entrega a linha inteira (navegar, abrir diálogo próprio). Vence `onSelect`. Sem `onOpen` nem `onSelect` a linha não é clicável.
- `onSelect(id)`: painel lateral (padrão Leads); agora opcional.
- `rowLabel(row)`: nome acessível da linha (checkbox e menu); padrão `row.name`. Necessário quando a coluna principal não é `name` (`title`, `text`).
- `rowActions(row)`: coluna final "Ações" com menu. `bulkDelete.rowDelete: true` acrescenta "Excluir" (com confirmação) nesse menu.
- `primary`: nó que substitui o botão "Novo" (diálogos de criação próprios, como Relatórios).
- `options`: ações secundárias (importar, exportar, alternar visão). Já existia.
- `emptyState`: nó no lugar do `emptyLabel`. `alternateView`: nó no lugar da tabela e do rodapé (kanban, cards); a barra continua.
- `checked`/`onCheckedChange` passam a ser opcionais: sem eles não há coluna de checkbox.
- `RecordColumn.sortValue` define a coluna ordenável (cabeçalho clicável e item no popover Ordenar). Não há modo "ordenado no servidor": todas as listas carregam o recurso inteiro e ordenam/filtram/paginam no cliente.
- `CRM_TABLE_TOUR_ANCHORS`: `data-tour` dos tours (`crm-table-search`, `-filter`, `-sort`, `-new`). Passe em `tourAnchors`. 

### Props de `CrmResourceTable` para telas com fluxo próprio (todas opcionais)

- `createExtra`: widget extra do diálogo de criação; o valor vai no POST em `createExtra.key` quando não está vazio.
- `beforePatch(id, fields)`: porta de toda edição de linha existente (salvar do painel, `patch` do `alternateView`). Resolve com os campos a enviar (pode acrescentar dados, como o motivo da perda) ou `null` para cancelar. O painel recebe isso como `beforeSave` (`RecordPanel`).
- `alternateView`: além de um nó, aceita uma função `({ rows, patch, open }) => ReactNode`; `rows` já vem filtrado pela busca e por `rowFilter`, `patch` faz PATCH otimista passando por `beforePatch` e `open` abre o painel.
- `rowFilter(row)`: predicado dos `filters` da tela (memoize com `useCallback`); mantém `items` estável, então edições locais não somem ao mudar o filtro.

## Auditoria

Recursos do `DataTable` que sumem em todas as telas, com a troca:

- **Edição inline de célula**: vira campo no painel lateral (`RecordPanel`) ou, onde não há painel, ação "Renomear"/diálogo da própria tela. Criação já era por diálogo (`CreateRecordDialog`), não por linha em branco.
- **Alça de arrastar (ordem manual)**: removida. A ordenação por coluna a substitui. Os endpoints `reorder` (notes, hook-vault, forms, people, opportunities, products, tasks, competitors) ficam sem uso na UI; decisão de produto se devem ser apagados.
- **Menu Colunas (visibilidade)**: removido; `CrmResourceTable` aceita `listKeys` para mostrar só as colunas principais (Empresas tem 25); o resto fica no painel e na busca.
- **Calculadora de rodapé** e **filtro por coluna / chips**: removidos; filtros úteis viram `filters` no popover Filtrar.
- **Persistência de filtros/ordenação em localStorage**: não migra (a tabela base só lembra o tamanho da página).
- **`?record=<id>`** abre o painel (via `useSelectedRecord`, também lê `?selected`); **`?new=1`** abre o diálogo de criação (`CrmResourceTable`).

| Tela | Dados | Uso atual do DataTable | Clique na linha hoje | Painel? | Notas de migração |
| --- | --- | --- | --- | --- | --- |
| Painéis (`crm-dashboards-table`) **migrada** | lista (hook), cliente | criar por diálogo, edição inline do título, link "abrir visualização" | painel de edição do título | **Não** | Clique abre `/crm/dashboards/:id`; criar já abre o painel novo; "Renomear" no menu da linha. |
| Relatórios (`crm-reports-table`) **migrada** | TanStack Query, cliente | `disableInlineCreate`, `headerAction` (diálogo com modelos), `onOpenRecord` navega | navega ao construtor | **Não** | `primary` = diálogo existente (âncora `crm-reports-new`); `onOpen` navega; sem renomear (nome era somente leitura). |
| Hook vault (`crm-hook-vault-table`) **migrada** | lista (hook), cliente | criar por diálogo, edição inline de 4 campos | painel padrão | **Sim** | `panel={{}}`; 4 campos editáveis, bom para painel. |
| Oportunidades (`crm-opportunities-table`) **migrada** | lista, cliente | `createExtra` (itens da oportunidade), `beforePatch` (motivo de perda), `kanban`, filtros produto/perda/funil, reabrir | painel com extras | **Sim** | `filters` (produto, motivo da perda, funil) + `rowFilter`; kanban em `alternateView` (função) com a alternância tabela/kanban em `options` (âncora `crm-table-views`, escolha em localStorage); `createExtra` (itens) e `beforePatch` (motivo de perda, vale para painel e kanban); "Reabrir" no menu da linha e no painel. |
| Empresas **migrada** | lista, cliente; colunas de campos personalizados | `headerExtra` (importar, CNPJ em massa), `renderRecordExtra` (360, saúde, enriquecimento, documentos, timelines) | painel padrão com extras | **Sim** | `panel={{ renderExtra }}` leva os extras como estão; `options` = importar + CNPJ; campos personalizados entram via `customFieldColumns` em `columns`; achatar `customFields` nas linhas como hoje. |
| Tarefas **migrada** | lista, cliente | `kanban` por status, toggle "Follow-ups atrasados" | painel padrão | **Sim** | Toggle em `chips`/`options`; kanban em `alternateView`. |
| Produtos **migrada** | lista, cliente | filtro Produto/Serviço (`headerExtra`) | painel padrão | **Sim** | Filtro vira `filters` ou botões em `options`; pré-filtrar `items`. |
| Formulários **migrada** | lista, cliente | `disableInlineCreate`, `headerAction` (diálogo de nome), `onOpenRecord` abre painel de estatísticas | painel de estatísticas (não de campos) | **Não** (painel próprio) | `primary` = botão do diálogo; `onOpen` abre `CrmFormStatsPanel`; editar = construtor. |
| Notas **migrada** | lista, cliente | criar por diálogo, edição inline (título, rich text, vínculos) | painel padrão | **Sim** | `panel={{}}`; rich text e vínculos no painel. |
| Workflows **migrada** | TanStack Query, cliente | `headerAction` (diálogo com modelos), `onOpenRecord` navega | navega ao canvas | **Não** | Igual a Relatórios; colunas `failedRuns7d`/`activeRuns` achatadas antes. |
| Campanhas de e-mail **migrada** | lista, cliente | `headerAction`, `onOpenRecord` abre sheet com compositor | sheet de campanha | **Não** (sheet próprio) | `onOpen` abre o `CampaignSheet` existente; `primary` = "Nova campanha". |
| Templates de e-mail **migrada** | lista, cliente; linhas via `toTemplateRows` | `disableInlineCreate`, link "Novo template"; `onOpenRecord` navega se BUILDER/CANVAS, senão painel | misto | **Misto** | `onOpen` navega para BUILDER/CANVAS e `select` abre o painel para HTML livre: usar `panel` + `onOpen` condicional (estender `CrmResourceTable` para aceitar `onOpen` devolvendo `false`). Anchor `email-templates-table` no contêiner. |
| Listas de contatos (mailing) **migrada** | lista, cliente | tabs Ativas/Arquivadas/Todas, `headerAction`, sheet próprio | sheet de detalhe da lista | **Não** (sheet próprio) | Tabs em `options`; `onOpen` abre o sheet; "Nova lista" em `primary`. |
| Concorrentes **migrada** | lista, cliente | quick-add, "Sincronizar agora", `renderRecordExtra` (métricas) | painel com métricas | **Sim** | `panel={{ renderExtra }}`; botões em `options`/`primary` (substitui o bloco acima da tabela). |

Painéis secundários que desenham tabela à mão (listas de apoio do CRM) migram para `CrmRecordTable` com `rows` e `columns` próprios quando a lista for navegável; listas de leitura dentro de abas ou sheets, sem busca nem seleção, podem manter o markup.

## Receita de migração

1. Troque `DataTable` por `CrmResourceTable` (ou, se a tela tem estado próprio demais, por `CrmRecordTable` + `useState` de busca/seleção como em `crm-lead-workspace.tsx`).
2. Mantenha `COLUMNS: GridColumn[]` (todos os campos) em nível de módulo; em telas largas passe `listKeys` com as colunas da lista. A identidade estável importa: `CreateRecordDialog` reinicia o rascunho quando `columns` muda). Marque `primary`/`required` nas colunas que o diálogo de criação pede; `readonly` e `readonly-date` ficam só na tabela e no painel (somente leitura).
3. `items` precisa ser estável (hook de lista, ou `useMemo` sobre `data` do TanStack Query); o componente guarda uma cópia local para criar/editar/excluir sem refetch.
4. Decida o clique: `panel={{ renderExtra? }}` para painel de campos; `onOpen` para navegar ou abrir diálogo/sheet próprio.
5. `headerAction` vira `primary`; `headerExtra` vira `options`; `disableInlineCreate` vira simplesmente não passar `newLabel`. `refetch` de TanStack Query: passe `() => void refetch()`; `error`/`retrying` vêm de `queryTableState`.
6. Passe `tourAnchors={CRM_TABLE_TOUR_ANCHORS}` e confira os tours da tela em `src/lib/tours/definitions/crm/`.
7. Testes: apague o mock de `@/app/_components/crm/table/data-table`, use o `fetch` simulado (`mockFetch`) e mocke `useCrmWorkspaceLookups` devolvendo `{ lookups: { maps, options } }` completo (os sete tipos). Para painéis mocke `@/app/_components/crm/table/record-panel`. Não clique opções de `Select` Radix; menus de linha funcionam com `fireEvent.click` no gatilho "Ações de <nome>".
8. Em 390px a barra quebra linha e o rodapé também; a rolagem horizontal fica dentro do contêiner da tabela, então não ponha `min-w` nas barras da tela.

## Rolagem horizontal pela roda

`useHorizontalWheelScroll(ref)` ouve `wheel` com listener não passivo e converte `deltaY` em `scrollLeft` só enquanto o contêiner ainda pode rolar naquela direção. Nas bordas, sem estouro horizontal, com `deltaX` dominante (trackpad), Shift ou Ctrl (zoom), o evento passa intacto. Teste: `table/__tests__/use-horizontal-wheel-scroll.component.test.tsx`.
