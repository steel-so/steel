CREATE TYPE "crm_apollo_contact_mode" AS ENUM ('ALL', 'EMAIL', 'PHONE');

ALTER TABLE "crm_apollo_imports"
  ADD COLUMN "contact_mode" "crm_apollo_contact_mode" NOT NULL DEFAULT 'ALL';
