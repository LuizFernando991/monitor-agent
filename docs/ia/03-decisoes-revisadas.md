# Decisões revisadas, corrigidas ou rejeitadas

Mudanças feitas sobre a resposta inicial da IA durante o planejamento, em ordem.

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
