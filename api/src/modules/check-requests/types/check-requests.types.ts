import type { CheckRequestStatus, Prisma } from "../../../generated/prisma/client.js";
import type { toCheckRequestDto } from "../helpers/check-requests.mappers.js";

export type CheckRequestWithResult = Prisma.CheckRequestGetPayload<{ include: { checkResult: true } }>;

export type CheckRequestDto = ReturnType<typeof toCheckRequestDto>;

export type ManualCheckOutcome = {
  created: boolean;
  request: CheckRequestDto;
};

export type ResolvedCheckRequestStatus = `${CheckRequestStatus}`;
