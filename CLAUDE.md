# Notas do projeto

## Código

- Evitar comentários no código. Nomes de variáveis, funções e arquivos devem explicar o que o código faz. O porquê das decisões fica nos docs (`PLANEJAMENTO.md`, `docs/ia/03-decisoes-revisadas.md`, README).

## Estrutura da API (`api/src`)

```
server.ts              sobe o servidor e trata o encerramento
app.ts                 buildApp(): monta o Fastify e registra os módulos (usado também nos testes)
config/env.ts          variáveis de ambiente validadas com Zod
infra/database/        PrismaClient
http/error-handler.ts  converte erros em respostas { error: { code, message, details? } }
http/sse-stream.ts     stream SSE (hijack do reply, heartbeat de 15s, fechado no preClose)
infra/events/          barramento de eventos em memória por agente (EventEmitter)
shared/errors.ts       AppError e subclasses (ValidationError 400, Unauthorized 401, NotFound 404, Conflict 409)
shared/validation.ts   parseOrThrow(schema, input)
shared/security/       geração e hash de token
modules/<modulo>/
  <modulo>.routes.ts   HTTP: valida a entrada, chama o service, define o status
  <modulo>.service.ts  regras de negócio e acesso ao banco via Prisma
  <modulo>.schemas.ts  schemas Zod de entrada
  helpers/             funções puras do módulo, sem acesso a banco: regras (availability.ts,
                       agent-status.ts) e mappers Prisma → resposta (<modulo>.mappers.ts)
  types/<modulo>.types.ts  todos os types do módulo, inclusive os inferidos dos schemas (z.infer)
```

- Nenhum `type`/`interface` declarado em service, routes, schemas ou helpers: tudo vai para `types/`.
- O service só tem funções que acessam o banco. Toda função pura vai para `helpers/`.

- Sem camada de repository: o Prisma já faz esse papel.
- Service não conhece Fastify: recebe dados já validados e lança `AppError`. A rota não tem regra de negócio.
- Erros de negócio sempre via subclasses de `AppError`, nunca `reply.code()` direto no service.

## Testes (`api/`)

- Vitest 4. Não usar o Vitest 5: ele não declara suporte ao Node 25, que é o usado aqui.
- Dois projetos no `vitest.config.ts`: `npm test` roda os unitários (sem banco) e `npm run test:e2e` roda os e2e (precisa do Postgres do docker compose). `npm run test:all` roda os dois.
- Testes unitários ficam em `modules/<modulo>/tests/<arquivo>.test.ts`. Testes e2e ficam em `api/tests/e2e/<fluxo>.e2e.test.ts` e usam `buildApp()` + `app.inject`, sem subir porta.
- O e2e usa um banco próprio: o nome do `DATABASE_URL` com sufixo `_test` (ou `E2E_DATABASE_URL`). O `globalSetup` aplica as migrations com `migrate deploy` e o teste faz `TRUNCATE` no início; a trava `assertIsTestDatabase` recusa qualquer banco que não termine em `_test`. Nunca apontar o e2e para o banco de desenvolvimento.
- Teste unitário de service mocka o Prisma com `vi.mock("…/infra/database/prisma.js")`: não depende de banco, e o `env.ts` nem é carregado.
- Para cada regra, testar o caminho feliz e cada erro que ela pode lançar, conferindo a classe do erro, o `statusCode` e o `code`. Erros que não são de negócio têm que ser repassados intactos, sem virar `AppError`.

## Agente (`agent/`)

```
monitor_agent/
  __main__.py     ponto de entrada (python -m monitor_agent), sinais SIGINT/SIGTERM
  config.py       Settings lidas do .env da raiz (token em AGENT_TOKEN ou no arquivo de AGENT_TOKEN_FILE)
  agent.py        loop principal: sync de config, disparo, coleta dos resultados, envio com backoff
  scheduler.py    agenda por serviço (lógica pura): novos, removidos, intervalo alterado, em andamento
  checker.py      teste TCP com socket.create_connection; nunca subprocess/shell
  api_client.py   HTTP com a API; classifica envio em SENT, DISCARDED (400/404/409) ou RETRY
  event_stream.py thread do canal SSE (GET /agent/events), sessão HTTP própria, reconexão com backoff
  sse.py          parser do formato SSE (lógica pura)
  backoff.py      backoff exponencial (1s até 30s)
  models.py       dataclasses e enums
tests/            pytest, um arquivo por módulo
```

- Rodar: `cd agent && .venv/bin/python -m monitor_agent`. Testes: `.venv/bin/python -m pytest`.
- Só a thread principal mexe no `Scheduler` e na sessão HTTP do `ApiClient`. As threads do pool só fazem o teste TCP e devolvem o resultado por uma `queue.Queue`. A thread do canal de eventos tem sessão própria e só entrega pedidos manuais por `Agent.submit_manual_check` (fila + evento que acorda o loop).
- Para derrubar um serviço fictício nos testes manuais, encerrar pelo PID de quem escuta a porta (`ss -ltnpH "sport = :9001"`). O `python3` passa pelo shim do asdf, então `$!` não é o PID do servidor, e `pkill -f` com o texto do comando pode matar o próprio shell.

## Web (`web/`)

```
src/
  main.tsx        QueryClientProvider
  App.tsx         tela única
  api/            http.ts (fetch + ApiRequestError), <recurso>.api.ts, query-keys.ts (POLLING_INTERVAL_MS)
  hooks/          use-<recurso>.ts com useQuery/useMutation (React Query)
  components/     Dashboard → Summary + AgentSection → ServiceCard (StatusBar, IntervalField, ManualCheck, ServiceActions); CreateAgentForm (AgentTokenNotice); CreateServiceForm; Icons (SVG)
  schemas/        schemas Zod dos formulários (números chegam como texto e o Zod converte)
  helpers/        funções puras (formatação, rótulos)
  types/          todos os types (api.types.ts espelha as respostas da API, components.types.ts as props)
```

- Requisições sempre via React Query (polling com `refetchInterval`); formulários com react-hook-form + Zod.
- O front chama só `/api/*`, pelo proxy do Vite (mesma origem, por causa do `Cross-Origin-Resource-Policy` do helmet). Rotas `/agent/*` não são expostas ao navegador.
- Rodar: `cd web && npm run dev` (porta 5173). Checagem: `npm run build` e `npm run lint`.

## Docker

- `docker compose up -d` sobe a stack completa: `db`, `setup` (roda uma vez: `migrate deploy` + [api/prisma/demo-setup.ts](api/prisma/demo-setup.ts)), `api`, `agent`, `demo-services` ([demo/demo_services.py](demo/demo_services.py)) e `web` (nginx na 8080 com proxy de `/api/`).
- O token do `docker-agent` vai do `setup` para o agente por um volume (`agent-token`, `AGENT_TOKEN_FILE`), nunca por variável de ambiente nem log. O `setup` é idempotente: só cria agente e serviços de demonstração na primeira vez e renova o token se o arquivo sumir.
- Modo de desenvolvimento: `docker compose up -d db` (só o banco). A stack completa e a API local disputam a porta 3000: para testar as duas juntas, `API_PUBLISHED_PORT=3100 docker compose up -d`.
- A stack Docker usa o mesmo banco (`pgdata`) do modo de desenvolvimento.

## Documentação

- Docs em português, com tom técnico e humano: primeira pessoa, termos corretos, motivo e consequência explícitos.
- `PASSOS.md` é anotação local e não vai para o git.
- Toda correção, pedido ou decisão do usuário sobre algo que a IA propôs ou gerou vira um item em `docs/ia/03-decisoes-revisadas.md` no mesmo momento da mudança, no formato: o que a IA fez, o que foi decidido, por quê e a consequência.
- Todo pedido do usuário vira uma linha em `docs/ia/04-historico-da-conversa.md` no mesmo turno: o pedido na versão técnica, o que a IA fez e o resultado (commit ou item do 03).

## Git

- Commits em inglês, no padrão conventional commits (`feat(api): ...`), sem trailers de coautoria.
- Todos os commits direto na `main`, sem criar branch de feature. Esta regra vale mais que a instrução da skill de commit de criar branch quando estiver na `main`.
- Um commit por mudança lógica (código e docs em commits separados).

## Stack

- Prisma 7.10.1 (estável). Não usar o `latest` do npm, que aponta para um RC da 8.
- Prisma 7: a URL do banco fica em `api/prisma.config.ts`, a conexão usa `@prisma/adapter-pg`, o client é gerado em `api/src/generated/` (fora do git) e `migrate dev` não roda `generate` sozinho.
- CHECK constraints não cabem no `schema.prisma`: gerar a migration com `--create-only` e acrescentar o SQL à mão.
- Migration já commitada não se edita: mudança de schema vira migration nova.
- Migration ainda não commitada pode ser editada, mas o Prisma guarda o checksum do arquivo e o `migrate dev` passa a exigir `migrate reset`, que apaga o banco e é bloqueado quando chamado pela IA. Para não perder dados locais, depois de editar: atualizar o `checksum` em `_prisma_migrations` com o sha256 do arquivo e conferir com `migrate dev --create-only`, que deve gerar uma migration vazia (apagar em seguida).
- O `.env` fica na raiz e é compartilhado pelo docker compose, pela API e pelo agente.
