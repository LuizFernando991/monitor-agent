import type { ApiErrorBody } from "../types/api.types";

const GATEWAY_ERROR_STATUSES = new Set([502, 503, 504]);

export class ApiRequestError extends Error {
  readonly status: number;
  readonly body: ApiErrorBody | null;

  constructor(status: number, message: string, body: ApiErrorBody | null) {
    super(message);
    this.name = "ApiRequestError";
    this.status = status;
    this.body = body;
  }
}

async function readErrorBody(response: Response): Promise<ApiErrorBody | null> {
  try {
    return (await response.json()) as ApiErrorBody;
  } catch {
    return null;
  }
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      ...init,
      headers: { Accept: "application/json", ...(init.body ? { "Content-Type": "application/json" } : {}), ...init.headers },
    });
  } catch {
    throw new ApiRequestError(0, "API inacessível", null);
  }

  if (!response.ok) {
    const body = await readErrorBody(response);
    const fallbackMessage = GATEWAY_ERROR_STATUSES.has(response.status) ? "API indisponível" : `Erro ${response.status}`;
    throw new ApiRequestError(response.status, body?.error?.message ?? fallbackMessage, body);
  }

  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}
