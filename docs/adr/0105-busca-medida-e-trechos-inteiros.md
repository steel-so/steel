# 0105 — A busca da IA é medida e entrega trechos inteiros

- **Status:** Aceita
- **Data:** 2026-12-29
- **Decisores:** Gusttavo Castro

## Contexto

A busca ([ADR 0037](./0037-unified-knowledge-search-hybrid-pgvector.md)) nunca tinha sido
medida, e as avaliações ([ADR 0039](./0039-steel-ai-feedback-and-evals.md)) rodavam sem
ela. A primeira medição mostrou que a fonte certa vinha quase sempre, mas o modelo recebia
320 caracteres dela, em geral sem a resposta.

## Decisão

1. **Toda mudança na busca passa por `pnpm ai:rag-eval`**: 99 perguntas com a frase que as
   responde, 11 códigos soltos e 12 perguntas que a base não responde, sobre uma empresa
   fictícia (`evals/knowledge`). A busca é conferida toda noite, e as respostas aos domingos.
2. **O modelo recebe trechos inteiros**: até 8 mil caracteres por busca e 3 trechos por
   fonte. As pessoas continuam vendo o resumo curto.
3. **O significado pesa 3 vezes mais que as palavras** na fusão (`k = 10`), e o melhor
   resultado por palavras fica sempre entre os dois primeiros. Sem essa garantia, 2 dos 11
   códigos não chegavam ao modelo.
4. **O embedding passa a ser o `text-embedding-3-large`**, com 1.536 dimensões, que cabem
   na coluna atual. Ao subir, o worker refaz os vetores do modelo anterior.
5. **As avaliações do assistente e dos agentes usam a busca**, com as permissões de quem
   as rodou, e o juiz vê o que foi consultado. Nenhuma outra ferramenta roda.

| Medida | Antes | Depois |
|---|---|---|
| Fonte certa em primeiro | 82% | 86% a 89% |
| Fonte certa em primeiro, perguntas com outras palavras | 67% | 80% a 82% |
| Resposta chega ao modelo | 12% | 94% a 95% |
| Resposta final certa (GPT-6 Luna) | 34% | 94% |
| Diz que não sabe quando a base não tem | 83% | 100% |

O "antes" é a busca antiga medida com o mesmo avaliador; o "depois" são duas medições do
valor final. Os 11 códigos soltos ficam fora da tabela.

## Alternativas

- **Só mudar os pesos e manter o embedding menor:** a resposta chegava em 92% a 94%, e as
  perguntas com outras palavras pioravam. O maior custa US$ 0,13 por milhão de tokens.
- **Só significado, sem palavras:** acertava mais a primeira fonte, mas entregava menos
  respostas e dependeria do provedor para achar códigos.
- **Reordenar com outro modelo:** a fonte certa já está entre as três primeiras em todas as
  perguntas do conjunto. Não paga uma chamada a mais por busca.
- **Fine-tuning:** a OpenAI encerrou o serviço em 15/12/2026. E ele ensina jeito de
  responder, não fatos que mudam.

## Consequências

- Cada busca custa cerca de 1.400 tokens de entrada a mais que antes.
- Enquanto os vetores são refeitos, os trechos ainda não refeitos são achados só pelas
  palavras.
- O conjunto é fictício e foi escrito por um modelo. Ele compara versões; não prova a
  qualidade com os dados de um cliente. Perguntas reais entram em **Steel AI › Avaliações**.
- Um agente com a busca pode mudar de nota na trava de versão, porque agora é avaliado com
  ela.
