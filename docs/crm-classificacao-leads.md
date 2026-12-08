# CRM — classificação e pontuação automática de leads

Cada lead tem uma **temperatura** e um **score**. Os dois são calculados
sozinhos a partir de **sinais de interesse** e podem ser editados à mão.

## Temperatura

| Temperatura | Significado | Sinais que levam até ela |
| --- | --- | --- |
| Frio (`COLD`) | sem interesse identificado | nenhum sinal, recusa comercial, silêncio prolongado |
| Morno (`WARM`) | interagiu com o conteúdo | resposta no WhatsApp, abertura/clique/assinatura de newsletter, `lead_viewed`, `lead_clicked` |
| Quente (`HOT`) | demonstrou interesse no produto | `product_interest` |
| Qualificado (`QUALIFIED`) | pediu informações comerciais | `info_requested`, `price_requested`, `demo_requested`, `proposal_requested` |

A temperatura é a **dobra cronológica** dos sinais do lead
(`crm_lead_signals`, `temperatureFromSignals` em `src/lib/crm-lead-signals.ts`):
cada sinal sobe o lead até o nível dele, nunca desce; `no_interaction` desce
um nível e `commercial_refusal` volta a Frio. Interesse posterior à recusa
reaquece o lead.

## Score

Cada sinal soma pontos pelas **regras de pontuação** do workspace (Configurações
> CRM > Regras de lead; os sinais aparecem como eventos). Sem regra para o sinal,
vale o peso padrão (`DEFAULT_SIGNAL_POINTS`); regra desligada vale zero.
Cada evento pontua uma vez (`crm_lead_score_events`), então reprocessar uma
mensagem não duplica pontos. Ausência de interação e recusa têm pontos
negativos; o score nunca fica abaixo de zero.

## De onde vêm os sinais

- **WhatsApp**: toda mensagem recebida conta como resposta (uma vez por dia por
  conversa). A mesma chamada de IA da análise de sentimento
  (`whatsapp-sentiment`) devolve também os sinais comerciais, lendo a mensagem
  com as últimas da conversa como contexto. Sem IA configurada, cota esgotada
  ou resposta inválida, um leitor por palavras-chave (`detectCommercialSignals`)
  cobre o básico. Casa o lead por pessoa vinculada ou pelos 8 últimos dígitos
  do telefone.
- **E-mail/newsletter**: aberturas, cliques e assinaturas classificam o lead
  mesmo sem regra de pontos (os pontos continuam vindo das regras do bridge).
- **Inatividade**: o job `crm-lead-inactivity` marca `no_interaction` nos leads
  abertos sem interação há 30 dias.

Leads ganhos, perdidos ou excluídos não recebem sinais.

## Edição manual

`PATCH .../crm/leads/{id}` aceita `score` e `temperature`. Editar à mão **trava**
o valor: os sinais continuam sendo registrados (e os pontos guardados), mas não
mexem no valor travado. `scoreAuto: true` e `temperatureAuto: true` devolvem ao
automático, recalculando a partir das regras e dos sinais. Na tela de leads a
temperatura tem um seletor na tabela e, na ficha, um bloco de classificação com
o score editável.

## Fora do escopo desta entrega

Visualizações e cliques de páginas/propostas (`lead_viewed`, `lead_clicked`)
já são sinais válidos e têm regra, mas ainda não há emissor: o rastreamento de
links de e-mail está em outra frente.
