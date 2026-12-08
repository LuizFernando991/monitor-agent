# Planejamento: Monitoramento de serviços

## 1. Interpretação

O time quer saber se serviços (host:porta) em servidores de laboratório estão no ar, sem entrar nesses servidores. Um **agente Python** roda perto dos serviços, testa conexão TCP e reporta para uma **API**. A **tela web** cadastra e configura os serviços e mostra o estado atual e o histórico.

Três conceitos que não podem se misturar:

- **Disponibilidade** (online/offline): resultado do teste TCP.
- **Estado da coleta** (ativa/pausada): se o agente deve testar o serviço. Serviço pausado aparece como "Pausado", nunca como "Offline".
- **Status do agente** (rodando/parado): se o agente está falando com a API. Com o agente parado, o último resultado dos serviços dele fica velho e não pode ser mostrado como se fosse atual.

## 2. Componentes

| Componente | Tecnologia | Papel |
|---|---|---|
| `web/` | React + TypeScript (Vite) | Tela única: lista, cadastro, pausa/retomada, intervalo, histórico |
| `api/` | Node + Fastify + TypeScript, Prisma (ORM), Zod para validação | API REST, regras de negócio, autenticação do agente |
| `db` | PostgreSQL (docker compose) | Persistência |
| `docker-compose.yml` | Docker Compose, nginx | Sobe tudo com `docker compose up -d`, com um agente e serviços de demonstração já configurados |
| `agent/` | Python 3 (stdlib + `requests`) | Coleta TCP e sincronização de config |

> Backend em Fastify/TS para compartilhar a linguagem com o front. Prisma para schema, migrations e queries tipadas. As constraints que o `schema.prisma` não expressa (CHECKs) são escritas à mão na migration.

## 3. Comunicação

```
[Web] --HTTP polling (3s)--> [API] <--HTTP polling (Bearer token)-- [Agente] --TCP--> [Serviços]
                               |
                          [PostgreSQL]
```

- **Tudo é pull.** O agente sempre chama a API; a API nunca abre conexão com o agente. Não precisa abrir porta no servidor de laboratório.
- A web faz polling simples (sem WebSocket) para ver resultados novos.
- O agente sincroniza a config a cada ~5s. É assim que intervalo, pausa e exclusão chegam a ele sem reiniciar.

## 4. Banco de dados

Modelado em `api/prisma/schema.prisma`. A estrutura equivalente em SQL:

```sql
agents (
  id serial PK, name text, token_hash text UNIQUE,  -- sha256 do token, nunca o token puro
  last_seen_at timestamptz                          -- atualizado a cada chamada autenticada do agente
)

services (
  id serial PK, name text NOT NULL, host text NOT NULL,
  port int NOT NULL CHECK (port BETWEEN 1 AND 65535),
  agent_id int NOT NULL REFERENCES agents,
  interval_seconds int NOT NULL DEFAULT 15 CHECK (interval_seconds > 0),
  paused boolean NOT NULL DEFAULT false,
  deleted_at timestamptz,               -- soft delete: o histórico continua existindo
  created_at, updated_at
)

check_results (
  id serial PK, service_id int REFERENCES services,   -- o agente vem por services.agent_id
  checked_at timestamptz NOT NULL,      -- horário informado pelo agente
  received_at timestamptz DEFAULT now(),
  available boolean NOT NULL, latency_ms int, error text
)

check_requests (                        -- pedidos de verificação manual
  id serial PK, service_id int REFERENCES services,
  status check_request_status NOT NULL DEFAULT 'pending',   -- pending | done | expired
  requested_at timestamptz DEFAULT now(), completed_at timestamptz,
  check_result_id int UNIQUE REFERENCES check_results       -- a coleta que respondeu ao pedido
)
-- no máximo um pedido aberto por serviço:
CREATE UNIQUE INDEX ... ON check_requests (service_id) WHERE status = 'pending';
```

O status do agente **não é gravado**, é calculado na leitura: `running` se `last_seen_at` tem menos de 15s (3 ciclos de polling), senão `stopped`. Assim não precisa de job em segundo plano para marcar agente parado, e o status nunca fica desatualizado no banco.

**Pegadinha do Prisma:** os `CHECK` (porta, intervalo) não existem no `schema.prisma`. Fluxo: `prisma migrate dev --create-only`, acrescentar esse SQL no `migration.sql` gerado e só então aplicar. Seed com `prisma db seed` criando um agente de exemplo.

## 5. API

**Web** (sem login, conforme o escopo):

| Método | Rota | O que faz |
|---|---|---|
| GET | `/api/agents` | Lista agentes com `status` (`running`/`stopped`) e `last_seen_at`. Usada no select do cadastro e no painel de agentes. Nunca devolve token nem hash |
| POST | `/api/agents` | Cria `{name}`. Gera o token, grava só o hash e devolve `{id, name, token}` com 201. **O token aparece só nesta resposta** |
| GET | `/api/services` | Serviços não excluídos + status do agente vinculado + `recent_checks` (últimas 40 coletas, da mais antiga para a mais recente) e `last_check` |
| POST | `/api/services` | Cria `{name, host, port, agent_id, interval_seconds?}` |
| PATCH | `/api/services/:id` | Altera `interval_seconds` e/ou `paused` |
| DELETE | `/api/services/:id` | Soft delete |
| GET | `/api/services/:id/history` | Últimos resultados |
| POST | `/api/services/:id/checks` | Pede verificação manual: 202 com o pedido novo ou 200 com o que já estava aberto |
| GET | `/api/check-requests/:id` | Situação do pedido (`pending`/`done`/`expired`) e a coleta resultante |

**Agente** (header `Authorization: Bearer <token>`):

| Método | Rota | O que faz |
|---|---|---|
| GET | `/agent/services` | Config dos serviços **dele**, ativos e não excluídos (polling a cada ~5s) |
| GET | `/agent/events` | Canal SSE com os pedidos de verificação manual dos serviços dele (pendentes ao conectar, novos na hora) |
| POST | `/agent/results` | Envia resultado de coleta; com `request_id`, conclui o pedido manual |

Respostas de erro, sempre no formato `{ error: { code, message, details? } }`: 400 para validação, 401 para token ausente ou inválido, 404 para serviço que não existe ou não é do agente (não revela se existe), 409 para serviço pausado ou excluído e para nome de agente duplicado.

Detalhes da implementação:

- JSON em snake_case (`agent_id`, `interval_seconds`), igual ao banco.
- Os bodies rejeitam campos desconhecidos (`strictObject`). Por isso o `PATCH` não consegue trocar host, porta ou agente, só `interval_seconds` e `paused`.
- `host` aceita hostname, IPv4 ou IPv6. Qualquer outro caractere (espaço, `;`, `|`) dá 400. `interval_seconds` é inteiro de 1 a 86400.
- `GET /api/services` devolve a disponibilidade já calculada (`availability`): `paused`, `agent_stopped`, `online`, `offline` ou `unknown` (ainda sem coleta). A regra fica num lugar só e a tela só exibe.
- `PATCH` e `DELETE` usam `updateMany` com `deleted_at IS NULL` na mesma query: se o serviço foi excluído entre a leitura e a escrita, a operação não acontece e responde 404.
- Mensagens de validação em português (locale pt-BR do Zod).

## 6. Autenticação e segurança do agente

- Cada agente tem um token aleatório, gerado no `POST /api/agents` com `crypto.randomBytes(32)`. O banco guarda só o **sha256** dele, e o token é mostrado uma única vez. O agente lê o token de variável de ambiente (`AGENT_TOKEN`), nunca do código.
- Um middleware nas rotas `/agent/*` resolve o token para um `agent_id`. **Toda query do agente filtra por `agent_id`**. É isso que impede operar sobre serviço não vinculado. O mesmo middleware atualiza `last_seen_at`, então qualquer chamada válida conta como heartbeat; token inválido não atualiza nada.
- A autenticação roda num hook `onRequest` registrado só no módulo `/agent`: requisição sem credencial é recusada antes de o body ser lido. O header precisa ser `Bearer <token>` com caracteres base64url; qualquer outra coisa dá 401 sem consultar o banco.
- Um único `UPDATE agents SET last_seen_at = now() WHERE token_hash = ?` autentica e registra o heartbeat. Nenhuma linha afetada (P2025 no Prisma) vira 401. Outros erros (banco fora do ar) não viram 401: passam como 500, para não mascarar uma falha de infraestrutura como credencial inválida.
- `POST /agent/results` valida: serviço é do agente, não está pausado nem excluído (senão 409, e o resultado é descartado), e `checked_at` não está mais de 60s no futuro. Coletas antigas são aceitas, porque o agente reenvia o que acumulou quando a API volta.
- Sem execução de comandos: o agente só faz `socket.create_connection((host, port), timeout)`. Nada de `subprocess`, `ping` ou shell. Host e porta são validados na API (hostname/IP com regex e tamanho máximo, porta entre 1 e 65535).
- Headers de segurança HTTP em todas as respostas via `@fastify/helmet` (`nosniff`, `X-Frame-Options`, CSP, `Referrer-Policy` etc.).
- Erros inesperados respondem 500 com mensagem genérica; o detalhe fica só no log, sem expor stack trace.
- Em produção: HTTPS entre agente e API, rotação de token. Fica como limitação documentada.

## 7. Agente Python: como funciona

Um loop principal com tick de 1s:

1. **A cada ~5s:** `GET /agent/services` atualiza um dicionário `{service_id: config}`. Serviço que sumiu (pausado ou excluído) sai da agenda. Serviço novo ou retomado entra com execução imediata. Se o intervalo mudou, o próximo agendamento vira `última_execução + novo_intervalo`.
2. **A cada tick:** os serviços com `next_due <= agora` vão para um `ThreadPoolExecutor`, que faz o teste TCP com timeout de 3s em paralelo, para que um serviço offline não atrase os outros.
3. **Envio:** as threads colocam o resultado numa `queue.Queue`, e o loop principal envia para a API.
4. **Falha de comunicação com a API:** log, backoff e nova tentativa. Resultados não enviados ficam na fila em memória, com limite, e são reenviados quando a API voltar.
5. **Verificação manual:** uma thread separada mantém o canal SSE `GET /agent/events` aberto e entrega cada pedido ao loop por uma fila, acordando o loop na hora. O loop dispara o teste antes dos agendados (ou espera o teste em andamento do mesmo serviço) e envia o resultado com o `request_id`.

Detalhes da implementação:

- **Config:** a sincronização roda a cada 5s. Se a API falhar, o agente mantém a última config conhecida e continua coletando; a próxima tentativa segue backoff exponencial (1s, 2s, 4s… até 30s).
- **Intervalo alterado:** a próxima coleta passa a ser `última coleta + novo intervalo`. Se esse horário já passou, a coleta sai na hora.
- **Envio:** 201 tira a coleta da fila; 400, 404 e 409 também tiram, mas com log de descarte, porque tentar de novo não mudaria a resposta (serviço pausado, excluído ou de outro agente); 401, 5xx e erro de rede mantêm a coleta na fila e ativam o backoff. Assim um 409 nunca trava a fila.
- **Fila:** limite de 1000 coletas. Se encher, a mais antiga é descartada com log.
- **Disponibilidade x execução:** porta fechada, timeout ou host inexistente geram uma coleta normal com `available: false` e o motivo (`Conexão recusada`, `Timeout após 3s`, `Host não encontrado`). Uma exceção inesperada dentro da verificação não gera coleta: é falha de execução, vai para o log e o serviço volta para a agenda.
- **Encerramento:** SIGINT/SIGTERM esperam as verificações em andamento, tentam enviar o que restou e registram no log quantas coletas se perderam.

## 8. Casos de borda

- **Intervalo inválido:** a API (Zod + CHECK no banco) e o front aceitam só inteiro maior que 0.
- **Resultado chegando depois da pausa ou da exclusão:** a API responde 409 e descarta o resultado.
- **Agente parado:** os serviços dele aparecem como "Agente parado" com o horário da última coleta, em vez de manter o último Online/Offline como se fosse atual.
- **Mesmo serviço testado duas vezes ao mesmo tempo** (intervalo menor que o timeout): o agente guarda os testes em andamento e pula o serviço até o anterior terminar.

## 9. Interface (tela única)

- Resumo no topo (online, offline, pausados, agente parado, agentes rodando) e os serviços agrupados por agente, com o status do agente e "visto há X s" no cabeçalho de cada grupo.
- Cada serviço tem uma barra com as últimas 40 coletas (verde online, vermelho offline, cinza sem dado), uptime e latência média dessa janela.
- Formulário de novo agente: nome. Depois de criar, o token aparece uma única vez, com botão de copiar.
- Formulário de cadastro: nome, host, porta, agente (select).
- Tabela com nome, endereço, porta, campo editável de intervalo (salva no blur ou Enter), coleta (Ativa/Pausada), disponibilidade (Online/Offline/Pausado/Agente parado/Sem dados), última coleta e as ações Pausar/Retomar e Excluir.
- Painel de histórico do serviço selecionado: horário, online/offline, latência e erro.
- Botão "Verificar agora" em cada serviço; a tela acompanha o pedido a cada 1s até sair de `pending` e mostra o resultado num selo.
- Polling a cada 3s. Visual simples, sem lib de UI.
- Implementação: React + Vite + TypeScript, React Query para as requisições (polling com `refetchInterval` de 3s) e react-hook-form + Zod nos formulários.
- Se a API cair, a tela mantém os últimos dados esmaecidos, mostra "API indisponível" com o horário dos dados e volta sozinha quando a API responde. Assim um "Online" velho nunca aparece como se fosse atual.

## 10. Prioridades

1. **P0, fluxo integrado:** docker compose do Postgres, schema Prisma, migrations e seed, CRUD de serviços, agente coletando e enviando, tela listando. *Sem isso, nada demonstra.*
2. **P1, pausa, intervalo e exclusão** aplicados pelo agente sem reiniciar.
3. **P2, robustez:** fila de reenvio no agente, mensagens de erro na tela.
4. **P3:** testes automatizados da API (auth e vínculo), README completo.

Testes da API em duas camadas: unitários dos services com o Prisma mockado, e um e2e do fluxo completo pela HTTP (cadastrar agente, cadastrar serviço, agente buscar a config, enviar coletas, consultar o histórico e a listagem), num banco `_test` separado do de desenvolvimento.

Distribuição aproximada das 2h: 10 min de planejamento, 30 de API e banco, 25 de agente, 30 de web, 15 de testes manuais e ajustes, 10 de documentação.

## 11. Fora do escopo por enquanto

- Nada pendente dos critérios do PDF. A verificação manual, que tinha saído da primeira versão, foi implementada depois com SSE (ver `docs/ia/03-decisoes-revisadas.md`, item 13).

## 12. Riscos e limitações previstos

- **Tempo:** se apertar, cortamos P2/P3 e registramos como pendência.
- **Polling** dá alguns segundos de atraso entre a ação na tela e o efeito no agente. É aceitável aqui; o caminho seria SSE ou long-polling.
- **Relógio do agente** pode estar dessincronizado. Guardamos `checked_at` (agente) e `received_at` (servidor).
- **Sem HTTPS e sem login na web:** fora do escopo, documentado.
- **`POST /api/agents` sem proteção:** como `/api/*` não tem login, quem acessa a API, ou a própria tela pelo formulário de novo agente, consegue criar um agente e obter um token. Esse agente só enxerga os serviços vinculados a ele, mas poderia receber serviços novos. Mitigação em produção: proteger a rota com uma chave de admin (`X-Admin-Key` vinda de variável de ambiente) ou login na web.
- **Fila do agente em memória:** perde resultados se o agente reiniciar enquanto a API estiver fora. A solução seria persistir em SQLite local.
- **Pausa concorrente com envio de resultado:** o `POST /agent/results` lê o serviço e depois grava a coleta, em duas queries. Se o serviço for pausado exatamente entre as duas, uma coleta feita antes da pausa é gravada. O efeito é inofensivo, porque a coleta é real e anterior à pausa. Para fechar a janela, bastaria ler o serviço com `SELECT ... FOR SHARE` numa transação.
- **Eventos do agente em memória:** o aviso de pedido manual usa um `EventEmitter` do processo da API. Com mais de uma instância, o pedido só chegaria ao agente conectado em outra instância na próxima reconexão. Solução: `LISTEN/NOTIFY` do Postgres ou Redis pub/sub.
- **Um agente por serviço:** o vínculo é 1:N (agente:serviços), sem failover entre agentes.

## 13. Como demonstrar (roteiro do aceite)

1. Subir Postgres, API, web e agente. Subir dois serviços fictícios locais (por exemplo `python -m http.server 9001` e `9002`).
2. Cadastrar os dois pela tela e ver as coletas aparecerem.
3. Derrubar o 9001 e ver virar **Offline**; subir de novo e ver voltar a **Online**.
4. Mudar o intervalo para 5s e ver a frequência mudar no log do agente, sem reiniciar.
5. Pausar: o serviço aparece **Pausado** (não Offline) e o agente para de coletar. Retomar e ver a coleta voltar.
6. Parar o agente: em até 15s ele aparece **Parado** e os serviços dele **Agente parado**. Subir de novo e ver voltar a **Rodando**.
7. Reiniciar a API e o banco: dados e histórico continuam lá.
8. Criar um segundo agente com `POST /api/agents` e guardar o token devolvido. `curl` com token inválido dá **401**; `curl` com o token do agente 2 em serviço do agente 1 dá **404**.

## 14. Uso de IA

- Ferramenta: Claude Code.
- Guardar em `docs/ia/` o prompt original de interpretação e a resposta inicial, na íntegra.
- Registrar pelo menos um exemplo de decisão ou código revisado, corrigido ou rejeitado.
