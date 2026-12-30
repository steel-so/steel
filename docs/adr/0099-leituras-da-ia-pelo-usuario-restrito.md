# 0099 — As leituras da IA usam o usuário restrito do banco

- **Status:** Aceita
- **Data:** 2026-12-29
- **Decisores:** Gusttavo Castro

## Contexto

O [ADR 0098](./0098-acesso-da-ia-ao-banco.md) criou `steel_ai_ro`, isolado por
workspace. Falta fazer as ferramentas de leitura usarem esse usuário sem mudar os
serviços, que importam um cliente do Prisma global.

## Decisão

1. **O mesmo `prisma`, dois destinos.** Dentro do escopo de leitura
   ([ADR 0097](./0097-leitura-da-ia-nao-grava.md)) ele responde pelo cliente
   restrito; fora dele, e em `runAsSystem`, pelo de sempre.
2. **O workspace vai em cada transação.** Toda consulta do cliente restrito abre
   uma transação e informa o workspace e a pessoa antes de rodar. O valor morre com
   a transação, então funciona com o PgBouncer e não vaza para outra consulta.
3. **Buscas por chave única não são agrupadas.** O Prisma junta buscas iguais
   feitas ao mesmo tempo, o que responderia dois workspaces com o valor do
   primeiro. No cliente restrito elas viram consultas separadas.
4. **Ligado por `DATABASE_URL_AI_RO`.** Sem a variável nada muda. Para desligar,
   basta tirá-la e reiniciar. Não há volta automática ao usuário do app quando uma
   permissão é negada: o isolamento sumiria quando mais importa.

## Alternativas

- **Passar o cliente como parâmetro:** centenas de arquivos.
- **Uma transação por ferramenta:** seguraria a conexão durante chamadas externas.

## Consequências

- Cada consulta faz três idas a mais ao banco.
- A busca por semelhança (`<%`) não usa o índice sob RLS: com 60 mil documentos no
  workspace, passou de 7 ms para 700 ms. O maior workspace da homologação tem 9 mil.
  Se incomodar, a saída é marcar a função do operador como `LEAKPROOF`.
- Até 5 conexões a mais por processo.
- As prévias das escritas seguem a mesma regra. As escritas ficaram para o
  [ADR 0103](./0103-escrita-da-ia-com-usuario-restrito.md).
