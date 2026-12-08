import { prisma } from "../../infra/database/prisma.js";
import { ConflictError } from "../../shared/errors.js";
import { isUniqueConstraintError } from "../../shared/prisma-errors.js";
import { generateAgentToken, hashAgentToken } from "../../shared/security/token.js";
import { toAgentDto } from "./helpers/agents.mappers.js";
import type { CreateAgentInput } from "./types/agents.types.js";

export async function listAgents() {
  const agents = await prisma.agent.findMany({ orderBy: { id: "asc" } });
  const now = new Date();
  return agents.map((agent) => toAgentDto(agent, now));
}

export async function createAgent(input: CreateAgentInput) {
  const token = generateAgentToken();
  try {
    const agent = await prisma.agent.create({
      data: { name: input.name, tokenHash: hashAgentToken(token) },
    });
    return { ...toAgentDto(agent, new Date()), token };
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new ConflictError(`Já existe um agente com o nome "${input.name}"`);
    }
    throw error;
  }
}
