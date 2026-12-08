const BEARER_HEADER_REGEX = /^Bearer\s+([A-Za-z0-9_-]{20,200})$/i;

export function extractBearerToken(authorizationHeader: string | undefined): string | null {
  if (!authorizationHeader) return null;
  const match = BEARER_HEADER_REGEX.exec(authorizationHeader.trim());
  return match?.[1] ?? null;
}
