# 0091 — A origem do texto decide se a IA pode agir sozinha

- **Status:** Aceita
- **Data:** 2026-12-29
- **Decisores:** Gusttavo Castro

## Contexto

A ADR 0041 manda uma escrita automática para aprovação quando o detector
reconhece uma tentativa de injeção. Um detector sempre pode errar, porque uma
ordem pode ser escrita sem nenhuma palavra suspeita. A proteção não pode
depender de reconhecer o ataque.

## Decisão

1. **Quem leu conteúdo externo não escreve sozinho.** Depois de ler texto
   escrito fora do time, toda escrita da execução ou da conversa espera uma
   pessoa, inclusive no Autopilot e nas tools em modo automático. O detector da
   ADR 0041 continua como sinal extra.
2. **A marca vem do servidor.** O resultado de cada tool leva `origin`,
   definido por `src/lib/ai/tools/origin.ts`. Tool fora da lista de internas é
   externa, e resultado sem marca também.
3. **Também contam como externos:** dados do evento que iniciou um agente,
   anexos, imagens, chamados no copiloto e tudo que vem de servidor MCP ou
   conector.
4. **A marca acompanha a execução** em `steel_agent_runs.external_sources`, vai
   para os agentes chamados e volta com a resposta deles.
5. **Memória** salva depois de ler conteúdo externo pede confirmação, porque
   seria lida em todas as conversas seguintes.

## Consequências

- Mais confirmações: quase toda consulta a registro conta como externa. A
  quantidade deve ser medida antes de afrouxar qualquer tool.
- Conversas anteriores a esta versão contam como externas enquanto os
  resultados antigos estiverem no histórico enviado ao modelo.
- A resposta automática do WhatsApp segue a regra da ADR 0041: lá todo texto é
  do cliente, e o limite certo é quais tools ela pode usar.
- O servidor MCP público avisa que o resultado traz texto de terceiros, mas não
  controla o que o aplicativo externo faz com ele.
