-- When the text of a sent message was last edited (null = never edited).
ALTER TABLE "whatsapp_messages" ADD COLUMN "edited_at" TIMESTAMP(3);
