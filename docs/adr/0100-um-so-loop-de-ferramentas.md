# 0100 — Um só loop de ferramentas para toda a IA

- **Status:** Aceita
- **Data:** 2026-12-29
- **Decisores:** Gusttavo Castro

## Contexto

Agentes, simulação, resposta do WhatsApp e chat tinham cada um o seu loop: chamar o
modelo, rodar as ferramentas, repetir. As regras de limite de rodadas e de resposta
final forçada estavam escritas quatro vezes, com diferenças.

O AI SDK traz um loop pronto: `generateText` com `tools` e `stopWhen`.

## Decisão

1. **O loop é `src/lib/ai/tool-loop.ts`**, e só ele. Cada rodada é uma chamada
   `generateText` ou `streamText` do SDK, feita pelo adaptador do provedor.
2. **As ferramentas rodam uma por vez**, na ordem em que o modelo pediu.
3. **A última rodada só aceita texto.** Se mesmo assim o modelo pedir uma
   ferramenta, quem chamou o loop recebe o pedido marcado e o recusa.
4. **Quem chama decide o resto:** permissão, aprovação, gravação e o que aparece na
   tela. O loop espera cada gravação terminar antes de seguir.

## Alternativas

- **O loop do próprio SDK, com várias etapas em um só `generateText`.** Era o plano.
  Ficou de fora por três motivos vistos no código da versão 7.1:
  - os avisos de etapa (`onStepEnd` e outros) engolem erros, e a retomada segura
    ([ADR 0096](./0096-retomada-de-execucoes-de-agentes.md)) precisa parar quando
    não consegue gravar;
  - a resposta final forçada lança `ToolChoiceViolationError` se o modelo insistir
    em uma ferramenta, o que hoje é tolerado;
  - a proteção de dados, a detecção de ataque e a troca de modelo
    ([ADR 0041](./0041-ai-guardrails-pii-injection-auto-reply-limits.md)) agem sobre
    a conversa inteira a cada chamada, e teriam de ser refeitas como middleware.
- **`ToolLoopAgent`:** é o mesmo loop com configuração fixa. Aqui modelo, ferramentas
  e limites vêm do banco a cada execução.

## Consequências

- Uma regra nova do loop é escrita e testada uma vez.
- A definição de um agente não muda: modelo, instruções, ferramentas e rodadas.
- O consumo da resposta do WhatsApp passa a contar os tokens lidos do cache, mais
  baratos. Antes eles eram cobrados pelo preço cheio.
- Funciona com os adaptadores antigos e com os do SDK, então desligar o SDK continua
  sendo só uma variável de ambiente.
