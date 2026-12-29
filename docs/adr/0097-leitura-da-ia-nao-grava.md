# 0097 — Uma ferramenta de leitura da IA não grava no banco

- **Status:** Aceita
- **Data:** 2026-12-29
- **Decisores:** Gusttavo Castro

## Contexto

As ferramentas de leitura chamam os mesmos serviços das telas, e alguns gravavam
ao ler: criavam a configuração do ServiceDesk, expiravam aprovações vencidas e
avisavam as pessoas, renovavam token de rede social. Nada impedia que uma
mudança futura num serviço fizesse uma leitura da IA gravar outra coisa.

## Decisão

1. **Escopo de leitura.** Toda ferramenta de leitura roda dentro de
   `runReadOnly` (`src/lib/db-scope.ts`). Nesse escopo o cliente do Prisma recusa
   qualquer operação que não seja de leitura, inclusive SQL direto que grave, e
   registra `db_scope.write_refused` no log.
2. **Saída explícita para o próprio Steel.** Log de acesso, custo de IA, token
   renovado, chave recusada e a linha padrão de configuração usam `runAsSystem`.
   Nunca vale para algo pedido pelo usuário ou pelo modelo.
3. **A leitura não expira aprovação.** Um pedido vencido aparece como expirado
   para a IA, mas só muda no banco, com os avisos, quando alguém abre o chamado.

## Alternativas

- **Só corrigir os serviços:** não impede a próxima gravação.
- **Só um usuário do banco sem escrita:** é o próximo passo e a garantia mais
  forte, mas precisa destas leituras já limpas.

## Consequências

- Uma leitura nova que grave falha para a IA em vez de gravar em silêncio.
- Um teste roda todas as ferramentas de leitura num Postgres real e falha quando
  uma delas tenta gravar.
- As prévias das ferramentas de escrita usam o mesmo escopo, e outro teste roda
  todas elas.
- A trava é da aplicação: `$queryRaw` é avaliado pelo texto do SQL. Uma função do
  banco que grave só é barrada pelo usuário sem escrita.
