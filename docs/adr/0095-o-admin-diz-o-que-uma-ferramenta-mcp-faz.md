# 0095 — O admin diz o que uma ferramenta MCP externa faz

- **Status:** Aceita
- **Data:** 2026-12-29
- **Decisores:** Gusttavo Castro

## Contexto

Um servidor MCP externo descreve as próprias ferramentas: nome, texto,
parâmetros e a dica `readOnlyHint`. Tudo isso vem de fora e pode mudar depois
que o admin liberou a ferramenta.

## Decisão

1. **Só o admin classifica como consulta** (`read_only_tools`). A dica do
   servidor aparece na tela, mas não decide nada: sem a marca, a ferramenta conta
   como escrita.
2. **O que foi aprovado fica guardado.** Antes de cada chamada o Steel lista as
   ferramentas de novo e compara com o que o admin viu. Se mudou, a chamada não
   acontece e a ferramenta fica **suspensa** (`suspended_tools`).
3. **Só uma nova revisão do admin** libera uma ferramenta suspensa.
4. **Trocar a URL** do servidor zera liberações e marcas.

## Consequências

- Cada chamada custa uma listagem a mais no servidor externo.
- Uma mudança só de texto na descrição também suspende: é o texto que o modelo
  lê.
