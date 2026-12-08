import { prisma } from "../src/infra/database/prisma.js";
import { generateAgentToken, hashAgentToken } from "../src/shared/security/token.js";

const AGENT_NAME = "lab-agent-01";

const existing = await prisma.agent.findUnique({ where: { name: AGENT_NAME } });

if (existing) {
  console.log(`Agente "${AGENT_NAME}" já existe (id ${existing.id}). Nada a fazer.`);
  console.log("O token só é exibido na criação. Para um novo token, crie outro agente via POST /api/agents.");
} else {
  const token = generateAgentToken();
  const agent = await prisma.agent.create({
    data: { name: AGENT_NAME, tokenHash: hashAgentToken(token) },
  });
  console.log(`Agente "${agent.name}" criado (id ${agent.id}).`);
  console.log(`AGENT_TOKEN=${token}`);
  console.log("Copie a linha acima para o .env. O token não é exibido novamente.");
}

await prisma.$disconnect();
