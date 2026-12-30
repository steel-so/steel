# 0098 — A IA lê o banco com um usuário próprio, isolado por workspace

- **Status:** Aceita
- **Data:** 2026-12-29
- **Decisores:** Gusttavo Castro

## Contexto

O Steel usa um único usuário no banco, superusuário e dono das tabelas. A
separação entre workspaces depende de cada consulta filtrar por `workspace_id`.
Para as telas isso é coberto por testes e revisão; para a IA, que escolhe
argumentos a partir de textos de terceiros, queremos uma segunda barreira que não
dependa do nosso código.

## Decisão

1. **Dois usuários do banco**, `steel_ai_ro` (só leitura) e `steel_ai_rw`, sem
   superusuário nem `BYPASSRLS`. Nascem sem login e sem senha.
2. **Uma política por tabela** (RLS): só aparecem linhas do workspace informado em
   `app.workspace_id`. Sem workspace informado, nenhuma linha aparece.
3. **Cada tabela tem uma classe**, em `ai_access.tables`: `allow`, `share` (igual
   para todos) ou `deny`. Login, sessões, tokens de API, senhas de e-mail e
   registros da plataforma são `deny`: a IA não tem acesso nem para ler.
4. **Tabela nova precisa de classe na própria migração**, com
   `SELECT ai_access.allow('tabela')` ou uma das variantes. Um teste falha quando
   falta.
5. **O app não muda.** Ele é dono das tabelas e a RLS é ligada sem `FORCE`.
6. **Quem saiu do workspace continua visível para ele** (`ai_access.people`):
   registros antigos apontam para essas pessoas.

## Alternativas

- **`SET ROLE` na conexão do app:** esquecer o comando deixaria a IA como dona do
  banco. Com um usuário próprio, esquecer o workspace mostra zero linhas.
- **RLS para o app inteiro:** ganho maior, mas muda todas as consultas do Steel.
- **Permissão por coluna:** o Prisma lê todas as colunas por padrão.

## Consequências

- A política separa workspaces, não pessoas. Dentro do workspace, quem pode ver o
  quê continua sendo decidido pelos serviços.
- `steel_ai_rw` ainda só lê; as escritas entram por módulo, mais tarde.
- Papéis não fazem parte do backup. `pnpm restore:full` cria os papéis antes e
  devolve as permissões depois.
