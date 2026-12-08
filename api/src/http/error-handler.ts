import type { FastifyError, FastifyReply, FastifyRequest } from "fastify";
import { AppError } from "../shared/errors.js";

export function errorHandler(error: FastifyError | Error, request: FastifyRequest, reply: FastifyReply) {
  if (error instanceof AppError) {
    return reply.code(error.statusCode).send({
      error: { code: error.code, message: error.message, details: error.details },
    });
  }

  const statusCode = "statusCode" in error && typeof error.statusCode === "number" ? error.statusCode : 500;

  if (statusCode < 500) {
    return reply.code(statusCode).send({
      error: { code: "BAD_REQUEST", message: error.message },
    });
  }

  request.log.error(error);
  return reply.code(500).send({
    error: { code: "INTERNAL_ERROR", message: "Erro interno" },
  });
}
