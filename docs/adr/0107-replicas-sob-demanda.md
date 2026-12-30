# 0107 — Réplicas do app ligam e desligam conforme a carga

- **Status:** Aceita
- **Data:** 2026-12-30
- **Decisores:** product owner + time de engenharia

## Contexto

As três réplicas da [ADR 0038](./0038-app-replicas-behind-nginx-upstream.md)
ficam ligadas o tempo todo. Na homologação (10 vCPU, 7,9 GB), a carga do host
fica em torno de 0,5 e cada réplica ocupa de 1,2 a 1,4 GB: sobram 1,6 GB para
banco, Redis, MinIO, worker e o runner do GitHub, que mora no mesmo servidor.
Em 30/12/2026 o `pnpm install` do job de migrations estourou a memória
(exit 137) e o systemd parou o serviço do runner junto.

O product owner pediu uma réplica fixa, com a segunda e a terceira subindo
sozinhas conforme a demanda.

## Decisão

**O `scripts/autoscale.sh`, chamado pelo cron a cada minuto, liga e desliga as
réplicas 2 e 3 pela CPU. As migrations rodam de dentro da imagem já
construída, sem instalar dependências no servidor.**

### Quando liga e desliga

| Regra | Padrão | Variável no `.env` |
| ----- | ------ | ------------------ |
| Mínimo ligado | 2 (o CD grava 1 na homologação) | `STEEL_REPLICAS_MIN` |
| Máximo ligado | 3 | `STEEL_REPLICAS_MAX` |
| Liga mais uma | média ≥ 60% por 1 min | `STEEL_SCALE_UP_CPU`, `STEEL_SCALE_UP_SECONDS` |
| Desliga uma | média < 20% por 15 min | `STEEL_SCALE_DOWN_CPU`, `STEEL_SCALE_DOWN_SECONDS` |
| RAM disponível para ligar | 1.536 MB | `STEEL_SCALE_MIN_FREE_MB` |
| Tempo para terminar o que está em curso | 120 s | `STEEL_SCALE_DRAIN_SECONDS` |

- **100% é um núcleo inteiro, não o host.** Cada réplica é um processo Node, que
  satura um núcleo, e o compose não limita CPU. Pela CPU do host, uma réplica
  travada em 100% apareceria como 10%. A medida é a média exata desde a rodada
  anterior (`cpu.stat` do cgroup), só das réplicas saudáveis.
- Uma réplica recém-ligada só conta depois de saudável e com um minuto inteiro
  medido; o esforço de subir não puxa outra.
- Não desliga se a média das que sobram passaria do limite de ligar.
- A réplica 1 (`nextjs-app`) nunca é desligada: a sonda da página de status
  aponta para ela. Se alguém a parou à mão (num restore, por exemplo), o
  script não mexe em nada até ela voltar.

### Onde roda

| Opção | Por que sim ou não |
| ----- | ------------------ |
| Container no compose | precisa do socket do Docker montado, o que dá controle do host a um processo sempre ligado |
| Timer do systemd do usuário | só roda sem login com `linger`, que exige root |
| **Crontab do `stratus`** | já existe no servidor, volta sozinho no boot e usa o acesso ao Docker que o usuário já tem |

O deploy copia o script e grava a linha do crontab; ninguém instala à mão. O
script só executa `docker start` e `docker stop`: não escolhe imagem nem lê
segredo. Kubernetes foi descartado: o plano de controle consumiria a memória
que se quer liberar, num host só.

### Sem requisição perdida

- **Desvio antes de parar.** Ao receber o `SIGTERM`, o Next continua atendendo
  pelas conexões que o nginx mantém abertas, e o que está em curso é cortado
  quando o prazo acaba. Por isso o script cria
  `/var/www/steel/.draining/<serviço>` antes: o nginx vê o arquivo a cada
  requisição e usa o upstream sem aquela réplica, sem precisar de reload. O
  mesmo vale para uma réplica que ainda está subindo.
- **Três tentativas em vez de duas.** Com duas réplicas paradas, o nginx podia
  esgotar as duas tentativas nelas e responder 502.
- **`max_fails=0` na réplica 1.** Tirar da rotação a única ligada transformaria
  três erros em 10 s fora do ar.
- As regras do nginx são instaladas por root. **Enquanto não estiverem no
  servidor, o script mantém todas as réplicas ligadas**, como antes.

### Deploy

- O deploy e o script usam o mesmo lock: um nunca age durante o outro.
- Ficam ligadas tantas réplicas quantas a carga pedia antes. Havendo uma
  desligada, ela sobe primeiro na versão nova e cobre a troca das outras. Com
  uma réplica só, a versão nova é testada antes de tocar na que atende.
- As desligadas são recriadas na imagem nova sem ligar.
- Réplica que não atende é trocada antes das saudáveis. É o que mantém o site
  no ar quando o deploy falha no meio e volta para a versão anterior.
- `docker stop` com `restart: unless-stopped` sobrevive ao reboot: a réplica
  desligada continua desligada.

### Migrations pela imagem

A imagem leva em `/app/migrate` a CLI do Prisma, só com os arquivos que o
`migrate deploy` carrega (`scripts/trace-prisma-cli.mjs`): cerca de 40 MB em
3 GB. `scripts/migrate.sh` roda esse comando com limite de 512 MB.

## Consequências

- Com uma réplica ligada, a homologação libera a memória de duas: 2,7 GB na
  medição de 30/12/2026.
- Um pico repentino espera de 1 a 3 minutos pela segunda réplica (a medição
  mais a subida). Quem não pode esperar usa mínimo 2, como a produção.
- Com streams SSE abertos, desligar leva os 120 s inteiros; depois o navegador
  reconecta em outra réplica.
- Uma réplica desligada aparece como `Exited (143)` ou `Exited (137)`. Um
  monitor de containers que alerte sobre isso precisa ignorar `steel-app-2` e
  `steel-app-3`.
- Uma quarta réplica exige mais um upstream e mais uma regra em `infra/nginx/`.
- Revisitar se a CPU deixar de ser o gargalo (espera por banco ou IA) ou se o
  app passar a rodar em mais de um host.
