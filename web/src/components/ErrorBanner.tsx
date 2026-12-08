import { formatTime } from "../helpers/format";
import type { ErrorBannerProps } from "../types/components.types";

export function ErrorBanner({ title, error, lastUpdatedAt }: ErrorBannerProps) {
  if (!error) return null;
  return (
    <div className="error-banner" role="alert">
      <strong>{title}:</strong> {error.message}. Tentando de novo automaticamente.
      {lastUpdatedAt > 0 && <> Os dados abaixo são de {formatTime(lastUpdatedAt)} e podem estar desatualizados.</>}
    </div>
  );
}
