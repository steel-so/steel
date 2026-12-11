# 0075 — Transferência para atendente é silenciosa no atendimento WhatsApp

- **Status:** Aceita
- **Data:** 2026-12-11
- **Decisores:** product owner + time de engenharia

## Contexto

O [ADR 0074](0074-prompt-do-usuario-e-a-fonte-de-verdade-no-atendimento-whatsapp.md)
fez o prompt do usuário a fonte de verdade do conteúdo da resposta. Na
prática, o modelo escreve uma frase junto do marcador
`[[TRANSFERIR_ATENDENTE]]` ("Claro! A Viviane te chama por aqui...") e essa
frase chegava ao cliente, às vezes duplicada com outra mensagem do fluxo.
Também havia casos em que o modelo dizia que ia transferir e esquecia o
marcador, ou em que a falha no envio do texto abortava a resposta antes de a
conversa mudar de estado: o cliente ouvia "vou transferir" e ninguém era
chamado.

## Decisão

O ADR 0074 continua valendo para o conteúdo: o prompt do usuário manda no
que o modelo diz e na regra de quando transferir. Este ADR só ajusta quem
garante a entrega da transferência e o silêncio dela, sem reescrever o 0074.

A transferência é sempre silenciosa e não tem chave de configuração:

1. Se a resposta do modelo contém `[[TRANSFERIR_ATENDENTE]]`, todo o texto é
   descartado. Nada é enviado ao cliente e a plataforma sempre executa a
   transferência: a conversa sai de "IA atendendo" (`aiActive=false`,
   `aiHandoff=true`, `IN_PROGRESS`) e segue o fluxo atual (fila, distribuição
   automática, notificações, evento do agente).
2. Rede de segurança obrigatória: se o texto anuncia claramente a
   transferência a uma pessoa ou equipe ("vou transferir para um
   atendente", "te transfiro para a equipe", "vou passar para o time comercial") e o marcador faltou, a plataforma transfere também,
   em silêncio, descartando o texto. A regra é conservadora
   (`replyAnnouncesTransfer`): exige verbo de transferência ligado a um
   papel ou equipe (atendente, time, especialista...). Nome próprio ("a
   Viviane") não conta, pois se confunde com produtos e marcas ("o Mercado
   Pago"): nesse caso vale o marcador. Também não dispara em menção em terceira pessoa ("A Viviane
   explica depois"), promessas de outras ações nem portabilidade de número.
   Vale mesmo quando o prompt cita o marcador (antes a rede ficava desligada
   nesse caso).
3. Sem marcador nem anúncio claro, o comportamento não muda. O texto de
   transferência antigo (`HANDOFF_FALLBACK_MESSAGE`) segue usado apenas em
   guardrail e nas heurísticas legadas (prompts sem marcador); se o envio
   desse texto falhar, a transferência é executada mesmo assim.
4. O avaliador de qualidade (ADR 0039) aplica a mesma função
   (`replyHandsOffSilently`); a saída avaliada de uma transferência é um
   texto fixo indicando que nada foi enviado ao cliente.

## Consequências

- O cliente nunca recebe a frase de transferência escrita pelo modelo, e a
  conversa sempre chega a uma pessoa quando o modelo decide transferir.
- Prompts que dependiam do cliente ler uma mensagem junto da transferência
  precisam enviá-la por outro meio (botão, template ou regra do atendente).
- Um falso positivo da rede de segurança tira a conversa da IA sem avisar o
  cliente; por isso a regex é estreita e testada com casos negativos.
- O aviso do editor e o "Ver prompt final" deixam de dizer que o texto com o
  marcador é enviado.
- Revisitar se aparecerem falsos positivos em produção.
