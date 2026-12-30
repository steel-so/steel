# 0092 — O que a IA nunca faz sozinha

- **Status:** Aceita
- **Data:** 2026-12-29
- **Decisores:** Gusttavo Castro

## Contexto

A ADR 0021 deixou o Autopilot executar tudo, inclusive exclusões e mensagens a
clientes. A ADR 0078 abriu exceção para a importação da Apollo e o disparo de
campanha. Exclusão e mensagem enviada não têm volta, e o erro aparece para o
cliente.

## Decisão

1. **Exclusões e tudo que chega ao cliente sempre esperam uma pessoa**, no
   Autopilot e nos agentes, seja qual for o modo configurado. Isso substitui a
   parte da ADR 0021 que permitia as duas coisas.
2. A lista fica em `src/lib/ai/tools/always-confirm.ts`. Um teste falha quando
   uma tool `customerFacing` não está nela.
3. **Exceção: conectores na resposta automática do WhatsApp.** O administrador
   libera `act_run` para rodar sozinha nesse canal, onde quem pede é o próprio
   cliente. Com sinal de injeção (ADR 0041), ela também espera aprovação.
4. **Registros ligados são conferidos.** Empresa, pessoa, oportunidade, lead e
   responsável informados em tarefas, notas, pessoas e oportunidades do CRM têm
   de pertencer ao workspace.

## Consequências

- Agentes que respondiam a clientes em modo automático passam a propor a
  resposta, sem mudança na configuração salva.
- Mover chamado de fase também espera, porque a mudança avisa o solicitante.
