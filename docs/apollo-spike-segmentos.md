# Spike Apollo: busca por segmento (setor / keywords)

Data: 2026-12-16. Custo do spike: 0 crédito (código, docs públicas e uma busca
`mixed_people_api_search` com `per_page: 1`, que é gratuita). Nenhum enrich,
bulk_match, import ou `mixed_companies/search` (1 crédito) foi executado.

## Respostas

### (a) Existe endpoint de sugestão/select de keywords ou setores?

NÃO CONFIRMADO (indício forte de que NÃO existe).

- Doc de Organization Search (https://docs.apollo.io/reference/organization-search),
  seção sobre valores válidos: IDs/nomes de indústria só são descobertos via
  `industry_tag_id`, `industry_tag_hash` e `industries` do organization enrich
  (consome crédito). NAICS/SIC: "nenhum endpoint de listagem". Keywords: "nenhum
  endpoint de listagem ou fonte de valores válidos".
- Não achamos nenhum `tags`/`industries` público na referência. Não foi
  possível provar a ausência sem varrer a API inteira.
- Como confirmar: buscar na referência completa (https://docs.apollo.io/reference)
  por "industries"/"tags" e, com a chave, testar GETs candidatos (0 crédito) ou
  perguntar ao suporte da Apollo.
- Alternativa sem crédito: lista estática mantida pela Steel (NAICS 2 dígitos /
  nomes de setor em pt-BR mapeados para códigos NAICS), já que NAICS casa por
  prefixo.

### (b) `mixed_people/api_search` aceita filtro por NAICS/SIC ou industry tag?

CONFIRMADO (documentação), com ressalva de teste.

- Doc oficial (https://docs.apollo.io/reference/people-api-search), parâmetros:
  `organization_naics_codes[]` (prefixo; aceita faixa `31-33`),
  `not_organization_naics_codes[]`, `organization_sic_codes[]` (prefixo, sem
  faixa), `not_organization_sic_codes[]`, `organization_industry_tag_ids[]`,
  `organization_not_industry_tag_ids[]`, `organization_industries[]` (nome exato,
  minúsculo). Custo do endpoint: 0 crédito.
- Teste real (0 crédito, via MCP): `organization_naics_codes: ["6211"]` +
  `organization_locations: ["Brazil"]` foi aceito (total_entries 213065) e o
  primeiro resultado era de uma operadora de saúde. Isso mostra que o filtro é
  aceito, mas NÃO prova que restringiu corretamente (sem comparação com e sem
  filtro). Para confirmar: rodar a mesma busca sem o filtro e comparar totais.
- Diferença doc x código: a doc de people search NÃO lista
  `q_organization_keyword_tags`, que a Steel envia (`apollo.ts:88`). O schema do
  MCP e a doc de organization search listam esse parâmetro. NÃO CONFIRMADO que
  people search o aplique (pode estar sendo ignorado em silêncio). Confirmar:
  comparar `total_entries` com e sem a tag.

### (c) bulk_match/enrich traz keywords e industry da empresa?

CONFIRMADO para `industry`; PARCIAL para keywords.

- Código: `apollo-client.ts:302` já lê `org.industry` do `bulk_match`
  (`organizationIndustry`, tipo em `apollo-client.ts:74`).
- Doc (https://docs.apollo.io/reference/bulk-people-enrichment, exemplo de
  resposta): `matches[].organization` traz `industry`, `keywords`, `industries`,
  `secondary_industries`, `industry_tag_id`, `industry_tag_hash`. `naics_codes`
  e `sic_codes` aparecem só no schema (quando Apollo tem o dado), não no exemplo.
- NÃO CONFIRMADO com resposta real: nenhuma chamada paga foi feita. Confirmar
  com 1 `bulk_match` de 1 pessoa (~1 crédito) e inspecionar `organization`.
- A busca gratuita (`api_search`) só devolve flags `has_industry` etc., sem
  valores; o setor real só vem após enrich.

## O que a Steel descarta hoje

- `apollo-client.ts:283-303` (mapeamento do bulk_match): lê só `name`,
  `primary_domain`, `website_url`, `estimated_num_employees`, `industry`.
  Descartados: `keywords`, `industries`, `secondary_industries`,
  `industry_tag_id`, `industry_tag_hash`, `naics_codes`, `sic_codes`.
- `organizationIndustry` é lido (`apollo-client.ts:302`) mas nunca usado a
  jusante: o único consumidor no repo é a própria definição; o runner
  (`crm-apollo-import-runner.service.ts:87,106`) só grava `company`. Também não
  chegam ao lead `organizationDomain`, `organizationWebsite` e
  `organizationEmployees`.
- `apollo-client.ts:237-240` (`searchPeople`): da organização guarda só `name`;
  descarta os flags `has_industry`, `has_revenue`, `has_employee_count` etc.
- `apollo-client.ts:388` (`searchContacts`): só `organization_name`.

## Proposta (não implementada)

1. `src/lib/integrations/apollo.ts:50` `ApolloSearchFilters`: adicionar
   `organizationNaicsCodes: string[]`, `organizationSicCodes: string[]` e,
   opcionalmente, `organizationIndustries: string[]` e `notNaicsCodes: string[]`.
2. `buildApolloSearchBody` (`apollo.ts:63`): incluir no array `arrays`
   `['organization_naics_codes', ...]`, `['organization_sic_codes', ...]`,
   `['organization_industries', ...]`, etc. (só chaves preenchidas, como hoje).
3. `src/schemas/crm-apollo.schema.ts:51`: novos campos com `.default([])` e
   validação `^[0-9]{2,6}(-[0-9]{2,6})?$` (NAICS) / `^[0-9]{4}$` (SIC); incluir
   em `hasApolloFilters` (`:65`) para contar como filtro.
4. UI: seletor de segmento pt-BR mapeado estaticamente para prefixos NAICS (sem
   endpoint de sugestão), persistido em `filters` do `CrmApolloImport`.
5. Enrich: expandir `ApolloEnrichedPerson` com `organizationKeywords: string[]`,
   `organizationIndustries: string[]` e `organizationNaics/Sic`, e gravar no lead
   (ex.: tags/segmento) em `crm-apollo-import-runner.service.ts`.
6. Decidir o destino de `q_organization_keyword_tags` em people search após o
   teste de total_entries descrito em (b).
7. Testes: estender `src/lib/__tests__/integrations-apollo.test.ts`.
