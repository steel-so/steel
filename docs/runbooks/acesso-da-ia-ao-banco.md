# Acesso da IA ao banco

A IA usa os usuários `steel_ai_ro` e `steel_ai_rw`, isolados por workspace
([ADR 0098](../adr/0098-acesso-da-ia-ao-banco.md)). A migração cria os dois sem
login.

## Conferir antes de tudo

O usuário do app precisa ser dono das tabelas ou superusuário. Se não for, a RLS
esconde os dados do próprio app:

```sql
SELECT tableowner, count(*) FROM pg_tables WHERE schemaname = 'public' GROUP BY 1;
SELECT rolname, rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user;
```

A migração `20261231170000_ai_database_access` para antes de mudar qualquer coisa
quando outro usuário lê as tabelas sem ser dono delas (um de relatórios, por
exemplo). Dê a ele `BYPASSRLS` ou tire o acesso, e rode de novo.

## Ensaiar a migração antes da produção

Ela liga a RLS em todas as tabelas, uma por transação. Ensaie num banco restaurado
de um backup:

1. `pnpm restore:full <backupId> --target=<banco de ensaio>`
2. `DATABASE_URL=<banco de ensaio> pnpm prisma:deploy`, anotando o tempo.
3. `DATABASE_URL=<banco de ensaio> pnpm prisma migrate status` precisa responder que
   está em dia.

## Se a migração falhar no meio

O app continua funcionando: ele é dono das tabelas, e a RLS não vale para o dono.
Resolva a causa, marque a migração como desfeita e rode de novo. Ela retoma de onde
parou:

```bash
pnpm prisma migrate resolve --rolled-back 20261231170000_ai_database_access
pnpm prisma:deploy
```

Se quem falhou foi `20261231160500_steel_agent_runs_status_index`, apague antes o
índice inválido: `DROP INDEX steel_agent_runs_status_updated_at_idx;`

## Ligar as leituras pelo usuário restrito

1. Rode a conferência acima.
2. Habilite o login com uma senha nova:
   ```sql
   ALTER ROLE steel_ai_ro LOGIN PASSWORD '...';
   ```
3. Guarde `DATABASE_URL_AI_RO=postgresql://steel_ai_ro:SENHA@steel-db:5432/BANCO`
   nos segredos do ambiente. A conexão é direta: o PgBouncer do Compose só conhece
   o usuário do app.
4. Reinicie o app e o worker. São até 5 conexões por processo, além das atuais:
   confira `max_connections`.
5. Peça uma leitura à IA e procure `permission denied` no log. Se aparecer, a
   tabela está como `deny` e precisa de outra classe.

Para desligar, tire a variável e reinicie.

## Ligar as escritas, um módulo por vez

Só depois de as leituras rodarem sem `permission denied`.

1. Habilite o login:
   ```sql
   ALTER ROLE steel_ai_rw LOGIN PASSWORD '...';
   ```
2. Guarde `DATABASE_URL_AI_RW` nos segredos, com o usuário `steel_ai_rw`, e
   `AI_RW_MODULES=CRM`. Reinicie o app e o worker. São até 5 conexões a mais por
   processo.
3. Acompanhe `permission denied` e `row-level security` no log por uma semana.
4. Acrescente o próximo: `CRM,SERVICE_DESK`, depois `COMMUNICATION` (WhatsApp) e
   `WORKSPACE` (wiki, conectores e agentes).

Para voltar atrás num módulo, tire-o da lista e reinicie.

## Uma tabela nova

Na migração que cria a tabela, inclua uma linha:

| A tabela | Linha |
| --- | --- |
| tem `workspace_id` | `SELECT ai_access.allow('tabela');` |
| pertence a outra tabela | `SELECT ai_access.allow_child('tabela', 'coluna_fk', 'tabela_pai');` |
| pertence a uma pessoa | `SELECT ai_access.allow_own('tabela', 'user_id');` |
| é igual para todos os clientes | `SELECT ai_access.share('tabela');` |
| guarda credencial, ou a IA não precisa dela | `SELECT ai_access.deny('tabela');` |

Na dúvida, use `deny`.

Se a tabela guarda uma credencial e a IA precisa do resto, esconda a coluna na mesma
transação e acrescente-a em `HIDDEN` (`src/lib/ai/tenant-client.ts`):
`SELECT ai_access.hide('tabela', ARRAY['encrypted_token']);`

Ao criar uma coluna numa tabela que já esconde outra, rode
`SELECT ai_access.regrant();` na mesma migração.

Se uma ferramenta da IA grava nela, acrescente as operações que ela usa:
`SELECT ai_access.allow_write('tabela', 'INSERT, UPDATE');`

## Depois de restaurar um backup

`pnpm restore:full` já cuida disso. Num restore feito à mão com `pg_restore`,
crie os papéis antes (bloco `CREATE ROLE` da migração
`20261231170000_ai_database_access`) e rode depois:

```sql
SELECT ai_access.regrant();
```

## Desligar o isolamento de uma tabela

```sql
ALTER TABLE tabela DISABLE ROW LEVEL SECURITY;
REVOKE ALL ON tabela FROM steel_ai_ro, steel_ai_rw;
```

Faça as duas coisas: sem a política, a permissão mostraria todos os workspaces.
