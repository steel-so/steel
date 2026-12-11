# 0074 — Prompt do usuário é a fonte de verdade na composição do atendimento WhatsApp

- **Status:** Aceita
- **Data:** 2026-12-11
- **Decisores:** product owner + time de engenharia

## Contexto

Na resposta automática do WhatsApp, a plataforma anexava ao prompt do
usuário frases próprias: a instrução de transferência (como e quando usar
`[[TRANSFERIR_ATENDENTE]]`), o contexto da conversa e o rótulo "Instrução
para esta resposta (o cliente clicou num botão)". Além disso, uma rede de
segurança (`replyAnnouncesHandoff`) transferia para uma pessoa quando a
resposta parecia anunciar uma transferência, mesmo sem o marcador.

O resultado confundia quem escreve o prompt: o texto que o modelo recebia
não era o que a pessoa escreveu, e a conversa era transferida sem que o
prompt pedisse. Uma tentativa de remendar isso cortando parágrafos da
resposta com o marcador descartava conteúdo útil e foi revertida.

## Decisão

Quando o prompt do usuário cita o marcador `[[TRANSFERIR_ATENDENTE]]`, ele é
a única fonte de verdade: o modelo recebe o prompt e, se houver, a instrução
do botão ou do template colada logo depois, sem frase da plataforma no meio.
Nesse caso a plataforma não acrescenta a instrução de transferência nem o
contexto da conversa, não usa o rótulo do botão e só transfere quando a
resposta traz o marcador. A mensagem de fallback continua valendo para
resposta vazia com marcador.

Prompts que não citam o marcador mantêm o comportamento anterior (instruções
internas, rede de segurança e rótulo), por compatibilidade.

A composição vive em uma função pura, `composeWhatsAppAiSystemPrompt`
(`src/services/whatsapp-ai-reply.service.ts`), usada pela resposta real,
pelo executor de avaliações (ADR 0039) e pela futura prévia "Ver prompt
final". Ferramentas, mídias, base de conhecimento, limites e as proteções do
ADR 0041 continuam sendo adicionados nos dois modos.

## Consequências

- O que o modelo recebe é previsível e pode ser mostrado ao usuário.
- Quem cita o marcador assume escrever a regra de transferência; sem ela no
  prompt, o modelo não tem como pedir uma pessoa.
- Um prompt que cita o marcador só em um exemplo também desliga as instruções
  internas; a interface deve avisar quando o prompt não cita o marcador.
- Duas formas de composição coexistem até que os prompts antigos migrem;
  revisitar e remover o modo legado quando nenhum workspace depender dele.
