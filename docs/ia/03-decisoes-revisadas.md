# Decisões revisadas, corrigidas ou rejeitadas

Mudanças que fiz sobre o que a IA propôs ou gerou, no planejamento e na implementação, em ordem.

## 1. ORM: SQL direto → Prisma

- **IA propôs:** `pg` com SQL direto, sem ORM, para deixar visível o controle de concorrência.
- **Decisão:** usar Prisma para schema, migrations e queries tipadas.
- **Consequência:** as constraints `CHECK` (porta e intervalo) não cabem no `schema.prisma` e são escritas à mão na migration (`prisma migrate dev --create-only`).

## 2. Criação de agentes: script de linha de comando → rota `POST /api/agents` (sugestão da IA rejeitada)

- **IA recomendou:** não criar rota. Usar um script de linha de comando (`npm run agent:create`), porque `/api/*` não tem login e uma rota pública permitiria a qualquer um gerar um token de agente.
- **Decisão:** criar a rota `POST /api/agents`, que devolve o token uma única vez e grava só o hash.
- **Risco aceito e registrado:** a rota fica sem proteção nesta versão. Mitigação para produção: chave de admin (`X-Admin-Key`) ou login na web. Ver a seção 12 do `PLANEJAMENTO.md`.

## 3. Verificação manual retirada por enquanto

- **IA propôs:** tabela `check_requests`, claim atômico com `FOR UPDATE SKIP LOCKED`, índice único parcial e as rotas de claim e complete.
- **Decisão:** tirar a verificação manual desta versão para priorizar o fluxo de coleta.
- **Consequência:** é critério de aceite do PDF, por isso está registrada como pendência na seção 11 do `PLANEJAMENTO.md`.

## 4. Status do agente (rodando/parado) adicionado

- **Ideia nossa, não estava na resposta inicial.**
- **Decisão:** usar o polling de config como heartbeat (`last_seen_at`) e calcular o status na leitura (menos de 15s significa rodando).
- **Motivo:** sem isso, se o agente cair, a tela continua mostrando o último Online/Offline como se fosse atual.

## 5. `check_results` sem `agent_id`

- **IA propôs:** guardar o `agent_id` em cada resultado de coleta, além do `service_id`.
- **O que decidi:** tirei a coluna. O resultado já aponta para o serviço, e o serviço aponta para o agente, então o `agent_id` ali era informação duplicada. A especificação também só pede o serviço e o horário em cada coleta.
- **Trade-off:** se um serviço pudesse mudar de agente, o histórico perderia a informação de qual agente fez cada coleta antiga. A API não permite essa troca, então o caso não existe hoje. Se um dia existir, a coluna volta numa migration nova.
- **Como foi aplicado:** direto na migration `init`. Ela ainda não tinha sido versionada, então não fazia sentido carregar uma segunda migration só para desfazer uma coluna que nunca chegou a existir para ninguém.

## 6. Sem comentários no código

- **O que a IA gerou:** o código do passo 1 veio com comentários explicando decisões (por que sha256, por que soft delete etc.).
- **O que decidi:** tirar os comentários. O código tem que se explicar pelos nomes, e o porquê das decisões fica nos docs, onde dá para argumentar com calma. Virou regra no `CLAUDE.md`.
- **O que aprendi no caminho:** a IA também tirou o comentário de uma migration que já tinha sido aplicada no banco local. O Prisma guarda o checksum de cada migration e passou a exigir `migrate reset`, que apaga o banco. Resolvemos sem perder dados, mas ficou a regra: migration commitada não se edita, mudança de schema vira migration nova.

## 7. Back-end organizado em camadas

- **O que a IA gerou:** no passo 1, a API era plana: `server.ts`, `db.ts`, `env.ts` e `lib/token.ts`, tudo junto.
- **O que pedi:** organizar antes de crescer. Ficou `config/`, `infra/database/`, `http/` (error handler), `shared/` (erros, validação, token) e `modules/<modulo>/` com `routes`, `service` e `schemas`.
- **Por quê:** cada camada tem uma responsabilidade só. A rota cuida de HTTP, o service cuida de regra e banco, o schema cuida de validação. O `app.ts` ficou separado do `server.ts` para os testes montarem a aplicação sem subir servidor.
- **O que não entrou:** camada de repository. O Prisma já faz esse papel, e para o tamanho do projeto seria só indireção.

## 8. Headers de segurança com helmet

- **O que a IA gerou:** a API respondia sem nenhum header de segurança.
- **O que pedi:** adicionar o `@fastify/helmet`. Toda resposta, inclusive erro e 404, sai com `X-Content-Type-Options: nosniff`, `X-Frame-Options`, CSP, `Referrer-Policy` e `Strict-Transport-Security`.
- **Efeito colateral a lembrar:** com `Cross-Origin-Resource-Policy: same-origin`, a tela web deve chamar a API pelo proxy do Vite, na mesma origem.

## 9. Types, regras e mappers fora do service (código da IA corrigido)

Este é o melhor exemplo de código que revisei e corrigi.

- **O que a IA gerou no passo 2:** o `services.service.ts` declarava os types (`Availability`, `ServiceWithRelations`), a regra de disponibilidade (`resolveAvailability`) e os mappers que convertem o objeto do Prisma para a resposta (`toServiceDto`, `toCheckResultDto`). Os schemas exportavam os types inferidos (`CreateServiceInput` etc.) e o helper de status exportava o `AgentStatus`.
- **O que pedi:**
  - todo type para `modules/<modulo>/types/<modulo>.types.ts`;
  - toda função pura (regra ou mapper) para `modules/<modulo>/helpers/`.
- **Por quê:** o service fica só com o que acessa o banco e fica fácil de ler. A regra "serviço pausado não aparece como offline", que é critério de aceite, virou uma função pura em `helpers/availability.ts`, que dá para testar sem banco nem servidor.
- **Detalhe de implementação:** o `ServiceWithRelations` antes era derivado do objeto `include` da query (`typeof serviceWithAgentAndLastResult`). No arquivo de types ele passou a ser declarado direto (`include: { agent: true; results: true }`), porque `orderBy` e `take` não mudam o tipo do resultado. Assim o arquivo de types não depende do service.

## 10. Testes antecipados: agentes e serviços

- **O que estava planejado:** testes automatizados só no passo 9, depois do agente e da tela.
- **O que decidi:** começar os testes já, com testes unitários do `createAgent`, cobrindo o sucesso e principalmente se os erros saem certos.
- **Por quê:** é mais barato testar cada regra enquanto ela está fresca do que tudo no fim, quando o tempo aperta. E a criação de agente lida com a credencial, então é o ponto mais sensível da API até aqui.
- **Como ficou:** Vitest 4, porque o 5 não declara suporte ao Node 25. O Prisma é mockado, então o teste não precisa de banco. Os 8 testes cobrem: o token é gerado, só o hash vai para o banco, o hash não vaza na resposta, nome duplicado vira 409 e outros erros (do Prisma ou de conexão) passam intactos para virar 500.
- **Como validei que os testes servem:** quebrei o service de propósito duas vezes, gravando o token puro e tirando a conversão para 409. Nas duas vezes o teste certo falhou.
- **Depois, o módulo de serviços no mesmo modelo:** 31 testes cobrindo listagem, criação, edição, exclusão e histórico. Cada função tem o caminho feliz, os 404/400 com classe, `statusCode` e `code` conferidos e erros de banco repassados intactos. O relógio fica fixo nos testes (`vi.useFakeTimers` só no `Date`), porque o status do agente e a data do soft delete dependem do horário. Tem um teste explícito para o critério de aceite "serviço pausado não aparece como offline".
- **Validação dos testes de serviços:** quebrei quatro pontos de propósito: tirei a prioridade do "pausado", criei serviço sem conferir o agente, tirei o filtro `deleted_at IS NULL` da exclusão e ignorei o `count` do update. Os quatro foram pegos.

## 11. Barras de histórico e serviços agrupados por agente

- **O que a IA tinha feito:** uma tabela simples com o status atual de cada serviço e os agentes numa lista separada.
- **O que pedi:** um visual de serviço de monitoramento, com barra de histórico de status por serviço e os serviços agrupados por agente.
- **Como ficou:** um resumo no topo (online, offline, pausados, agente parado e agentes rodando) e uma seção por agente. Cada serviço tem a barra das últimas 40 coletas (verde online, vermelho offline e cinza sem dado; ao passar o mouse aparece horário, latência ou erro), o uptime e a latência média dessa janela.
- **Mudança no back-end:** em vez de a tela buscar o histórico de cada serviço em uma requisição separada a cada 3s, o `GET /api/services` passou a trazer `recent_checks`. As coletas de todos os serviços vêm numa query só, com `unnest(ids) CROSS JOIN LATERAL (... ORDER BY checked_at DESC LIMIT 40)`, e o `EXPLAIN` mostrou que ela usa o índice `(service_id, checked_at DESC)` com `Limit` por serviço. Isso também substituiu o `include` com `take: 1`, que não garantia limitar a leitura no banco por serviço.

## 12. Criação de agentes pela tela

- **O que a IA tinha feito:** a criação de agente existia só na API (`POST /api/agents`) e no seed, porque o PDF pede apenas o cadastro de serviços na tela, com o agente escolhido entre os existentes.
- **O que pedi:** um formulário na tela para criar agentes.
- **Como ficou:** o card "Novo agente" fica acima do cadastro de serviço. Nome vazio é barrado no front, e nome duplicado volta da API como 409 e aparece no próprio campo. Depois de criar, a tela mostra o token uma única vez num aviso com botão de copiar e com a instrução de colocar `AGENT_TOKEN` no `.env` ou passar na linha de comando (o agente dá prioridade à variável de ambiente sobre o `.env`, então dá para rodar um segundo agente sem mexer no arquivo). O token fica só no estado da mutation e some ao fechar o aviso.
- **Consequência:** o risco que já estava registrado (o `POST /api/agents` não tem autenticação) fica mais exposto, porque agora basta abrir a tela para gerar um token de agente. Esse agente só enxerga os serviços vinculados a ele, mas em produção a rota precisaria de uma chave de admin ou de login na web.

## 13. Verificação manual com SSE

- **O que a IA tinha proposto:** no planejamento, uma tabela de pedidos que o agente reivindicaria na sincronização de 5s (`FOR UPDATE SKIP LOCKED`). Na hora de implementar, listou seis formas de o pedido chegar ao agente (na sincronização, rota consultada a cada 1s, long-polling, SSE, WebSocket e a API chamando o agente). Recomendou a rota a cada 1s como melhor equilíbrio entre latência e simplicidade.
- **O que decidi:** usar SSE. O agente abre `GET /agent/events` e a API empurra o pedido no momento do clique.
- **Alternativa que considerei:** esperar o tick de configuração do agente. O pedido iria junto na resposta do `GET /agent/services` a cada 5s, sem conexão nova, thread nova nem heartbeat, e funcionando com várias instâncias da API. O custo seria até 5s entre o clique e o teste.
- **Por quê SSE:** para que a coleta seja instantânea. Quem clica em "Verificar agora" espera resposta na hora. O fluxo é de mão única (API → agente), então não precisa de WebSocket. É HTTP comum com o mesmo token, e o agente continua sem porta aberta.
- **É uma decisão de negócio:** a pergunta é quanto vale ter a resposta na hora em vez de alguns segundos depois. Num time que usa o botão para diagnosticar incidente, ou que tem acordo de tempo de resposta, o SSE se paga. Para uma conferência eventual, o tick bastaria e seria mais simples de operar. A troca é barata nos dois sentidos, porque a tabela, o pedido e o `request_id` são os mesmos, e muda só o transporte.
- **Com WebSocket já implementado, a lógica seria praticamente a mesma:**
  - a mesma tabela de pedidos, a mesma deduplicação e a mesma reentrega dos pendentes ao reconectar;
  - a mensagem iria pelo socket já aberto, em vez de um evento SSE;
  - o resultado poderia voltar pelo próprio socket, em vez do `POST /agent/results`.
- **Como ficou:**
  - **Banco:** tabela `check_requests` com um índice único parcial (um pedido aberto por serviço) e uma CHECK (`done` exige coleta e horário de conclusão), as duas escritas à mão na migration.
  - **API:** a rota da tela grava o pedido e publica num barramento em memória. O canal SSE entrega os pedidos pendentes ao conectar e os novos na hora, com heartbeat de 15s. A coleta com `request_id` conclui o pedido na mesma transação. A expiração (60s) é calculada na leitura.
  - **Agente:** uma thread nova, com sessão HTTP própria, mantém o canal aberto e reconecta com backoff. Ela entrega os pedidos ao loop por uma fila e acorda o loop na hora. Pedidos repetidos são ignorados.
  - **Tela:** a tela continua no polling, consultando o pedido a cada 1s até ele terminar.
- **Pedidos no banco, e as alternativas:**
  - **Por que no banco:** para ter o registro de cada verificação manual e para o pedido sobreviver a um restart da API.
  - **Em memória:** se o registro não fosse necessário, os pedidos ficariam num mapa com expiração. Isso daria menos escritas e nenhuma tabela, mas um ganho de latência pequeno, porque o volume é baixo (depende de clique) e o banco custa poucos milissegundos. Um restart da API perderia os pedidos pendentes.
  - **Várias instâncias:** com mais de uma instância da API, o Redis faria os dois papéis. Guardaria os pedidos (`SET NX` com TTL de 60s, que dá um pedido por serviço e a expiração de graça) e faria o pub/sub do SSE no lugar do `EventEmitter`. Mantendo o banco, o `LISTEN/NOTIFY` do Postgres cobriria o pub/sub.
- **O claim atômico saiu:** com push e um único agente por serviço, não há disputa entre agentes pelo mesmo pedido. A reentrega numa reconexão é resolvida pela deduplicação no agente.
- **Resultado medido:** na stack Docker, ~70ms do clique ao resultado, contra até 5s da opção mais simples. Depois de reiniciar a API, o agente reconectou o canal em 1s.
- **Consequências:**
  - o barramento em memória só funciona com uma instância da API (o caminho seria `LISTEN/NOTIFY` ou Redis), registrado nas limitações;
  - a API precisou fechar os canais no `preClose`, senão o shutdown ficaria esperando conexões abertas. Um teste e2e cobre esse caso e falha sem o hook.

## 14. Rodapé do serviço reorganizado

- **O que a IA tinha feito:** campo de intervalo, "Verificar agora", resultado da verificação, Pausar e Excluir lado a lado, todos com o mesmo peso visual. O resultado da verificação aparecia entre os botões, empurrando o resto.
- **O que pedi:** melhorar o design dos botões, que estava tudo muito junto.
- **Como ficou:**
  - o rodapé virou duas áreas: à esquerda as informações (última coleta e um selo com o resultado da verificação manual, numa linha só) e à direita uma barra de ferramentas;
  - o intervalo virou um campo único com rótulo e sufixo "s" dentro da mesma caixa;
  - "Verificar agora" ganhou destaque como ação principal (azul claro, com ícone que gira durante o teste);
  - Pausar e Excluir viraram botões discretos com ícone, separados por um divisor;
  - todos os botões ficaram com a mesma altura.
