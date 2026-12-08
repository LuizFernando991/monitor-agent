import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { prisma } from "../src/infra/database/prisma.js";
import { generateAgentToken, hashAgentToken } from "../src/shared/security/token.js";

const DEMO_AGENT_NAME = process.env.DEMO_AGENT_NAME ?? "docker-agent";
const TOKEN_FILE = process.env.AGENT_TOKEN_FILE ?? "/run/agent-token/token";

const DEMO_SERVICES = [
  { name: "Demo estável", host: "demo-services", port: 8001, intervalSeconds: 5 },
  { name: "Demo instável", host: "demo-services", port: 8002, intervalSeconds: 5 },
  { name: "Demo desligado", host: "demo-services", port: 8003, intervalSeconds: 10 },
  { name: "API de monitoramento", host: "api", port: 3000, intervalSeconds: 10 },
  { name: "PostgreSQL", host: "db", port: 5432, intervalSeconds: 10 },
];

function readSavedToken(): string | null {
  try {
    return readFileSync(TOKEN_FILE, "utf-8").trim() || null;
  } catch {
    return null;
  }
}

function saveToken(token: string) {
  mkdirSync(dirname(TOKEN_FILE), { recursive: true });
  writeFileSync(TOKEN_FILE, `${token}\n`, { mode: 0o600 });
}

const existingAgent = await prisma.agent.findUnique({ where: { name: DEMO_AGENT_NAME } });

if (!existingAgent) {
  const token = generateAgentToken();
  await prisma.agent.create({
    data: { name: DEMO_AGENT_NAME, tokenHash: hashAgentToken(token), services: { create: DEMO_SERVICES } },
  });
  saveToken(token);
  console.log(`Agente "${DEMO_AGENT_NAME}" criado com ${DEMO_SERVICES.length} serviços de demonstração.`);
} else {
  const savedToken = readSavedToken();
  if (savedToken && hashAgentToken(savedToken) === existingAgent.tokenHash) {
    console.log(`Agente "${DEMO_AGENT_NAME}" já configurado. Nada a fazer.`);
  } else {
    const token = generateAgentToken();
    await prisma.agent.update({ where: { id: existingAgent.id }, data: { tokenHash: hashAgentToken(token) } });
    saveToken(token);
    console.log(`Agente "${DEMO_AGENT_NAME}" já existia sem token salvo: token renovado.`);
  }
}

await prisma.$disconnect();
