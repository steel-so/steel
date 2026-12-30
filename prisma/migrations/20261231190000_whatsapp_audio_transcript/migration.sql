CREATE TYPE "WhatsAppTranscriptStatus" AS ENUM ('PENDING', 'DONE', 'EMPTY', 'FAILED');

ALTER TABLE "whatsapp_messages"
  ADD COLUMN "transcript" TEXT,
  ADD COLUMN "transcript_status" "WhatsAppTranscriptStatus";

ALTER TABLE "whatsapp_settings"
  ADD COLUMN "audio_transcription_enabled" BOOLEAN NOT NULL DEFAULT true;

ALTER TYPE "AiUsageFeature" ADD VALUE IF NOT EXISTS 'WHATSAPP_TRANSCRIPTION';
