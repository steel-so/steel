# 0108 — Os áudios do ServiceDesk também são transcritos

- **Status:** Aceita
- **Data:** 2026-12-30
- **Decisores:** Gusttavo Castro

## Contexto

O [ADR 0106](./0106-transcricao-dos-audios-do-whatsapp.md) deixou as conversas do ServiceDesk de
fora. No chamado, o áudio continuava um player na aba WhatsApp e só `[Áudio]` no histórico, que é
o que o solicitante, o próximo agente e o copiloto leem.

## Decisão

1. **O ServiceDesk usa a mesma fila e o mesmo campo** do 0106. O módulo da conexão decide de quem
   são o interruptor, o custo e a tela avisada.
2. **O histórico do chamado recebe o texto.** A mensagem espelhada passa de `[Áudio]` para
   `[Áudio] Transcrição automática: …`.
3. **O interruptor é próprio** (`SdSettings.whatsappAudioTranscription`, ligado por padrão), porque
   há workspace com ServiceDesk e sem Comunicação.

## Consequências

- O solicitante vê no portal o texto dos áudios da conversa dele, com o aviso de que é automático.
- O áudio dos chamados vai para a OpenAI, com o mesmo preço e a mesma cota do 0106.
- O pré-atendimento e a resposta automática não esperam a transcrição: na primeira resposta, a IA
  ainda pode ver só `[Áudio]`. Revisitar se isso atrapalhar o atendimento.
