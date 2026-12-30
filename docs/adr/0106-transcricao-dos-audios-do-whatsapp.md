# 0106 — Os áudios do WhatsApp são transcritos e guardados na mensagem

- **Status:** Aceita
- **Data:** 2026-12-30
- **Decisores:** Gusttavo Castro

## Contexto

O áudio era um player sem texto: não dava para ler a conversa por cima, e o PDF trazia só
`[áudio]`. A resposta automática já transcrevia, mas jogava o texto fora depois de responder.

## Decisão

1. **O texto fica na mensagem** (`transcript` e `transcript_status`), e todo leitor usa o
   mesmo: tela, exportações, arquivamento, copiloto, chamado e Steel AI.
2. **Enviados e recebidos são transcritos por uma fila própria**, depois que o arquivo está
   salvo. Falhar na transcrição nunca atrasa nem derruba a mensagem.
3. **Vem ligada**, com um interruptor por workspace, e depende do Steel AI ligado, de chave da
   OpenAI e de cota. Quem atende também pode pedir a transcrição de um áudio antigo.
4. **O texto aparece sempre como "Transcrição automática"**, inclusive nos arquivos, para
   ninguém o tomar pela palavra exata do cliente.
5. **O formato vem do conteúdo do arquivo**, não do nome.

## Consequências

- Procurar, resumir e arquivar um atendimento por áudio passa a funcionar como por texto.
- O áudio de todo workspace com Steel AI ligado vai para a OpenAI, a US$ 0,0045 por minuto
  antes da margem, dentro da cota mensal.
- AAC e AMR não são aceitos pela API e ficam como "Não foi possível transcrever".
- Ficam de fora: conversas do ServiceDesk, grupos, sentimento a partir do áudio e transcrição
  em massa de conversas antigas. Revisitar se houver pedido.
