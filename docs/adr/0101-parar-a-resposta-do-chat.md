# 0101 — Parar a resposta do chat interrompe também no servidor

- **Status:** Aceita
- **Data:** 2026-12-29
- **Decisores:** Gusttavo Castro

## Contexto

O botão "Parar" do Steel AI só fechava a conexão do navegador. O servidor seguia até
o fim: no Autopilot, ainda criava e alterava registros depois do clique. Também era
possível ter duas respostas ao mesmo tempo na mesma conversa.

## Decisão

1. **Uma resposta por conversa de cada vez.** Quem responde segura uma trava no
   Redis (`ai:chat:turn:<conversa>`) e a renova a cada segundo. Uma mensagem nova
   enquanto isso recebe `409`, e a tela devolve o texto ao campo. Se o servidor cair,
   a trava some em 30 segundos.
2. **"Parar" marca a trava** (`POST .../conversations/<id>/stop`), o que funciona
   em qualquer réplica. Quem responde cancela a chamada ao modelo, não inicia mais
   nenhuma ferramenta e encerra. O mesmo vale para agentes chamados por "@".
3. **O pedido só responde quando a resposta terminou.** Uma ferramenta que já estava
   rodando termina antes: interromper uma escrita no meio seria pior.
4. **O que foi escrito fica.** O texto parcial é salvo e o consumo é estimado, porque
   o provedor cobra a chamada cancelada mas não informa quanto.
5. **Sair da tela não para.** A resposta termina e fica salva, como antes.
6. **Sinal de vida a cada 15 segundos** no stream, para um proxy não derrubar a
   conexão enquanto uma ferramenta demora.

## Alternativas

- **Parar quando a conexão cai:** quem troca de página perderia a resposta, e uma
  falha de rede interromperia um Autopilot no meio.
- **Aviso por pub/sub do Redis:** chega antes, mas exige uma conexão a mais por
  réplica. Um segundo de espera não faz diferença aqui.

## Consequências

- Com o Redis fora do ar o chat continua, sem a trava e sem "Parar" no servidor.
- Cancelar uma chamada não conta como falha do provedor nem aciona a troca de modelo.
