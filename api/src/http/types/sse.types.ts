export type SseMessage = {
  event: string;
  id?: string;
  data: unknown;
};

export type SseStream = {
  send(message: SseMessage): void;
  onClose(handler: () => void): void;
  close(): void;
};
