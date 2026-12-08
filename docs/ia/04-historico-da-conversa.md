# Histórico da conversa com a IA

Registro, em ordem, dos pedidos que fiz ao Claude Code durante o desafio e do que ele respondeu ou fez. Os pedidos estão na versão revisada para documentação: a conversa foi informal, aqui ficou o conteúdo técnico de cada pedido. As decisões que mudaram o que a IA tinha proposto estão detalhadas em [03-decisoes-revisadas.md](03-decisoes-revisadas.md).

## Planejamento

| # | Meu pedido | Resposta / ação da IA | Resultado |
|---|---|---|---|
| 1 | Com a especificação em anexo, quebrar o problema em partes e escrever um Markdown simples com a forma de implementar. | Gerou o `PLANEJAMENTO.md`: componentes, comunicação por polling iniciado pelo agente, autenticação por token com hash, modelo de dados, rotas, prioridades, riscos e roteiro de demonstração. | Ver [01](01-prompt-interpretacao.md) e [02](02-resposta-inicial.md). |
| 2 | Usar Prisma como ORM em vez de SQL direto. | Trocou no plano e apontou o que o Prisma não cobre: CHECK constraints e `FOR UPDATE SKIP LOCKED`. | Decisão 1 do doc 03. |
| 3 | Criar uma rota para cadastrar agentes. | Adicionou `POST /api/agents`, que devolve o token uma vez e grava só o hash, e registrou o risco da rota sem proteção. | Decisão 2 (sugestão da IA rejeitada). |
| 4 | Tirar a verificação manual por enquanto. | Removeu a tabela de pedidos, o claim e as rotas, e registrou a pendência no plano, porque é critério de aceite. | Decisão 3. |
| 5 | Ter um status de "rodando" do agente. | Usou o polling de config como heartbeat (`last_seen_at`) e calculou o status na leitura: até 15s significa rodando. | Decisão 4. |
| 6 | Separar a implementação em passos, cada um fechando num commit. | Criou a tabela de passos 0 a 10 com validação e mensagem de commit. | — |
| 7 | Tirar os passos do plano e colocar num arquivo fora do git. | Moveu para `PASSOS.md` e o colocou no `.gitignore`. | — |

## Implementação

| # | Meu pedido | Resposta / ação da IA | Resultado |
|---|---|---|---|
| 8 | Começar pelo passo 0. | `git init`, `docker-compose.yml` com Postgres 16 e healthcheck, `.env.example` e a pasta `docs/ia`. | Commit `chore: add initial structure, postgres and planning`. |
| 9 | Nos docs, meus pedidos devem aparecer em linguagem técnica e humana, sem o texto informal original. | Reescreveu o prompt em versão revisada, identificada como tal. | Regra salva no `CLAUDE.md` e na memória. |
| 10 | Seguir para o passo 1. | API base com Fastify, TypeScript, Prisma 7, migration com CHECKs, seed idempotente e health check. Ficou no Prisma 7.10.1 porque o `latest` era RC. | — |
| 11 | Criar um arquivo de notas do projeto, começando por "evitar comentários no código". | Criou o `CLAUDE.md` e tirou os comentários do código. Ao editar a migration já aplicada, quebrou o checksum do Prisma; corrigiu sem apagar o banco. | Decisão 6. |
| 12 | A relação de `check_results` com o agente é redundante; tirar. Depois: não criar migration nova, ajustar a mesma. | Removeu `agent_id` de `check_results` direto na migration `init` e sincronizou o checksum. | Decisão 5. |
| 13 | Organizar o back-end em camadas: rotas, services, infra etc. | Estrutura com `config`, `infra`, `http`, `shared` e `modules/<modulo>` (routes, service, schemas). Separou `app.ts` de `server.ts` e padronizou as respostas de erro. | Decisão 7. |
| 14 | Melhorar a segurança com helmet. | Adicionou o `@fastify/helmet` e verificou os headers em todas as respostas, inclusive no 404. | Decisão 8. |
| 15 | Commitar tudo, inclusive o `CLAUDE.md`. | Commits separados entre código e docs. | — |
| 16 | Seguir para o passo 2. | Rotas da web: agentes, CRUD de serviços com soft delete, histórico e disponibilidade calculada na API. Validação com Zod em pt-BR. | — |
| 17 | Mover o `agent-status` para `helpers/`, os types para `types/`, o `resolveAvailability` e os mappers para `helpers/`. | Reorganizou os módulos: o service ficou só com o acesso ao banco. | Decisão 9 (código da IA corrigido). |
| 18 | Criar testes, começando pelo `createAgent`, com foco em os erros saírem certos. | Vitest 4 (o 5 não suporta Node 25), Prisma mockado e 8 testes. Validou quebrando o código de propósito. | Decisão 10. |
| 19 | Fazer todos os commits direto na `main`. | Fast-forward da `main` até o ponto atual e regra no `CLAUDE.md`. | — |
| 20 | Aplicar o mesmo modelo de testes ao módulo de serviços. | 31 testes, com relógio fixo e um teste explícito para "pausado não aparece como offline". | Decisão 10. |
| 21 | Seguir para o passo 3. | Autenticação do agente num hook `onRequest`, com heartbeat na mesma query, `GET /agent/services` e `POST /agent/results` (404 para serviço de outro agente, 409 para pausado ou excluído). Mais 31 testes. Registrou a corrida pausa × envio como limitação. | — |
| 22 | Seguir para o passo 4. | Agente Python com agenda pura, `ThreadPoolExecutor`, fila de envio e backoff. Validado ao vivo: coleta, offline e online, intervalo, pausa, API fora do ar e encerramento. Mais 45 testes com pytest. | — |
| 23 | Seguir para o passo 5, com react-hook-form nos formulários e React Query nas requisições. | Tela em React, Vite e React Query, com painel de agentes e tabela de serviços, polling de 3s e proxy do Vite para `/api`. Validou no navegador: com a API fora, os dados ficam esmaecidos e o aviso mostra "API indisponível" com o horário; quando a API volta, tudo se recupera sozinho. O react-hook-form fica para o passo 6, onde entram os formulários. | — |
| 24 | Registrar nossas mensagens nos docs de IA. | Criou este arquivo. | — |
| 25 | Ocultar do histórico as minhas dúvidas, deixando só os pedidos que geraram ação. | Removeu as 6 perguntas, renumerou a tabela e criou a regra de não registrar dúvidas. | — |
| 26 | Seguir para o passo 6. | Formulário de cadastro com react-hook-form + Zod (erros da API caem no campo certo), intervalo editável (Enter ou ao sair do campo; Esc desfaz), pausar/retomar e excluir com confirmação na própria linha, via mutations do React Query. Corrigiu um bug encontrado no teste: o `reset` não limpava a porta com `valueAsNumber`; o formulário passou a trabalhar com texto e o Zod converte. | — |
| 27 | Restaurar a pasta `web/src`, que tinha sido movida por engano para `web/public/src`. | Moveu os 19 arquivos de volta, manteve as versões mais novas dos 2 arquivos que existiam nos dois lugares e juntou os dois `index.css`. | — |
| 28 | Melhorar o design da tela, com barras de histórico de status como as de serviços de monitoramento, e separar os serviços por agente. | Tela redesenhada: resumo no topo, uma seção por agente e cada serviço com barra das últimas 40 coletas, uptime e latência média. A API passou a devolver `recent_checks` no `GET /api/services`. | Decisão 11. |
| 29 | Criar agentes pela tela, que até então só eram criados pelo `POST /api/agents` e pelo seed. | Formulário "Novo agente" com react-hook-form + Zod. Nome duplicado (409) aparece no campo Nome. Depois de criar, a tela mostra o token uma única vez, com botão de copiar e instrução de uso no `.env` ou na linha de comando. | Decisão 12. |
| 30 | Criar um teste end-to-end do back-end cobrindo o fluxo completo: cadastrar agente, cadastrar serviço, enviar coletas pelo agente e consultar o histórico. | Teste e2e com `buildApp()` + `app.inject` num banco `monitor_test` separado (migrations via `migrate deploy` no `globalSetup`, `TRUNCATE` no início e trava que recusa banco sem sufixo `_test`). Cobre o fluxo pedido e mais três regras que os unitários só verificam com mock: 401 sem token, agente sem acesso a serviço de outro (404) e coleta de serviço pausado descartada (409). Validado quebrando a ordenação do histórico e o filtro de dono da coleta: o teste certo falhou nos dois casos. | — |
| 31 | Escrever o README explicando a arquitetura, as decisões e o funcionamento do back-end e do agente, registrando que WebSocket seria a alternativa caso a resposta imediata às ações fosse indispensável. | Criou o `README.md` com arquitetura, back-end (organização, banco, rotas, erros, autenticação), agente (loop, envio, backoff, fila), tela, decisões (incluindo polling x WebSocket com o custo de cada um), como rodar, configuração, testes automatizados e roteiro manual, limitações e uso de IA. | — |
| 32 | Subir a stack inteira com `docker compose up -d`, incluindo serviços de teste para o agente monitorar e gerar dados, e documentar esse modo no README. | Dockerfiles da API, do agente e da web (nginx com proxy de `/api/`), serviço `setup` que aplica as migrations e cria o `docker-agent` com 5 serviços de demonstração, token entregue ao agente por volume (`AGENT_TOKEN_FILE`, com 6 testes novos no agente) e container `demo-services` com uma porta estável, uma que cai 20s a cada minuto e uma desligada. Validado: dados chegando pela tela na 8080, `up -d` repetido sem duplicar nada e parada limpa do agente. README com a seção "Tudo com Docker". | — |
