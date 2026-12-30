# 0103 — A IA grava com um usuário restrito do banco

- **Status:** Aceita
- **Data:** 2026-12-29
- **Decisores:** Gusttavo Castro

## Contexto

As leituras da IA já podem usar um usuário isolado por workspace
([ADR 0099](./0099-leituras-da-ia-pelo-usuario-restrito.md)). As escritas seguiam
pelo usuário do app, que alcança todas as tabelas de todos os clientes.

## Decisão

1. **As ferramentas de escrita usam `steel_ai_rw`**, pelo mesmo `prisma` e com o
   workspace informado em cada transação.
2. **Só as tabelas e operações usadas.** A lista saiu de rodar todas as ferramentas
   num banco real e anotar o que cada uma gravou: 38 tabelas. Leads, por exemplo,
   podem ser criados e alterados, mas não apagados. Usuários, membros, workspaces e
   credenciais ficam de fora.
3. **As reações do Steel saem do escopo.** Webhooks, automações, avisos, índice de
   busca, histórico, SLA e custo rodam com `runAsSystem`: são código nosso reagindo a
   uma mudança já feita, não algo que o modelo escolhe.
4. **Ligado por módulo.** Precisa de `DATABASE_URL_AI_RW` e do módulo em
   `AI_RW_MODULES`. Sem um dos dois, nada muda.

## Alternativas

- **Permitir escrita em todas as tabelas do workspace:** menos manutenção, mas uma
  ferramenta com defeito poderia mudar permissões e configurações.
- **Voltar ao usuário do app quando faltar permissão:** a proteção sumiria quando mais
  importa.

## Consequências

- Uma ferramenta nova que grave em outra tabela precisa de
  `SELECT ai_access.allow_write('tabela', 'INSERT, UPDATE');` na migração. Um teste roda
  todas as ferramentas com esse usuário e falha quando falta.
- Uma reação nova, disparada em segundo plano por um serviço que a IA usa, precisa de
  `runAsSystem`.
- As chaves estrangeiras não passam pela política: apontar um registro próprio para o
  de outro workspace continua barrado só pelo serviço.
- Até 5 conexões a mais por processo.
