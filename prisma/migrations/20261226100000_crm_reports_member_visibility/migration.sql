-- CreateEnum
CREATE TYPE "CrmReportsMemberVisibility" AS ENUM ('ALL', 'OWN');

-- AlterTable
ALTER TABLE "crm_settings" ADD COLUMN "reports_member_visibility" "CrmReportsMemberVisibility" NOT NULL DEFAULT 'OWN';
