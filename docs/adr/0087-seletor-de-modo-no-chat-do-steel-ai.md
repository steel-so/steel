# 0087 — Seletor de modo volta ao chat do Steel AI (agente de sistema)

- **Status:** Proposta
- **Data:** 2026-12-19
- **Decisores:** Tech Lead, com o membro do produto

Emenda [0079](./0079-so-agentes-e-uma-conversa-por-agente.md) no ponto "modo é
configuração do agente". A 0079 não é reescrita.

## Contexto

Pela 0079 o modo saiu do compositor e foi para as configurações do agente. O
Steel AI, porém, é o agente de sistema: sua engrenagem só tem visual, cérebro
e memórias, sem a seção de modo. Resultado: mesmo com "Permitir o modo agente"
ligado em Ajustes > Steel Intelligence, o chat ficava preso no Ask e respondia
que não podia agir ao pedir, por exemplo, uma importação Apollo.

## Decisão

1. No chat do agente de sistema, o compositor mostra o seletor
   Ask | Build | Autopilot | Teste, respeitando os interruptores do workspace
   (`agentModeEnabled`, `autopilotEnabled`). Agentes personalizados seguem como
   na 0079: o modo é deles, e o chat mostra só o indicador e o atalho Teste.
2. Escolhemos o seletor no compositor, e não uma seção "Modo" na engrenagem,
   porque o modo do agente de sistema é por conversa (o servidor já recebe o
   modo em cada mensagem) e o agente de sistema não tem configuração de modo
   para salvar.
3. Nada muda nas garantias: Build só propõe; importação Apollo e envios
   continuam sempre com confirmação por clique; Autopilot segue desligado por
   padrão e não importa da Apollo sozinho.
4. No Ask, ao pedir uma ação, o Steel AI orienta: "Mude para Build no seletor
   abaixo da caixa de mensagem", e diz onde um administrador liga o modo agente
   (Ajustes > Steel IA).

## Consequências

- Sem migração e sem mudança de API; só interface e o texto do prompt do Ask.
- O Steel AI de sistema deixa de herdar um modo de agente: parte do modo da
  conversa (padrão Ask).
