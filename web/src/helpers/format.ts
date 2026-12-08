const dateTimeFormatter = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

export function formatDateTime(value: string | null): string {
  if (!value) return "—";
  return dateTimeFormatter.format(new Date(value));
}

export function formatTimeAgo(value: string | null, now: number = Date.now()): string {
  if (!value) return "nunca conectou";
  const seconds = Math.max(0, Math.round((now - new Date(value).getTime()) / 1000));
  if (seconds < 60) return `visto há ${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `visto há ${minutes}min`;
  return `visto em ${formatDateTime(value)}`;
}

const timeFormatter = new Intl.DateTimeFormat("pt-BR", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

export function formatTime(timestamp: number): string {
  return timeFormatter.format(new Date(timestamp));
}
