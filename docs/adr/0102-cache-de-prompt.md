# 0102 — O prompt da IA fica estável para o provedor reaproveitar

- **Status:** Aceita
- **Data:** 2026-12-29
- **Decisores:** Gusttavo Castro

## Contexto

O provedor guarda o começo de cada pedido e cobra de 5% a 10% do preço quando o
próximo começa igual. Guardar custa 25% a mais. A OpenAI guarda sempre; o Claude,
só quando pedimos.

O chat pagava para guardar e quase nunca lia. Medido no GPT-6 Luna e no GPT-6.1
Terra, com o prompt real (3,8 mil tokens):

| O que mudou entre duas chamadas | Lido do cache |
| --- | --- |
| Só o histórico cresceu | 98% |
| A hora no prompt | 0 |
| Uma ferramenta a mais na lista | 0 |
| Uma frase a mais no fim do prompt | 0 |

## Decisão

1. **A hora vai em cada mensagem, não no prompt.** Vem da data em que a mensagem foi
   gravada, então ela é reenviada igual nos turnos seguintes.
2. **A lista de ferramentas só cresce durante uma resposta.** Antes era refeita, em
   outra ordem, a cada rodada.
3. **O aviso sobre dados mascarados entra sempre** que o mascaramento está ligado, e
   não só depois do primeiro dado encontrado.
4. **Só o loop de ferramentas pede cache.** Chamadas avulsas (título, classificação,
   resumo) dizem à OpenAI para não guardar, e deixam de pagar por isso.
5. **A cobrança acompanha:** gravação do Claude com preço próprio e o adicional da
   OpenAI para pedidos acima de 272 mil tokens, calculado por chamada.

## Consequências

- Do segundo turno em diante, a entrada custa cerca de 10 vezes menos: de US$ 0,0050
  para US$ 0,0005 no Terra.
- O cache se perde quando a seleção de ferramentas muda de uma mensagem para outra.
  Ela depende do assunto e evita oferecer ações que ninguém pediu, o que vale mais
  que a economia.
- Também se perde quando um procedimento muda de etapa, porque o texto dele fica no
  prompt, e quando uma conversa longa começa a descartar mensagens antigas.
- No Claude o cache só existe pelo adaptador do AI SDK e ainda não foi medido com
  chamada real.
