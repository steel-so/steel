# 0096 — Uma execução de agente interrompida é retomada sem repetir escrita

- **Status:** Aceita
- **Data:** 2026-12-29
- **Decisores:** Gusttavo Castro

## Contexto

Uma execução de agente só era salva quando parava para pedir aprovação. Se o
worker caísse no meio, por um deploy por exemplo, ela ficava em `RUNNING` para
sempre, e executar de novo poderia repetir o que já tinha sido feito.

## Decisão

1. **Posse com prazo.** Quem executa guarda um token e um prazo de 2 minutos
   (`lease_token`, `lease_until`), renovado a cada 30 segundos. Só o dono do token
   salva andamento; quem o perdeu para antes da próxima escrita.
2. **Andamento salvo a cada resposta do modelo** em `steel_agent_runs.state`.
3. **A escrita é registrada antes de acontecer.** Se o worker cair entre o
   registro e o resultado, ninguém sabe se ela foi feita: a execução termina como
   falha, e o responsável é avisado para conferir. Ela nunca é repetida.
4. **O que é seguro continua**: leituras são refeitas, uma proposta já criada é
   reaproveitada e um agente delegado segue de onde parou.
5. **Quem retoma é o tick** de um minuto. Ele também pega a execução cujas ações
   já foram decididas mas que não voltou à fila. Depois de 3 retomadas, desiste.
6. **O estado tem versão.** Uma versão do Steel que encontra um estado mais novo
   do que conhece encerra a execução em vez de adivinhar.

## Alternativas

- **Nova tentativa do BullMQ:** repete a execução inteira, com as escritas.
- **Chave de idempotência em cada ferramenta:** são dezenas de serviços, e o
  modelo consultado de novo gera outra chamada, com outra chave.

## Consequências

- Uma gravação a mais por resposta do modelo e duas por escrita automática.
- Execuções presas de versões anteriores são encerradas como falha depois de uma
  hora sem movimento.
- As simulações continuam sem retomada: nada nelas grava.
