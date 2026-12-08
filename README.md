# Monitoramento de serviços

Sistema para saber se serviços (host:porta) de servidores de laboratório estão no ar, sem precisar entrar nesses servidores. Um agente Python roda perto dos serviços, testa a conexão TCP e manda o resultado para uma API. Pela tela web eu cadastro os serviços, escolho qual agente monitora cada um, pauso, retomo, mudo o intervalo e acompanho o estado atual e o histórico.

O planejamento completo está em [PLANEJAMENTO.md](PLANEJAMENTO.md), e o registro do uso de IA está em [docs/ia/](docs/ia/).

## Sumário

- [Arquitetura](#arquitetura)
- [Como o back-end funciona](#como-o-back-end-funciona)
- [Como o agente funciona](#como-o-agente-funciona)
- [A tela](#a-tela)
- [Decisões principais](#decisões-principais)
- [Como rodar](#como-rodar)
- [Configuração](#configuração)
- [Testes](#testes)
- [Limitações e próximos passos](#limitações-e-próximos-passos)
- [Uso de IA](#uso-de-ia)

## Arquitetura

```
┌──────────┐  polling 3s   ┌──────────────┐  polling 5s (Bearer)  ┌──────────┐   TCP   ┌───────────┐
│   Web    │ ────────────► │     API      │ ◄──────────────────── │  Agente  │ ──────► │ Serviços  │
│ (React)  │   /api/*      │  (Fastify)   │ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ► │ (Python) │         │ host:porta│
└──────────┘               └──────┬───────┘  SSE /agent/events    └──────────┘         └───────────┘
                                  │          (verificação manual)
                                  │ Prisma
                           ┌──────▼───────┐
                           │  PostgreSQL  │
                           └──────────────┘
```

| Pasta | Tecnologia | Papel |
|---|---|---|
| [api/](api/) | Node + TypeScript, Fastify, Prisma 7, Zod | API REST, regras de negócio, autenticação do agente |
| [agent/](agent/) | Python 3 (stdlib + `requests`) | Sincroniza a configuração, faz os testes TCP e envia os resultados |
| [web/](web/) | React + TypeScript (Vite), React Query, react-hook-form | Tela única de cadastro e acompanhamento |
| `docker-compose.yml` | PostgreSQL 16, nginx, Docker | Sobe tudo com um comando: banco, API, agente, tela e serviços de demonstração |
| [demo/](demo/) | Python (stdlib) | Serviços de demonstração para o agente testar |

Quem abre a conexão é sempre o agente ou o navegador: a API nunca chama o agente. Com isso, o servidor de laboratório não precisa expor nenhuma porta, só precisa alcançar a API. A configuração e os resultados andam por polling. A única coisa que a API empurra é o pedido de verificação manual, e mesmo assim por um canal SSE que o próprio agente abre e mantém aberto (veja [Verificação manual](#verificação-manual)).

Mantive separados três conceitos que parecem iguais e não são:

- **Disponibilidade** (online/offline): o resultado do teste TCP.
- **Estado da coleta** (ativa/pausada): se o agente deve ou não testar o serviço. Serviço pausado aparece como "Pausado", nunca como "Offline".
- **Status do agente** (rodando/parado): se o agente está falando com a API. Se ele cai, o último resultado dos serviços dele fica velho e não pode aparecer como se fosse atual.

## Como o back-end funciona

### Organização

```
api/src/
  server.ts              sobe o servidor e trata o encerramento
  app.ts                 buildApp(): monta o Fastify e registra os módulos (também usado nos testes)
  config/env.ts          variáveis de ambiente validadas com Zod
  infra/database/        PrismaClient
  infra/events/          barramento de eventos em memória por agente (avisa o canal SSE)
  http/error-handler.ts  converte erros em { error: { code, message, details? } }
  http/sse-stream.ts     abre e mantém o stream SSE (heartbeat, fechamento no shutdown)
  shared/                AppError e subclasses, validação, geração e hash de token
  modules/
    agents/              cadastro e listagem de agentes
    services/            cadastro, edição, exclusão, listagem e histórico de serviços
    check-requests/      pedidos de verificação manual
    agent-api/           rotas que o agente usa (config, canal de eventos e envio de resultados)
    health/              GET /health
```

Cada módulo tem `routes` (HTTP: valida a entrada e define o status), `service` (regras e acesso ao banco via Prisma), `schemas` (Zod), `helpers/` (funções puras: regras e conversão do objeto do Prisma para a resposta) e `types/`. A rota não tem regra de negócio, e o service não conhece o Fastify: recebe dados já validados e lança subclasses de `AppError`, que o error handler converte na resposta HTTP. Não criei camada de repository porque o Prisma já cumpre esse papel.

### Banco de dados

Quatro tabelas, definidas em [api/prisma/schema.prisma](api/prisma/schema.prisma):

- **`agents`**: `name` único, `token_hash` (sha256 do token, nunca o token puro) e `last_seen_at`.
- **`services`**: `name`, `host`, `port`, `agent_id`, `interval_seconds`, `paused` e `deleted_at` (soft delete).
- **`check_results`**: `service_id`, `checked_at` (horário do agente), `received_at` (horário da API), `available`, `latency_ms` e `error`.
- **`check_requests`**: pedidos de verificação manual. `service_id`, `status` (`pending`, `done` ou `expired`), `requested_at`, `completed_at` e `check_result_id`, que aponta para a coleta que respondeu ao pedido.

O `schema.prisma` não expressa CHECK constraints, então escrevi à mão na migration as que garantem porta entre 1 e 65535 e intervalo maior que zero. Assim, mesmo um insert feito fora da API não grava valor inválido. O índice `(service_id, checked_at DESC)` atende tanto o histórico quanto as barras da tela. Em `check_requests`, também escritos à mão: um índice único parcial (`WHERE status = 'pending'`), que garante no máximo um pedido aberto por serviço, e uma CHECK que só deixa um pedido ficar `done` com a coleta e o horário de conclusão preenchidos.

### Rotas

**Usadas pela tela** (sem login, conforme o escopo):

| Método | Rota | O que faz |
|---|---|---|
| GET | `/api/agents` | Lista os agentes com `status` (`running`/`stopped`) e `last_seen_at`. Nunca devolve token nem hash |
| POST | `/api/agents` | Cria `{ name }`, gera o token, grava só o hash e devolve o token **uma única vez** (201) |
| GET | `/api/services` | Serviços não excluídos, com a disponibilidade já calculada, o status do agente, `last_check` e `recent_checks` (últimas 40 coletas) |
| POST | `/api/services` | Cria `{ name, host, port, agent_id, interval_seconds? }` |
| PATCH | `/api/services/:id` | Altera `interval_seconds` e/ou `paused` |
| DELETE | `/api/services/:id` | Soft delete: o serviço some da tela e do agente, mas o histórico fica |
| GET | `/api/services/:id/history?limit=50` | Coletas do serviço, da mais recente para a mais antiga (limite de 1 a 200) |
| POST | `/api/services/:id/checks` | Pede uma verificação manual. 202 com o pedido criado, ou 200 com o pedido que já estava aberto |
| GET | `/api/check-requests/:id` | Situação do pedido (`pending`, `done` ou `expired`) e, quando concluído, a coleta resultante |

**Usadas pelo agente** (header `Authorization: Bearer <token>`):

| Método | Rota | O que faz |
|---|---|---|
| GET | `/agent/services` | Configuração dos serviços **dele**, ativos e não excluídos. Também serve de heartbeat |
| GET | `/agent/events` | Canal SSE: entrega os pedidos de verificação manual dos serviços **dele**, os pendentes logo ao conectar e os novos na hora em que são criados |
| POST | `/agent/results` | Recebe uma coleta `{ service_id, checked_at, available, latency_ms, error, request_id? }`. Com `request_id`, a coleta também conclui o pedido manual |

Todo erro sai no mesmo formato, `{ error: { code, message, details? } }`:

| Status | Quando |
|---|---|
| 400 | Validação (campos com mensagem em português em `details.fieldErrors`) |
| 401 | Token do agente ausente ou inválido |
| 404 | Serviço inexistente, excluído ou de outro agente (a resposta não revela qual dos três) |
| 409 | Coleta de serviço pausado ou excluído, nome de agente duplicado, verificação manual de serviço pausado ou com o agente parado |
| 500 | Erro inesperado, com mensagem genérica; o detalhe fica só no log |

A disponibilidade é calculada na API, num lugar só ([availability.ts](api/src/modules/services/helpers/availability.ts)), com esta prioridade: `paused` → `agent_stopped` → `unknown` (sem coleta) → `online`/`offline`. A tela só exibe o que recebe.

### Autenticação do agente

- O token tem 32 bytes aleatórios (`crypto.randomBytes`, em base64url). O banco guarda só o sha256. Quem tem acesso ao banco não consegue se passar por um agente.
- A autenticação é um hook `onRequest` registrado só no módulo `/agent`: requisição sem credencial é recusada antes de o body ser lido.
- Um único `UPDATE agents SET last_seen_at = now() WHERE token_hash = ?` autentica e registra o heartbeat. Nenhuma linha afetada vira 401. Se o banco estiver fora do ar, a resposta é 500, para que uma falha de infraestrutura não apareça como credencial inválida.
- **Toda query do agente filtra pelo `agent_id` do token.** É isso que impede um agente de ler ou gravar dados de um serviço que não é dele.
- O status do agente não é gravado: é calculado na leitura. Se `last_seen_at` tem menos de 15s (três ciclos de sincronização), o agente está rodando. Assim não preciso de um job em segundo plano para marcar agente parado.

### Outras regras

- Os bodies rejeitam campos desconhecidos (`strictObject`). Por isso o `PATCH` só altera intervalo e pausa, nunca host, porta ou agente.
- `host` aceita hostname, IPv4 ou IPv6. Espaço, `;`, `|` e qualquer outro caractere fora disso dão 400. O agente também nunca usa shell (veja abaixo), mas a validação na entrada fecha a porta antes.
- `PATCH` e `DELETE` usam `updateMany` com `deleted_at IS NULL` na mesma query. Se o serviço foi excluído entre a leitura e a escrita, nada é alterado e a resposta é 404.
- `POST /agent/results` aceita coletas antigas, porque o agente reenvia o que acumulou enquanto a API estava fora, mas recusa `checked_at` mais de 60s no futuro.
- As últimas 40 coletas de todos os serviços vêm numa query só (`unnest(ids) CROSS JOIN LATERAL (... LIMIT 40)`), que usa o índice com `Limit` por serviço. Sem isso, a tela faria uma requisição por serviço a cada 3 segundos.
- Todas as respostas saem com headers de segurança do `@fastify/helmet`.

### Verificação manual

O botão "Verificar agora" testa o serviço na hora, sem esperar o intervalo:

1. A tela chama `POST /api/services/:id/checks`. A API grava um pedido `pending` e avisa o agente dono do serviço por um barramento de eventos em memória.
2. O agente mantém aberto o canal `GET /agent/events` (SSE). O aviso chega por ele como um evento `check-request`, com o id do pedido e a configuração do serviço.
3. O agente dispara o teste na hora e envia o resultado com o `request_id`. A API grava a coleta e conclui o pedido na mesma transação.
4. A tela acompanha o pedido em `GET /api/check-requests/:id` até ele sair de `pending`.

Na stack Docker, do clique ao resultado leva cerca de 70ms.

As regras:

- **Serviço pausado ou agente parado:** 409. Ninguém executaria o teste, então a recusa é imediata em vez de um pedido que nunca termina.
- **Cliques repetidos:** devolvem o pedido que já está aberto. O índice único parcial cobre também o caso de dois cliques chegarem juntos.
- **Expiração:** o pedido sem resposta em 60s aparece como `expired`. Assim como o status do agente, isso é calculado na leitura, sem job em segundo plano. O pedido vencido é marcado de fato só quando um novo é feito para o mesmo serviço.
- **Agente desconectado do canal:** ao reconectar, ele recebe os pedidos pendentes. O agente ignora pedidos repetidos, então reentregar não gera teste em dobro.
- **A coleta manual é uma coleta como as outras:** entra no histórico e na barra, e não mexe na agenda normal do serviço.
- **Pedidos guardados no banco:** escolhi guardar os pedidos em `check_requests` para ter o registro de cada verificação manual (quem pediu, quando e qual coleta respondeu) e para o pedido sobreviver a um restart da API.
  - **Se esse registro não for necessário,** os pedidos poderiam ficar em memória, num mapa com expiração de 60s. Isso daria menos escritas no banco e nenhuma tabela ou migration. O ganho de latência seria pequeno: o banco custa poucos milissegundos e a verificação manual depende de um clique, então tem pouco volume. O preço é perder o registro e os pedidos pendentes quando a API reinicia. A coleta em si continuaria indo para o histórico.
  - **Com várias instâncias da API,** o lugar natural é o Redis, nos dois papéis. Como armazenamento, `SET NX` com TTL de 60s dá um pedido aberto por serviço e a expiração de graça. Como pub/sub, substitui o barramento em memória, e o evento criado numa instância chega à instância onde o agente está conectado. Mantendo o banco, o `LISTEN/NOTIFY` do Postgres faria o papel do pub/sub sem infraestrutura nova.
- **Heartbeat:** a cada 15s a API escreve um comentário SSE, para que conexões mortas sejam detectadas dos dois lados. No encerramento da API, os canais abertos são fechados antes de o servidor parar, para o shutdown não ficar esperando por eles.

## Como o agente funciona

```
agent/monitor_agent/
  __main__.py     ponto de entrada (python -m monitor_agent), trata SIGINT/SIGTERM
  config.py       lê o .env da raiz; o token vem de AGENT_TOKEN ou do arquivo em AGENT_TOKEN_FILE
  agent.py        loop principal
  scheduler.py    agenda por serviço (lógica pura, sem rede e sem relógio próprio)
  checker.py      teste TCP com socket.create_connection
  api_client.py   HTTP com a API; classifica cada envio
  event_stream.py canal SSE com a API, numa thread própria (pedidos de verificação manual)
  sse.py          parser do formato SSE (lógica pura)
  backoff.py      backoff exponencial de 1s até 30s
  models.py       dataclasses e enums
```

O loop principal roda com tick de meio segundo:

1. **Sincroniza a configuração a cada 5s** (`GET /agent/services`). É assim que as mudanças da tela chegam ao agente sem reiniciá-lo:
   - serviço novo ou retomado entra na agenda e é testado na hora;
   - serviço pausado ou excluído some da resposta e sai da agenda;
   - se o intervalo mudou, a próxima coleta passa a ser `última coleta + novo intervalo`, ou sai na hora se esse horário já passou.
2. **Dispara as verificações manuais** que chegaram pelo canal SSE, antes das agendadas. Se o serviço já tem um teste em andamento, o pedido espera esse teste terminar.
3. **Dispara os testes vencidos** num `ThreadPoolExecutor`, em paralelo, para que um serviço lento ou fora do ar (timeout de 3s) não atrase os outros. Um serviço com teste em andamento não é disparado de novo.
4. **Coleta os resultados**: as threads só fazem o teste TCP e devolvem o resultado por uma `queue.Queue`. Só a thread principal mexe na agenda e na sessão HTTP, então não há estado compartilhado entre threads.
5. **Envia os resultados pendentes**, classificando cada resposta:
   - **201**: enviado, sai da fila;
   - **400, 404, 409**: descartado com log, porque tentar de novo daria a mesma resposta (por exemplo, serviço pausado depois do teste). Assim um 409 nunca trava a fila;
   - **401, 5xx, erro de rede**: fica na fila e o envio entra em backoff exponencial (1s, 2s, 4s… até 30s).

Outros comportamentos:

- **Teste TCP, nunca comando:** o agente só faz `socket.create_connection((host, port), timeout)`. Nada de `subprocess`, `ping` ou shell, então um host malicioso não vira execução de comando.
- **Disponibilidade x falha de execução:** porta fechada, timeout e host inexistente são coletas normais com `available: false` e o motivo (`Conexão recusada`, `Timeout após 3s`, `Host não encontrado`). Uma exceção inesperada no teste não vira "offline": vai para o log e o serviço volta para a agenda.
- **API fora do ar:** o agente continua coletando com a última configuração conhecida e guarda os resultados numa fila em memória de até 1000 itens (a mais antiga sai quando enche). Quando a API volta, a fila é reenviada.
- **Canal de eventos:** uma thread separada mantém o `GET /agent/events` aberto, com sessão HTTP própria. Ela não mexe na agenda: só lê os eventos e entrega cada pedido ao loop principal por uma `queue.Queue`, acordando o loop na hora em vez de esperar o próximo tick. Se a conexão cai, reconecta com o mesmo backoff exponencial. Um timeout de leitura de 45s, contra o heartbeat de 15s da API, detecta conexão morta.
- **Encerramento:** SIGINT/SIGTERM esperam os testes em andamento, tentam enviar o que sobrou e registram no log quantas coletas se perderam.

## A tela

Tela única, atualizada a cada 3 segundos com React Query:

- formulários de novo agente (mostra o token uma única vez, com botão de copiar) e de novo serviço, validados com react-hook-form + Zod antes de chamar a API. Erros devolvidos pela API aparecem no campo correspondente;
- resumo com a contagem de serviços online, offline, pausados e com agente parado, e quantos agentes estão rodando;
- uma seção por agente, com status e "visto há X s";
- botão "Verificar agora" em cada serviço. Enquanto o teste roda, o ícone gira. O resultado aparece num selo abaixo da última coleta, por exemplo "Verificação manual online em 1ms", "offline · Conexão recusada" ou "o agente não respondeu a tempo". O botão fica desabilitado com o serviço pausado ou o agente parado;
- em cada serviço: barra com as últimas 40 coletas (verde online, vermelho offline, cinza sem dado; ao passar o mouse aparecem horário, latência ou erro), uptime e latência média dessa janela, intervalo editável no próprio card (Enter ou sair do campo salva, Esc desfaz), pausar/retomar e excluir com confirmação;
- se a API cair, os últimos dados ficam esmaecidos, com o aviso "API indisponível" e o horário dos dados, para que um "Online" velho não pareça atual.

A tela chama só `/api/*`, pelo proxy do Vite, na mesma origem. As rotas `/agent/*` não ficam expostas ao navegador.

## Decisões principais

As decisões em que revisei, corrigi ou rejeitei o que a IA propôs estão detalhadas em [docs/ia/03-decisoes-revisadas.md](docs/ia/03-decisoes-revisadas.md). As que mais afetam a arquitetura:

### Polling em vez de WebSocket

Tanto o agente quanto a tela usam polling: o agente pergunta a configuração a cada 5s e a tela pergunta o estado a cada 3s. Escolhi assim por quatro motivos:

- **Funciona com qualquer rede:** o agente só faz requisições de saída, então funciona atrás de NAT e firewall sem configuração extra.
- **Resiliência sem código extra:** se a API cai, a próxima requisição simplesmente falha e o backoff cuida do resto. Não existe conexão para reabrir nem estado de sessão para reconstruir.
- **Heartbeat de graça:** cada sincronização já atualiza o `last_seen_at`, e é isso que diz se o agente está rodando.
- **API sem estado:** é só HTTP sem estado. Escala horizontalmente sem precisar saber qual instância está falando com qual agente.

O custo é a latência: uma pausa ou mudança de intervalo feita na tela leva até ~5 segundos para chegar ao agente, e um resultado novo leva até ~3 segundos para aparecer na tela. Para monitoramento com intervalos de segundos a minutos, esse atraso é aceitável.

**Se a resposta imediata às ações fosse extremamente necessária, eu usaria WebSocket.** O agente abriria uma conexão persistente com a API, ainda de saída, então continuaria sem precisar expor porta, e a API empurraria cada mudança de configuração no momento em que ela fosse feita. O mesmo valeria para a tela, onde Server-Sent Events também resolveria, já que ali o fluxo é só da API para o navegador. O preço seria:

- lógica de reconexão e de ressincronização no agente, para não perder mudanças feitas enquanto a conexão estava caída;
- um heartbeat próprio da conexão;
- com mais de uma instância da API, um pub/sub (Redis, por exemplo, ou o `LISTEN/NOTIFY` do Postgres) para que a mudança feita numa instância chegue ao agente conectado em outra.

Para a configuração e os resultados, esse custo não se paga.

### SSE para a verificação manual

**A alternativa mais simples era esperar o tick de configuração do agente.** O pedido manual iria junto na resposta do `GET /agent/services`, que o agente já consulta a cada 5 segundos. Isso não exigiria conexão nova, thread nova nem heartbeat, e funcionaria igual com várias instâncias da API. O custo é que o teste começaria até 5 segundos depois do clique.

**Decidi pelo SSE para que a coleta seja instantânea.** Quem clica em "Verificar agora" normalmente está investigando um problema naquele momento e espera a resposta na hora. Com SSE, o pedido chega ao agente assim que é criado, e o resultado aparece na tela em cerca de 70ms. SSE resolve sem WebSocket por três motivos:

- **O fluxo é de mão única:** só a API precisa avisar o agente. A resposta volta pelo `POST /agent/results` que já existe.
- **É HTTP comum:** usa o mesmo token e o mesmo hook de autenticação.
- **O agente continua sem porta aberta:** é ele quem abre a conexão.

O preço é parte do que listei na seção anterior. Do lado do agente, uma thread com reconexão e backoff. Do lado da API, o heartbeat, o fechamento dos canais no shutdown e, com mais de uma instância, a necessidade de um pub/sub. Já a ressincronização fica simples, porque os pedidos pendentes são reentregues a cada conexão.

**No fundo, é uma decisão de negócio, não só técnica.** A pergunta é quanto vale para quem usa o sistema ter a resposta na hora em vez de alguns segundos depois. Num time que usa o botão para diagnosticar incidente, ou que tem acordo de tempo de resposta, os ~5 segundos pesam e o SSE se paga. Se o botão for só uma conferência eventual, esperar o tick atende, e a solução fica mais simples de operar. Escolhi o instantâneo, mas a troca é pequena: o pedido, a tabela e o `request_id` são os mesmos, e muda só por onde o pedido chega ao agente.

**Se o projeto já usasse WebSocket**, por exemplo para empurrar pausa, retomada e intervalo, a verificação manual seguiria praticamente a mesma lógica:

- o pedido continuaria gravado em `check_requests`, com o mesmo índice de um pedido aberto por serviço e a mesma expiração;
- a API mandaria uma mensagem pelo socket já aberto, em vez de um evento SSE;
- o agente faria a mesma deduplicação, a mesma espera pelo teste em andamento e a mesma reentrega dos pendentes ao reconectar.

A diferença é que o resultado poderia voltar pelo próprio socket, em vez do `POST /agent/results`. Reconexão, heartbeat e pub/sub entre instâncias seriam os mesmos problemas, só que já resolvidos uma vez para o socket inteiro.

### Outras decisões

- **Status do agente calculado na leitura:** o polling de configuração serve de heartbeat. Sem essa informação, um agente que caiu deixaria a tela mostrando o último Online como se fosse atual.
- **Soft delete de serviço:** excluir não apaga o histórico, e uma coleta que chega depois da exclusão recebe 409 em vez de quebrar.
- **`check_results` sem `agent_id`:** o resultado aponta para o serviço, e o serviço aponta para o agente. A coluna seria informação duplicada, e a API não permite trocar o agente de um serviço.
- **Token só como hash:** vazar o banco não vaza as credenciais dos agentes.
- **Prisma em vez de SQL direto:** schema, migrations e queries tipadas. Uso SQL à mão só onde o Prisma não alcança: as CHECK constraints e a query das coletas recentes.
- **Criação de agente com rota e tela:** a IA sugeriu um script de linha de comando, porque `/api/*` não tem login. Preferi a rota e o formulário, e registrei o risco nas limitações.

## Como rodar

Há dois jeitos: tudo no Docker com um comando, que é o caminho mais rápido para ver o sistema funcionando, ou cada parte rodando localmente, que é o modo de desenvolvimento.

Nos dois, a configuração fica num único `.env` na raiz:

```bash
cp .env.example .env          # troque POSTGRES_PASSWORD (e a senha em DATABASE_URL junto)
```

### Tudo com Docker

Pré-requisito: só o Docker, com o Compose v2.

```bash
docker compose up -d
```

Abra http://localhost:8080. Em poucos segundos aparecem o agente `docker-agent` e cinco serviços já com dados chegando.

O que o compose sobe, na ordem em que cada parte depende da anterior:

| Serviço | O que faz |
|---|---|
| `db` | PostgreSQL 16, com os dados num volume nomeado (`pgdata`), que sobrevive a `down` e restart |
| `setup` | Roda uma vez e termina: aplica as migrations e cria o agente `docker-agent` com os serviços de demonstração. O token do agente é gravado num volume compartilhado só com o agente (`agent-token`) e nunca aparece em log nem em variável de ambiente |
| `api` | A API, na porta 3000. Só sobe depois do `setup` terminar com sucesso, e tem healthcheck em `/health` |
| `agent` | O agente Python, lendo o token do volume (`AGENT_TOKEN_FILE`). Só sobe com a API saudável |
| `demo-services` | Os serviços que o agente testa: a porta 8001 fica sempre no ar e a 8002 alterna 40s no ar e 20s fora, para a barra de histórico mostrar quedas. A 8003 não tem ninguém escutando, então aparece sempre offline |
| `web` | O build da tela servido pelo nginx na porta 8080, com proxy de `/api/` para a API (mesma origem, como no modo de desenvolvimento) |

Além dos três serviços de demonstração, o agente também monitora a própria API (`api:3000`) e o banco (`db:5432`).

O `setup` não duplica nada: rodar `docker compose up -d` de novo encontra o agente e o token já salvos e não faz nada. Se o volume do token for apagado mas o banco não, ele gera um token novo e atualiza o hash no banco. Os serviços de demonstração só são criados junto com o agente, então o que você excluir pela tela não volta.

Comandos úteis:

```bash
docker compose logs -f agent           # coletas e sincronizações do agente
docker compose logs -f demo-services   # quando a porta 8002 cai e volta
docker compose stop agent              # em até 15s o agente aparece "Parado" na tela
docker compose down                    # para tudo e mantém os dados
docker compose down -v                 # para tudo e apaga banco e token
```

As portas publicadas mudam pelo `.env`: `WEB_PORT` (padrão 8080), `API_PUBLISHED_PORT` (padrão 3000) e `POSTGRES_PORT` (padrão 5432). A senha do Postgres entra na URL de conexão montada pelo compose, então evite nela caracteres que precisam de escape em URL, como `@`, `/` e `:`.

### Modo de desenvolvimento

Pré-requisitos: Docker (para o Postgres), Node 22.12 ou mais novo (exigência do Prisma 7 e do Vite 8) e Python 3.10 ou mais novo. Desenvolvi e testei com Node 25 e Python 3.12.

Aqui o Docker sobe só o banco. Se a stack completa estiver rodando, pare antes com `docker compose down`, porque a API local também usa a porta 3000.

```bash
# 1. Banco
docker compose up -d db

# 2. API (porta 3000)
cd api
npm install                   # também gera o Prisma Client
npm run db:deploy             # aplica as migrations
npm run db:seed               # cria o agente "lab-agent-01" e imprime o AGENT_TOKEN
npm run dev
```

Copie a linha `AGENT_TOKEN=...` impressa pelo seed para o `.env`. O token só é mostrado na criação. Também dá para criar agentes pela tela ou com `curl -X POST localhost:3000/api/agents -H 'Content-Type: application/json' -d '{"name":"lab-agent-02"}'`.

```bash
# 3. Agente (outro terminal)
cd agent
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python -m monitor_agent

# 4. Web (outro terminal), em http://localhost:5173
cd web
npm install
npm run dev
```

Para rodar um segundo agente sem mexer no `.env`, basta passar o token dele na linha de comando, que tem prioridade sobre o arquivo:

```bash
AGENT_TOKEN=<token do outro agente> .venv/bin/python -m monitor_agent
```

Para ter serviços de teste, qualquer porta TCP aberta serve, por exemplo `python3 -m http.server 9001`, ou o mesmo script do Docker: `python3 demo/demo_services.py` (portas 8001 e 8002).

## Configuração

Todas as variáveis ficam no `.env` da raiz ([.env.example](.env.example)):

| Variável | Usada por | Padrão | Para quê |
|---|---|---|---|
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `POSTGRES_PORT` | docker compose | — | Credenciais e porta do Postgres |
| `DATABASE_URL` | API | — | Conexão com o banco |
| `API_PORT`, `API_HOST` | API | `3000`, `127.0.0.1` | Onde a API escuta |
| `API_URL` | agente | `http://localhost:3000` | Endereço da API |
| `AGENT_TOKEN` | agente | — | Credencial do agente (no modo de desenvolvimento) |
| `AGENT_TOKEN_FILE` | agente | — | Arquivo com a credencial, usado quando `AGENT_TOKEN` está vazio (é o que o Docker usa) |
| `AGENT_SYNC_INTERVAL_SECONDS` | agente | `5` | Frequência de sincronização da configuração |
| `AGENT_TCP_TIMEOUT_SECONDS` | agente | `3` | Timeout de cada teste TCP |
| `AGENT_MAX_WORKERS` | agente | `10` | Testes TCP em paralelo |
| `AGENT_MAX_PENDING_RESULTS` | agente | `1000` | Tamanho da fila de resultados não enviados |
| `E2E_DATABASE_URL` | testes e2e | `DATABASE_URL` + `_test` | Banco dos testes end-to-end |
| `WEB_PORT`, `API_PUBLISHED_PORT` | docker compose | `8080`, `3000` | Portas publicadas da tela e da API na stack completa |

O `.env` está no `.gitignore`. Nenhum segredo fica no código.

## Testes

### Automatizados

| Onde | Comando | O que cobre |
|---|---|---|
| `api/` | `npm test` | 105 testes unitários, com o Prisma mockado (não precisa de banco): criação de agente e token, CRUD de serviços, regra de disponibilidade, autenticação, envio de resultados, verificação manual e formato SSE, incluindo cada erro com classe, status e código |
| `api/` | `npm run test:e2e` | 16 testes com banco real. O fluxo completo pela HTTP: cadastrar agente, cadastrar serviço, agente buscar a configuração, enviar coletas e consultar o histórico e a listagem. A verificação manual com um servidor de verdade e o agente conectado ao canal SSE: entrega na hora, reentrega ao reconectar, isolamento entre agentes, 409, expiração e shutdown com canal aberto. Também cobre 401, isolamento entre agentes (404) e coleta de serviço pausado (409) |
| `agent/` | `.venv/bin/pip install -r requirements-dev.txt` e `.venv/bin/python -m pytest` | 81 testes: configuração (token por variável ou arquivo), agenda (novos, removidos, intervalo alterado, em andamento), teste TCP, classificação dos envios, backoff, parser SSE, canal de eventos (entrega, eventos inválidos, reconexão) e o loop do agente, incluindo as verificações manuais |
| `web/` | `npm run build` e `npm run lint` | Checagem de tipos e lint |

O e2e precisa do Postgres do docker compose. Ele usa um banco próprio, `monitor_test`, criado e migrado automaticamente, e apaga as tabelas no início. Por isso existe uma trava que recusa qualquer banco cujo nome não termine em `_test`.

Para conferir que os testes realmente pegam defeitos, quebrei o código de propósito algumas vezes (gravar o token puro, tirar a prioridade do "pausado", inverter a ordem do histórico, tirar o filtro de dono da coleta, não avisar o agente do pedido manual, não fechar os canais SSE no shutdown). Em todas, o teste esperado falhou.

### Manuais (roteiro do aceite)

Com tudo rodando e dois serviços de teste (`python3 -m http.server 9001` e `9002`). Pela stack Docker, os itens 2 e 6 já acontecem sozinhos com o "Demo instável" e com `docker compose stop agent`.

1. Cadastrar os dois pela tela, vinculados ao agente, e ver as coletas aparecerem na barra.
2. Derrubar o 9001: em um ciclo ele fica **Offline** (vermelho, com "Conexão recusada"). Subir de novo e ver voltar a **Online**.
3. Mudar o intervalo para 5s no card: o log do agente mostra a nova frequência, sem reiniciar.
4. Pausar: o serviço aparece **Pausado** (não Offline) e some do log do agente. Retomar e ver a coleta voltar.
5. Excluir: o serviço some da tela e o agente para de testá-lo.
6. Parar o agente (Ctrl+C): em até 15s ele aparece **Parado** e os serviços dele **Agente parado**. Subir de novo e ver voltar a **Rodando**.
7. Parar a API com o agente rodando: o agente continua coletando e acumula os resultados. Subir a API de novo e ver o histórico ser preenchido com as coletas do período.
8. Reiniciar a API e o banco (`docker compose restart`): dados e histórico continuam lá.
9. Clicar em "Verificar agora" num serviço: o resultado aparece ao lado do botão em menos de um segundo, e o log do agente mostra `verificação manual #N`. Com o serviço pausado ou o agente parado, o botão fica desabilitado.
10. Segurança, com `curl`:
   - token inválido em `GET /agent/services` → **401**;
   - token do agente 2 enviando coleta para serviço do agente 1 → **404**;
   - `host` com `; rm -rf /` no cadastro → **400**.

## Limitações e próximos passos

- **Eventos do agente em memória:** o aviso de pedido manual passa por um barramento em memória do processo da API. Com mais de uma instância, o pedido criado numa instância não chega ao agente conectado em outra: ele só seria entregue na próxima reconexão do canal. O caminho seria o `LISTEN/NOTIFY` do Postgres ou um Redis pub/sub (veja [Verificação manual](#verificação-manual)).
- **`POST /api/agents` sem autenticação:** quem acessa a API, ou a tela, consegue gerar um token de agente. Esse agente só enxerga os serviços vinculados a ele, mas em produção a rota precisaria de uma chave de admin ou de login na web.
- **Sem HTTPS e sem login na web:** fora do escopo. Em produção, o token do agente precisa trafegar sobre TLS, e seria bom ter rotação de token.
- **Fila do agente em memória:** se o agente reiniciar enquanto a API estiver fora, as coletas pendentes se perdem (o log informa quantas). A solução seria persistir a fila em SQLite local.
- **Pausa concorrente com envio:** o `POST /agent/results` lê o serviço e grava a coleta em duas queries. Se a pausa cair exatamente entre as duas, uma coleta feita antes da pausa é gravada. É inofensivo, porque a coleta é real, e fecharia com `SELECT ... FOR SHARE` numa transação.
- **Atraso do polling:** até ~5s para pausa, retomada, intervalo e exclusão chegarem ao agente, e ~3s para uma coleta agendada aparecer na tela (veja [Polling em vez de WebSocket](#polling-em-vez-de-websocket)). A verificação manual não tem esse atraso.
- **Relógio do agente:** se estiver dessincronizado, o `checked_at` fica errado. Por isso guardo também o `received_at` da API e recuso horários mais de 60s no futuro.
- **Um agente por serviço**, sem failover entre agentes.
- **Histórico sem retenção:** `check_results` cresce indefinidamente. Em produção, entraria uma rotina de expurgo ou particionamento por data.

## Uso de IA

Usei o Claude Code durante todo o desafio. Em [docs/ia/](docs/ia/) estão:

- [01-prompt-interpretacao.md](docs/ia/01-prompt-interpretacao.md): o prompt de interpretação do desafio;
- [02-resposta-inicial.md](docs/ia/02-resposta-inicial.md): a resposta inicial da IA, na íntegra;
- [03-decisoes-revisadas.md](docs/ia/03-decisoes-revisadas.md): o que revisei, corrigi ou rejeitei, com o motivo e a consequência;
- [04-historico-da-conversa.md](docs/ia/04-historico-da-conversa.md): cada pedido feito à IA, o que ela fez e o resultado.
