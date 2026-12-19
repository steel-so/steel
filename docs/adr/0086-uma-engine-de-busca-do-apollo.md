# 0086 — Uma engine de busca do Apollo para o modal e a Steel IA

- **Status:** Proposta
- **Data:** 2026-12-19
- **Decisores:** Tech Lead, com o membro do produto

Emenda [0077](./0077-catalogo-de-segmentos-e-keywords-do-apollo.md) e
[0078](./0078-campanha-por-conversa.md) no que dizem sobre códigos NAICS/SIC
na busca. As duas não são reescritas.

## Contexto

O modal "Importar da Apollo" e a prévia da Steel IA montavam a busca por
caminhos diferentes. Para o mesmo segmento o modal dava 172 pessoas, a IA 625
e o site da Apollo, 17,5 mil. As causas medidas, sem gastar crédito:

- NAICS/SIC entram em E com as palavras-chave e reduzem o total. O membro
  decidiu não usá-los.
- Cargos exatos ("Diretor") encolhem a busca; como senioridade, com cargos
  similares, o Apollo casa melhor.
- Uma palavra-chave do catálogo como "health, wellness & fitness" era
  quebrada em duas pela vírgula.

## Decisão

1. Uma estratégia pura (`src/lib/integrations/apollo-search-strategy.ts`) e uma
   engine (`src/services/apollo-search-engine.service.ts`). O modal e a IA
   montam os filtros pela engine e todo pedido ao Apollo passa por
   `buildApolloSearchBody`, que aplica a estratégia. Mesma entrada, mesmo corpo.
   "Mesma entrada" inclui o mesmo `includeSimilarTitles`: a IA fixa `true`; o
   modal tem a caixa "Incluir cargos similares" e só dá o mesmo corpo com ela
   marcada (o padrão). Um cargo digitado no modal, como "Diretor", passa a
   virar senioridade: o total muda em relação ao que o modal dava antes.
2. Sem NAICS/SIC na busca, no modal, na IA e no contrato da API. As colunas do
   catálogo no banco ficam, sem uso e sem migração.
3. Palavras-chave vão em `keywordTags` (lista); cada uma é UM termo, sem
   quebra por vírgula. `keywords` (texto) segue aceito por compatibilidade.
4. Papéis de decisão ("diretor", "dono", "CEO"...) viram senioridade; os
   demais cargos ficam como cargo exato. "Presidente" fica literal.
5. Funil: total depois de cada filtro, em contagens de 0 crédito em
   sequência. Para no primeiro erro (por exemplo limite de taxa) e mostra o
   que deu certo; nunca bloqueia a busca.

## Consequências

- O total do modal e o da IA passam a ser comparáveis.
- Remover `organizationNaicsCodes`/`organizationSicCodes` e `naicsCodes`/
  `sicCodes` da resposta de `segments/resolve` muda o schema da API: é
  preciso regenerar o OpenAPI. A API pública v1 não os continha.
- O funil e os botões de ajuste (Ampliar a busca, Incluir região, Só com
  e-mail, Cargos) aparecem no modal depois de uma busca. O funil é sob
  demanda, pelo endpoint `POST .../crm/apollo/funnel` (0 crédito), e o painel
  de catálogo do admin não mostra mais NAICS/SIC.
