-- CreateEnum
CREATE TYPE "check_request_status" AS ENUM ('pending', 'done', 'expired');

-- CreateTable
CREATE TABLE "check_requests" (
    "id" SERIAL NOT NULL,
    "service_id" INTEGER NOT NULL,
    "status" "check_request_status" NOT NULL DEFAULT 'pending',
    "requested_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMPTZ(3),
    "check_result_id" INTEGER,

    CONSTRAINT "check_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "check_requests_check_result_id_key" ON "check_requests"("check_result_id");

-- AddForeignKey
ALTER TABLE "check_requests" ADD CONSTRAINT "check_requests_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "check_requests" ADD CONSTRAINT "check_requests_check_result_id_fkey" FOREIGN KEY ("check_result_id") REFERENCES "check_results"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateIndex
CREATE UNIQUE INDEX "check_requests_one_pending_per_service" ON "check_requests"("service_id") WHERE "status" = 'pending';

-- AddCheckConstraint
ALTER TABLE "check_requests" ADD CONSTRAINT "check_requests_done_has_result" CHECK (("status" = 'done') = ("check_result_id" IS NOT NULL AND "completed_at" IS NOT NULL));
