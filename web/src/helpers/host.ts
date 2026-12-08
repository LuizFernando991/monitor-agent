import { z } from "zod";

const HOSTNAME_REGEX =
  /^(?![\d.]+$)(?=.{1,253}$)[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;

export function isValidHost(value: string): boolean {
  return z.ipv4().safeParse(value).success || z.ipv6().safeParse(value).success || HOSTNAME_REGEX.test(value);
}
