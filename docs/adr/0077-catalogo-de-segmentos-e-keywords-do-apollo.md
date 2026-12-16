# 0077 — Catálogo global de segmentos e keywords do Apollo

- **Status:** Proposta
- **Data:** 2026-12-16
- **Decisores:** dono do produto

## Contexto

Para prospectar no Apollo por conversa, o usuário diz o segmento em português
("clínicas odontológicas") e o agente precisa traduzi-lo para filtros do Apollo
(códigos NAICS/SIC e keywords). Sem catálogo, o modelo chuta termos, gasta
chamadas e erra o filtro. A taxonomia de segmentos e o vocabulário de keywords
não dependem do cliente: são iguais para todos os workspaces.

## Decisão

Criar um **catálogo global**, mantido pela plataforma:

- `apollo_segments`: `slug`, nome em PT-BR, `sinonimos[]`, `naicsCodes[]`,
  `sicCodes[]`, `ativo`.
- `apollo_keywords`: `termo`, `segmentId?`, `origem` (`SEED | HARVEST |
  MANUAL`), `lastCount`, `lastCountAt`, `status`, com **unicidade do termo
  normalizado**.

**Exceção deliberada ao multi-tenant:** as duas tabelas **não têm
`workspaceId`**. Contêm só vocabulário público, nenhum dado de cliente, e
isolar por workspace só multiplicaria cópias e contagens. Leitura é liberada a
qualquer workspace; escrita só pelo admin da plataforma. Nenhuma outra tabela
pode seguir este precedente sem ADR própria.

Fontes das keywords, em ordem de custo:

1. **Taxonomia** NAICS/SIC e sinônimos PT-BR (`SEED`).
2. **Colheita na importação** (`HARVEST`): keywords que vêm nos registros já
   importados, custo zero de crédito. Limite de privacidade: só entram
   `organization.keywords`, setor (`industry`, `industries`,
   `secondary_industries`) e códigos SIC e NAICS que o Apollo devolve **para a
   empresa**. Nunca entram texto digitado pelo usuário, nome
   ou dado de lead/pessoa, nem qualquer dado do workspace. O termo **não guarda
   o workspace de origem** (nem contador por workspace): a colheita só
   acrescenta o termo, normalizado, ao vocabulário comum.
3. **Manual** (`MANUAL`), pelo admin.

**Validação por contagem:** cada termo é testado com a busca de pessoas do
Apollo, que custa **0 crédito**, gravando `lastCount`/`lastCountAt`; termo sem
resultado fica com status que o tira das sugestões.

**Colheita ativa por enriquecimento** (gastar crédito para descobrir
keywords) fica **atrás de flag desligada** até o dono do produto definir o teto
de créditos. **Nada gerado pela IA entra no catálogo sem revisão humana**:
sugestões da IA ficam pendentes até um admin aprovar.

## Consequências

- O agente resolve segmento para filtros sem custo e com termos já validados.
- Catálogo único evita duplicação, mas é um ponto compartilhado: um termo ruim
  afeta todos os workspaces, por isso a escrita é restrita e revisada.
- A contagem envelhece; `lastCountAt` permite revalidar periodicamente.
- Pendente do dono do produto: teto de créditos para a colheita ativa.
