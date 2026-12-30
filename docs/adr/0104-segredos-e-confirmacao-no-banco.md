# 0104 — Segredos e confirmação humana garantidos pelo banco

- **Status:** Aceita
- **Data:** 2026-12-29
- **Decisores:** Gusttavo Castro

## Contexto

Os usuários do banco usados pela IA ([ADR 0098](./0098-acesso-da-ia-ao-banco.md),
[ADR 0103](./0103-escrita-da-ia-com-usuario-restrito.md)) liam colunas de credencial
das tabelas permitidas. E a confirmação humana ([ADR 0078](./0078-campanha-por-conversa.md),
[ADR 0092](./0092-o-que-a-ia-nunca-faz-sozinha.md)) dependia só do código.

## Decisão

1. **Credencial fica invisível, coluna por coluna** (`ai_access.hide`), mesmo cifrada.
   O cliente da IA omite essas colunas, e quem chama o provedor busca a credencial com
   `runAsSystem`.
2. **O banco confere a confirmação.** Disparar campanha, importar da Apollo e gravar
   mensagem de WhatsApp exigem uma `AiPendingAction` da ferramenta certa, confirmada por
   uma pessoa e ainda não concluída. O Autopilot não conta.
3. **O envio de WhatsApp confere antes de enviar**, porque a mensagem sai antes de ser
   gravada.
4. **Do agente, a IA só muda a rotina.** Dono, instruções e alcance ficam fora, e ela não
   aceita o agente no lugar do dono.
5. **Só com o usuário de escrita configurado, as leituras usam ele**, e não o do app.

## Alternativas

- **Bloquear a tabela inteira:** a IA precisa do status das conexões.
- **Conferir só no código:** é o que já havia, e um defeito numa ferramenta bastaria.

## Consequências

- Uma coluna nova de credencial precisa de `ai_access.hide` e entra em `HIDDEN`
  (`src/lib/ai/tenant-client.ts`). Um teste falha quando falta.
- Uma coluna nova em tabela com credencial precisa de `SELECT ai_access.regrant();` na
  migração. Outro teste falha quando falta.
- A regra vale para os módulos em `AI_RW_MODULES`. Nos demais, a confirmação continua
  garantida pelo código.
