# 0083 — Mais formas de avatar e geração de avatar por descrição

- **Status:** Proposta
- **Data:** 2026-12-18
- **Decisores:** Tech Lead, com o membro do produto

Relacionado a [0076](./0076-agentes-personalizados-da-steel-ia.md) e
[0079](./0079-so-agentes-e-uma-conversa-por-agente.md). Nenhuma é reescrita.
O avatar do agente é o `SteelAgent.avatarConfig` (`{ color, definition }`),
renderizado pela biblioteca `open-bot-avatar` e escolhido na galeria de formas
(`AVATAR_SHAPES`, hoje só os 7 `examples` da biblioteca).

## Contexto

- A galeria tem 7 formas fixas; times com muitos agentes repetem avatares.
- A biblioteca já define o contrato de uma forma: JSON `AvatarDefinition`
  (`version`, `id` slug, `name`, `body.path` com um único caminho SVG
  restrito a `M L H V C S Q T A Z`, `eyes {x,y,spacing,scale}`) e traz o
  `validateAvatar`, que recusa campos desconhecidos, comandos fora da lista,
  caminho > 6000 caracteres / 400 segmentos / 16 subcaminhos, geometria fora
  da área segura e olhos fora do corpo. A cor é do runtime, não da forma.
- O produto quer descrever o avatar em texto ("uma xícara de café sorrindo") e
  receber uma forma nova. A saída de um modelo é entrada não confiável: não
  pode virar código nem SVG com script.

## Decisão

### 1. Novas formas embutidas

Novas formas fixas (`tile`, `capsule`, `drop`, `heart`, `cloud`, `shield`,
`ghost`) entram em `AVATAR_SHAPES` ao lado dos `examples`, no mesmo contrato
`AvatarDefinition`. São código (sem banco), passam por `validateAvatar` em
teste e não mudam o que já está salvo.

### 2. Geração por descrição ("geometry-designer")

- **Prompt `geometry-designer`:** o servidor monta um prompt de sistema com o
  contrato (área 0..100, margem 8..92, comandos permitidos, sentido horário,
  olhos na massa dominante) e 2–3 exemplos reais da biblioteca. A descrição do
  usuário vai como dado delimitado, nunca concatenada ao sistema. Saída
  exigida: **somente um objeto JSON** `AvatarDefinition`.
- **Modelo mais forte:** geometria vetorial exige raciocínio espacial; usa-se
  o modelo de maior capacidade do catálogo (`anthropic:claude-opus-5`, via
  `AI_MODEL_CATALOG`), com fallback de modelo do guardrail existente. É uma
  chamada única por pedido (sem ferramentas, sem streaming), com
  `max_tokens` baixo (≈ 2.500).
- **Validação e sanitização estritas (função pura, testada):**
  1. descarta cercas de código e texto fora do primeiro objeto JSON;
  2. recusa a resposta se > 8 KB ou se não for objeto;
  3. reconstrói o objeto **só com as chaves permitidas** (`version`, `id`,
     `name`, `body.path`, `eyes.*`), ignorando o resto;
  4. normaliza `id` (slug) e `name` (apara, sem `<`, `>` nem controle);
  5. recusa `body.path` com qualquer caractere fora de
     `[MmLlHhVvCcSsQqTtAaZz0-9 ,.+-]` (nenhuma tag, `url(`, `javascript:`,
     entidade ou `<`), antes de chamar a biblioteca;
  6. passa por `validateAvatar`, que reserializa o caminho **a partir de
     números** (o texto do modelo nunca é ecoado em markup).
  Só o `value` devolvido por `validateAvatar` é salvo ou renderizado.
- **Até 2 novas tentativas** (3 chamadas no total) se a validação falhar. Cada
  retry reenvia o pedido com a lista de erros da validação (mensagens da
  biblioteca, sem texto livre do usuário) como correção. Esgotadas, falha com
  erro tipado.
- **Fallback:** qualquer falha (validação, cota, provedor fora, kill switch)
  mantém o avatar atual do agente ou, se não houver, o padrão (`mug`, cor
  `DEFAULT_AGENT_AVATAR_COLOR`). Gerar nunca bloqueia salvar o agente.

### 3. Tabela por workspace (`steel_agent_generated_avatars`)

Guarda as formas geradas para reuso na galeria do workspace.

| Coluna | Tipo | Regra |
| --- | --- | --- |
| `id` | text (cuid) | PK |
| `workspace_id` | text | FK `workspaces` ON DELETE CASCADE, NOT NULL |
| `created_by_id` | text | FK `users` ON DELETE SET NULL, quem pediu |
| `shape_id` | text | slug da definição, 1–40 `[a-z0-9-]` |
| `name` | text | 1–40 caracteres |
| `definition` | jsonb | só o `value` validado; CHECK `pg_column_size(definition) <= 8192` |
| `prompt_hash` | text | SHA-256 da descrição normalizada (não a descrição) |
| `model` | text | chave do catálogo usada |
| `attempts` | smallint | 1..3, CHECK |
| `created_at` | timestamp(3) | default now |

- **Unicidade:** `(workspace_id, shape_id)` — o slug é sufixado (`-2`, `-3`)
  em colisão. Índice `(workspace_id, created_at)` para a galeria e
  `(workspace_id, prompt_hash)` para reaproveitar uma geração idêntica sem
  nova chamada (cache, custo zero).
- **Propriedade:** a linha pertence ao workspace; membros do workspace
  leem; só quem criou ou um admin remove (remoção é lógica da galeria, a
  linha só some por ação explícita). Um agente guarda a `definition` copiada
  em `avatarConfig`, então apagar a linha não quebra nenhum agente.
- **Limites:** máx. 50 formas geradas por workspace (aplicado no serviço, 422
  ao exceder), 8 KB por definição (CHECK + validador).

### 4. Cota, custo e permissões

- **Cota por workspace** em `steel_avatar_generation_usage` (uma linha por
  workspace e dia: tentativas e custo). Padrão: 10 gerações/dia por workspace
  e 3/hora por usuário, ajustáveis por plano em `docs/plans-review.md`.
  Retry conta como tentativa; cache hit não conta.
- **Custo:** cada chamada ao modelo grava `AiUsage` (valor novo do enum
  `AiUsageFeature`, `AVATAR_GENERATION`), com `costUsd` do catálogo. Teto
  diário de custo por workspace (padrão US$ 0,50) interrompe antes da próxima
  tentativa. O kill switch de IA do workspace (ADR 0018/0079) também vale.
- **Permissões:** gerar e salvar na galeria exige poder editar agentes do
  workspace (mesma regra do editor de avatar); leitura da galeria, qualquer
  membro. Toda consulta filtra por `workspace_id` (multi-tenant).

### 5. LGPD

- **Natureza do dado:** a descrição é texto livre digitado pelo usuário e é
  enviado a um provedor de IA externo (o já usado pela plataforma, conforme a
  política de provedor). Por ser texto livre, pode conter dado pessoal se o
  usuário o digitar; por isso o fluxo reduz esse risco em vez de supor que ele
  não existe.
- **Recusa no servidor:** antes de qualquer chamada ao modelo, uma verificação
  por regex recusa descrições com e-mail, telefone, CPF ou CNPJ (erro de
  validação; o provedor não é chamado). A regex não pega tudo (por exemplo,
  nomes de pessoas); é uma barreira, não uma garantia. Limite de 200
  caracteres.
- **Aviso na UI:** o formulário de geração deve exibir o aviso "Não inclua
  dados pessoais na descrição", junto ao campo. O aviso entra quando a UI for
  ligada (fatia 4); até lá a geração não é exposta.
- **Retenção mínima:** a descrição não é guardada além do necessário para a
  chamada. Persistem só o `prompt_hash` (SHA-256 da descrição normalizada, para
  reaproveitar resultado idêntico) e a definição validada (apenas geometria).
- **Sem rastro em auditoria e logs:** a descrição não aparece em log de
  auditoria, log de aplicação nem em `AiUsage`; esses registros guardam apenas
  workspace, usuário, modelo, tokens, custo e resultado (sucesso ou erro).

### 6. Migração (proposta, aguardando aprovação)

Aditiva, reversível, nada apagado, compatível com N-1 (a versão anterior
ignora tabelas e valor de enum novos). **Os arquivos `prisma/migrations` só
entram depois da aprovação do membro.**

```sql
-- Up
ALTER TYPE "AiUsageFeature" ADD VALUE IF NOT EXISTS 'AVATAR_GENERATION';

CREATE TABLE "steel_agent_generated_avatars" (
    "id" TEXT NOT NULL,
    "workspace_id" TEXT NOT NULL,
    "created_by_id" TEXT,
    "shape_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "definition" JSONB NOT NULL,
    "prompt_hash" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "attempts" SMALLINT NOT NULL DEFAULT 1,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "steel_agent_generated_avatars_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "steel_agent_generated_avatars_attempts_check"
        CHECK ("attempts" BETWEEN 1 AND 3),
    CONSTRAINT "steel_agent_generated_avatars_shape_id_check"
        CHECK ("shape_id" ~ '^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$'),
    CONSTRAINT "steel_agent_generated_avatars_size_check"
        CHECK (pg_column_size("definition") <= 8192)
);

CREATE UNIQUE INDEX "steel_agent_generated_avatars_workspace_id_shape_id_key"
    ON "steel_agent_generated_avatars"("workspace_id", "shape_id");
CREATE INDEX "steel_agent_generated_avatars_workspace_id_created_at_idx"
    ON "steel_agent_generated_avatars"("workspace_id", "created_at");
CREATE INDEX "steel_agent_generated_avatars_workspace_id_prompt_hash_idx"
    ON "steel_agent_generated_avatars"("workspace_id", "prompt_hash");

ALTER TABLE "steel_agent_generated_avatars"
    ADD CONSTRAINT "steel_agent_generated_avatars_workspace_id_fkey"
    FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "steel_agent_generated_avatars"
    ADD CONSTRAINT "steel_agent_generated_avatars_created_by_id_fkey"
    FOREIGN KEY ("created_by_id") REFERENCES "users"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "steel_avatar_generation_usage" (
    "workspace_id" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "cost_usd" DECIMAL(14,6) NOT NULL DEFAULT 0,

    CONSTRAINT "steel_avatar_generation_usage_pkey"
        PRIMARY KEY ("workspace_id", "day")
);
ALTER TABLE "steel_avatar_generation_usage"
    ADD CONSTRAINT "steel_avatar_generation_usage_workspace_id_fkey"
    FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

-- Rollback (só tabelas novas; o valor do enum fica, é inofensivo e
-- o Postgres não remove valores de enum)
DROP TABLE IF EXISTS "steel_avatar_generation_usage";
DROP TABLE IF EXISTS "steel_agent_generated_avatars";
```

Antes de aplicar, confirmar os nomes reais de tabela (`workspaces`, `users`) e
do enum no `schema.prisma`; o `ADD VALUE` roda fora de transação no Postgres.

### 7. Entrega em fatias

1. Esta ADR. 2. Formas embutidas (sem migração). 3. Validador/sanitizador e
construtor do prompt, funções puras (sem migração). 4. Após aprovação do SQL:
migração, repositório, serviço com cota, rota e UI de geração.

## Consequências

- Mais variedade sem custo de IA (formas embutidas) e geração opcional.
- Saída do modelo nunca chega ao markup sem passar por `validateAvatar`;
  superfície de XSS não aumenta.
- Custo previsível: cache por hash, cota diária e teto de custo; no pior
  caso 3 chamadas ao modelo mais caro por pedido.
- Mais duas tabelas e um valor de enum (irreversível no Postgres, inofensivo).
- A qualidade estética varia; o fallback e o retry limitam, mas não eliminam
  resultados feios (o usuário pode regenerar até a cota).
- Revisitar os limites (10/dia, US$ 0,50, 50 formas) após um mês de uso.
