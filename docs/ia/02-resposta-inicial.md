# Resposta inicial da IA (na íntegra)

A resposta teve duas partes: a mensagem no chat e o arquivo `PLANEJAMENTO.md` gerado. As duas estão abaixo, como foram produzidas, antes de qualquer revisão. A versão atual do `PLANEJAMENTO.md` na raiz já tem as mudanças registradas em [03-decisoes-revisadas.md](03-decisoes-revisadas.md).

## Mensagem no chat

> Escrito para você e para os avaliadores do Grupo MIR, já que o registro do planejamento é um dos entregáveis.
>
> Criei o [PLANEJAMENTO.md](PLANEJAMENTO.md). O desenho em resumo:
>
> - **Tudo funciona por polling iniciado pelo agente.** O agente Python consulta a API para buscar a configuração (a cada ~5s), pegar pedidos de verificação manual e enviar resultados. Por isso intervalo, pausa e exclusão chegam a ele sem reiniciar, e o servidor de laboratório não precisa abrir nenhuma porta.
> - **Autenticação:** cada agente tem um token (o banco guarda só o hash sha256) enviado como Bearer. Todas as consultas do agente filtram pelo `agent_id` dele, e por isso ele não consegue mexer em serviço que não está vinculado a ele.
> - **4 tabelas:** `agents`, `services` (com exclusão lógica), `check_results` e `check_requests`. Disponibilidade e estado da execução ficam separados, como o PDF pede.
> - **Concorrência:** o agente reserva os pedidos com `FOR UPDATE SKIP LOCKED`, e um índice único parcial garante no máximo um pedido aberto por serviço.
> - **Prioridades** P0 a P3, divisão das 2h, riscos e um roteiro de demonstração que segue os critérios de aceite um a um.
>
> Três pontos para você ajustar:
>
> 1. **Linguagem do back-end:** coloquei Node + Fastify + TypeScript, porque é a mesma linguagem do front. Se preferir FastAPI, que deixaria API e agente em Python, o desenho continua o mesmo. Me avisa antes de começarmos a escrever código.
> 2. **"Com suas próprias palavras":** o PDF pede isso no planejamento. Vale reescrever as partes que você vai defender na reunião.
> 3. **Uso de IA:** o PDF pede para guardar o prompt e a resposta inicial na íntegra. Salve sua mensagem e esta resposta em `docs/ia/` agora, antes que se percam.

## Arquivo gerado: `PLANEJAMENTO.md` (versão inicial)

````markdown
# Planejamento: Monitoramento de serviços

## 1. Interpretação

O time quer saber se serviços (host:porta) em servidores de laboratório estão no ar, sem entrar nesses servidores. Um **agente Python** roda perto dos serviços, testa conexão TCP e reporta para uma **API**. A **tela web** cadastra e configura os serviços, mostra o estado atual e o histórico, e permite pedir uma verificação imediata, que é feita **pelo agente**, nunca pela API nem pelo navegador.

Dois conceitos que não podem se misturar:

- **Disponibilidade** (online/offline): resultado do teste TCP.
- **Estado da execução** (pendente/executando/concluído/falha): se a tarefa de verificar rodou. Uma verificação **concluída** pode dar **offline**. **Falha** quer dizer que a verificação não pôde ser feita (por exemplo, o serviço foi excluído no meio, ou deu timeout no claim).

E um terceiro: **estado da coleta** (ativa/pausada). Serviço pausado aparece como "Pausado", nunca como "Offline".

## 2. Componentes

| Componente | Tecnologia | Papel |
|---|---|---|
| `web/` | React + TypeScript (Vite) | Tela única: lista, cadastro, pausa/retomada, intervalo, verificação manual, histórico |
| `api/` | Node + Fastify + TypeScript, `pg` com SQL direto, Zod para validação | API REST, regras de negócio, autenticação do agente |
| `db` | PostgreSQL (docker compose) | Persistência |
| `agent/` | Python 3 (stdlib + `requests`) | Coleta TCP, verificações manuais, sincronização de config |

> Backend em Fastify/TS para compartilhar a linguagem com o front. SQL direto (sem ORM) para deixar visível o controle de concorrência (`FOR UPDATE SKIP LOCKED`). Se preferirmos, troca-se por FastAPI sem mudar o desenho.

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

```sql
agents (
  id serial PK, name text, token_hash text UNIQUE,  -- sha256 do token, nunca o token puro
  last_seen_at timestamptz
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
  id bigserial PK, service_id int REFERENCES services, agent_id int REFERENCES agents,
  checked_at timestamptz NOT NULL,      -- horário informado pelo agente
  received_at timestamptz DEFAULT now(),
  available boolean NOT NULL, latency_ms int, error text,
  source text CHECK (source IN ('scheduled','manual')),
  request_id int NULL REFERENCES check_requests
)

check_requests (
  id serial PK, service_id int REFERENCES services,
  status text CHECK (status IN ('pending','running','done','failed')),
  requested_at, started_at, finished_at, error text
)
-- no máximo 1 pedido aberto por serviço (evita duplicata com cliques simultâneos):
CREATE UNIQUE INDEX ON check_requests(service_id) WHERE status IN ('pending','running');
```

Migrations em SQL puro (`api/migrations/*.sql`) e um seed que cria um agente de exemplo.

## 5. API

**Web** (sem login, conforme o escopo):

| Método | Rota | O que faz |
|---|---|---|
| GET | `/api/agents` | Lista agentes (para o select do cadastro) |
| GET | `/api/services` | Serviços não excluídos + último resultado |
| POST | `/api/services` | Cria `{name, host, port, agent_id, interval_seconds?}` |
| PATCH | `/api/services/:id` | Altera `interval_seconds` e/ou `paused` |
| DELETE | `/api/services/:id` | Soft delete; cancela pedidos abertos (vira `failed`) |
| POST | `/api/services/:id/checks` | Cria verificação manual (`pending`). 409 se pausado ou excluído; se já houver uma aberta, devolve a existente |
| GET | `/api/services/:id/history` | Últimos resultados e pedidos manuais |

**Agente** (header `Authorization: Bearer <token>`):

| Método | Rota | O que faz |
|---|---|---|
| GET | `/agent/services` | Config dos serviços **dele**, ativos e não excluídos |
| POST | `/agent/results` | Envia resultado de coleta agendada |
| POST | `/agent/check-requests/claim` | Pega pedidos pendentes dos serviços dele (`pending → running`) |
| POST | `/agent/check-requests/:id/complete` | Devolve resultado (`done`) ou erro (`failed`) |

Respostas de erro: 400 para validação, 401 para token ausente ou inválido, 404 para serviço que não existe ou não é do agente (não revela se existe), 409 para serviço pausado ou excluído.

## 6. Autenticação e segurança do agente

- Cada agente tem um token aleatório. O banco guarda só o **sha256** dele. O agente lê o token de variável de ambiente (`AGENT_TOKEN`), nunca do código.
- Um middleware nas rotas `/agent/*` resolve o token para um `agent_id`. **Toda query do agente filtra por `agent_id`**. É isso que impede operar sobre serviço não vinculado.
- `POST /agent/results` valida: serviço é do agente, não está pausado nem excluído (senão 409, e o resultado é descartado), e `checked_at` não está no futuro além de uma pequena tolerância.
- Sem execução de comandos: o agente só faz `socket.create_connection((host, port), timeout)`. Nada de `subprocess`, `ping` ou shell. Host e porta são validados na API (hostname/IP com regex e tamanho máximo, porta entre 1 e 65535).
- Em produção: HTTPS entre agente e API, rotação de token. Fica como limitação documentada.

## 7. Agente Python: como funciona

Um loop principal com tick de 1s:

1. **A cada ~5s:** `GET /agent/services` atualiza um dicionário `{service_id: config}`. Serviço que sumiu (pausado ou excluído) sai da agenda. Serviço novo ou retomado entra com execução imediata. Se o intervalo mudou, o próximo agendamento vira `última_execução + novo_intervalo`.
2. **A cada tick:** os serviços com `next_due <= agora` vão para um `ThreadPoolExecutor`, que faz o teste TCP com timeout de 3s e envia o resultado.
3. **A cada ~2s:** `claim` de pedidos manuais, execução do teste e `complete`. Se o teste rodou, o pedido fica `done` com `available` true ou false. Se algo impediu a execução, fica `failed` com o motivo.
4. **Falha de comunicação com a API:** log, backoff e nova tentativa. Resultados não enviados ficam numa fila em memória com limite, reenviados quando a API voltar.

## 8. Concorrência e casos de borda

- **Claim atômico:** `UPDATE check_requests SET status='running', started_at=now() WHERE id IN (SELECT ... WHERE status='pending' ... FOR UPDATE SKIP LOCKED) RETURNING *`. Dois agentes, ou duas chamadas, nunca pegam o mesmo pedido.
- **Cliques duplicados em "verificar agora":** o índice único parcial garante no máximo um pedido aberto por serviço.
- **Pedido preso em `running`** (agente caiu no meio): na leitura, a API marca como `failed` o que está em `running` há mais de 60s.
- **Pausar ou excluir com pedido pendente:** os pedidos abertos viram `failed` com motivo "serviço pausado/excluído".
- **Intervalo inválido:** a API (Zod + CHECK no banco) e o front aceitam só inteiro maior que 0.

## 9. Interface (tela única)

- Formulário de cadastro: nome, host, porta, agente (select).
- Tabela com nome, endereço, porta, campo editável de intervalo (salva no blur ou Enter), coleta (Ativa/Pausada), disponibilidade (Online/Offline/Pausado/Sem dados), última coleta e as ações Pausar/Retomar, Verificar agora e Excluir.
- Painel de histórico do serviço selecionado: resultados (horário, online/offline, latência, origem) e pedidos manuais (status e horários).
- Polling a cada 3s. Visual simples, sem lib de UI.

## 10. Prioridades

1. **P0, fluxo integrado:** docker compose do Postgres, migrations e seed, CRUD de serviços, agente coletando e enviando, tela listando. *Sem isso, nada demonstra.*
2. **P1, verificação manual:** pedidos, claim e complete, botão e histórico na tela.
3. **P1, pausa, intervalo e exclusão** aplicados pelo agente sem reiniciar.
4. **P2, robustez:** fila de reenvio no agente, timeout de pedidos presos, mensagens de erro na tela.
5. **P3:** testes automatizados da API (auth e vínculo), README completo.

Distribuição aproximada das 2h: 10 min de planejamento, 30 de API e banco, 25 de agente, 30 de web, 15 de testes manuais e ajustes, 10 de documentação.

## 11. Riscos e limitações previstos

- **Tempo:** se apertar, cortamos P2/P3 e registramos como pendência.
- **Polling** dá alguns segundos de atraso entre a ação na tela e o efeito no agente. É aceitável aqui; o caminho seria SSE ou long-polling.
- **Relógio do agente** pode estar dessincronizado. Guardamos `checked_at` (agente) e `received_at` (servidor).
- **Sem HTTPS e sem login na web:** fora do escopo, documentado.
- **Fila do agente em memória:** perde resultados se o agente reiniciar enquanto a API estiver fora. A solução seria persistir em SQLite local.
- **Um agente por serviço:** o vínculo é 1:N (agente:serviços), sem failover entre agentes.

## 12. Como demonstrar (roteiro do aceite)

1. Subir Postgres, API, web e agente. Subir dois serviços fictícios locais (por exemplo `python -m http.server 9001` e `9002`).
2. Cadastrar os dois pela tela e ver as coletas aparecerem.
3. Derrubar o 9001 e ver virar **Offline**; subir de novo e ver voltar a **Online**.
4. Mudar o intervalo para 5s e ver a frequência mudar no log do agente, sem reiniciar.
5. Pausar: o serviço aparece **Pausado** (não Offline) e o agente para de coletar. Retomar e ver a coleta voltar.
6. **Verificar agora:** pedido `pending → running → done` e resultado no histórico, com o log do agente mostrando a execução.
7. Reiniciar a API e o banco: dados e histórico continuam lá.
8. `curl` com token inválido dá **401**; `curl` com token válido em serviço de outro agente dá **404**.

## 13. Uso de IA

- Ferramenta: Claude Code.
- Guardar em `docs/ia/` o prompt original de interpretação e a resposta inicial, na íntegra.
- Registrar pelo menos um exemplo de decisão ou código revisado, corrigido ou rejeitado.
````
