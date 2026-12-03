ALTER TABLE "crm_mailing_list_members" ALTER COLUMN "email" DROP NOT NULL;
ALTER TABLE "crm_mailing_list_members" ADD COLUMN "phone" TEXT;
CREATE UNIQUE INDEX "crm_mailing_list_members_mailing_list_id_phone_key" ON "crm_mailing_list_members"("mailing_list_id", "phone");
