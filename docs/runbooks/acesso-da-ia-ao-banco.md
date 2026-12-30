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
