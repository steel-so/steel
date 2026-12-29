# 0088 — Gate em estágios, imagem única e smoke na homologação

- **Status:** Proposta
- **Data:** 2026-12-29
- **Decisores:** Castro

## Contexto

Do push na `main` até a homologação levava 55 min na mediana e 143 min no p90.
O CI do PR se repetia na `main`, o app era buildado cinco vezes por push e os
e2e e o piso de 95% de cobertura estavam no caminho de toda entrega.

## Decisão

Cada verificação roda uma vez, e só bloqueia o que protege um fundamento.

- **Estágio 1**, em paralelo: build da imagem (com scan), unit, lint/`tsc` e
  segurança.
- **Estágio 2**, se o primeiro passar: integration e component.
- O PR publica a imagem; o `CI Gate` verde a marca como `verified-<tree>`. A
  `main` com a mesma árvore não repete os testes, e o CD reaproveita a imagem.
- Depois do deploy, um smoke de leitura na homologação; vermelho faz rollback.
- E2E e cobertura (piso de 70%) rodam à noite, em `nightly.yml`.
- Testes sem valor de proteção foram removidos.

## Consequências

- Entrega mais curta e menos minutos de runner.
- Regressão de rota ou tela fora dos fundamentos e do smoke pode chegar à
  homologação e só aparecer na execução noturna. Revisar antes de existir
  produção.
- Push direto na `main` não tem imagem verificada e paga o CI inteiro: a
  entrega rápida passa por PR.
- A produção continua com build próprio, porque as `NEXT_PUBLIC_*` entram no
  bundle.
