# Migrations do Prisma: prefixos de data repetidos

## A regra

Cada pasta em `prisma/migrations` tem um prefixo de 14 dígitos (`YYYYMMDDHHMMSS`).
**Uma migration nova nunca reaproveita o prefixo de outra.** O `prisma migrate
deploy` aplica as pastas em ordem alfabética do nome inteiro; com o prefixo
repetido, quem decide a ordem é o texto depois do `_`, e ninguém escolheu isso.

O guard `pnpm migrations:check` (`scripts/check-migration-prefixes.ts`, regra
em `src/lib/migration-prefixes.ts`, teste em
`src/lib/__tests__/migration-prefixes.test.ts`) falha quando uma pasta nova
repete um prefixo. Ele roda no job "Lint & Type Check" do `ci.yml`.

Se o guard acusar, **renomeie a pasta nova** (o `pnpm prisma migrate dev` já
gera um timestamp único). Nunca renomeie nem edite uma pasta já aplicada:
homologação e produção guardam o nome e o checksum de cada uma em
`_prisma_migrations`, e mudar qualquer um dos dois quebra o histórico.

## Os 12 prefixos legados

Doze prefixos já se repetiam quando o guard entrou. Eles estão numa allowlist
fechada (`LEGACY_DUPLICATE_PREFIXES`), com a quantidade de pastas de cada um:
acrescentar mais uma pasta a um deles também falha. Nenhum prefixo novo entra
na lista.

| Prefixo | Pastas | Ordem de aplicação |
| --- | --- | --- |
| `20261015113509` | 2 | `campaign_update_site_destinations`, `site_blog_collections` |
| `20261021120000` | 2 | `whatsapp_ai_campaigns`, `workspace_allowed_ips` |
| `20261029154114` | 2 | `nov_s2_major_incident_tables`, `nov_z3_whatsapp_flows` |
| `20261030120000` | 3 | `nov_a5_procedures`, `nov_ai_actions_connectors`, `nov_cadence_followups_tracking_idempotency` |
| `20261030140740` | 2 | `nov_meta_followups_lite_price`, `nov_sd_followups_monitoring_status` |
| `20261031020000` | 2 | `nov_meta_channels`, `nov_site_widget` |
| `20261031140000` | 4 | `remove_crm_meeting_booking`, `remove_pwa_push`, `remove_sd_remote_access`, `remove_whatsapp_catalog_ecommerce` |
| `20261031190000` | 3 | `nov_pix_abacatepay_boleto_charges`, `remove_instagram_messenger_channels`, `remove_social_x_linkedin` |
| `20261111150000` | 2 | `documents_analytics`, `documents_legacy_links` |
| `20261113120000` | 3 | `detractor_crm_retention`, `sd_requester_whatsapp_templates`, `zap_chat_ux` |
| `20261113150000` | 2 | `cadastro_unico`, `ticket_from_conversation` |
| `20261119150000` | 5 | `bio_links`, `crm_banners`, `crm_segments`, `google_presence`, `site_seo_tracking` |

Parte dos prefixos tem mais de duas pastas (três, quatro e cinco).

## Análise da ordem

Para cada grupo, comparou-se o que cada pasta cria, altera, apaga e referencia
(tabelas, tipos enum, índices, chaves estrangeiras, `INSERT`/`UPDATE`), e se
alguma pasta toca um objeto criado depois por uma migration que roda depois
dela.

**Resultado: a ordem é segura nos 12 grupos.** Dentro de cada grupo, as pastas
mexem em conjuntos de tabelas e tipos disjuntos: nenhuma cria o que a outra
altera, nenhuma apaga o que a outra usa, nenhuma altera o mesmo enum e nenhuma
altera a mesma tabela. Os nomes de coluna em comum (`created_by_id`,
`description`, `connection_id`, `idempotency_key`...) estão em tabelas
diferentes. Todas as tabelas que as pastas alteram ou referenciam foram
criadas por migrations de timestamp anterior.

Os três pontos que mereceram leitura manual:

- `20261031140000`: só `remove_crm_meeting_booking` mexe em `NotificationKind`
  (recria o tipo trocando `_old` por `_new`); as outras três só apagam tabelas
  e tipos que nenhuma irmã referencia.
- `20261031190000`: `remove_instagram_messenger_channels` apaga
  `whatsapp_social_comments` e o tipo `WhatsAppChannel`, ambos criados por
  `20261031020000_nov_meta_channels`, que tem timestamp anterior. A irmã
  `nov_pix_abacatepay_boleto_charges` não os usa.
- `20261113150000`: as duas pastas citam `crm_people`/`crm_person_id`, mas só
  como chave estrangeira para uma tabela antiga, em tabelas diferentes
  (`sd_contacts`/`sd_customers`/`whatsapp_contacts` contra `sd_tickets`).

Nenhum bug de ordenação foi encontrado, e por isso nenhuma pasta foi mexida.
Cada migration roda na sua própria transação, então um `ALTER TYPE ... ADD
VALUE` de uma pasta não interfere nas irmãs.

Os arquivos de uma pasta antiga nunca mais são editados; uma correção entra
como migration nova, com prefixo único.

## Toda tabela nova declara o acesso da IA

A migração que cria uma tabela inclui uma linha `SELECT ai_access....`, que diz se
a IA pode lê-la e como ela é separada por workspace ([ADR 0098](../adr/0098-acesso-da-ia-ao-banco.md)).
Sem ela, o teste `ai-database-access.test.ts` falha. As opções estão em
[Acesso da IA ao banco](../runbooks/acesso-da-ia-ao-banco.md).
