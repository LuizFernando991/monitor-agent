export const MAX_CLOCK_SKEW_SECONDS = 60;

export function isTooFarInTheFuture(checkedAt: Date, now: Date): boolean {
  return checkedAt.getTime() - now.getTime() > MAX_CLOCK_SKEW_SECONDS * 1000;
}
