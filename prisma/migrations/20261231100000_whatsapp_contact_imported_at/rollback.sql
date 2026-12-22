-- Manual reversal of 20261231100000_whatsapp_contact_imported_at.
-- Not run by Prisma. Run only after deploying code that no longer reads
-- "imported_at". Loses only the import date; no contact is deleted.

ALTER TABLE "whatsapp_contacts" DROP COLUMN IF EXISTS "imported_at";
