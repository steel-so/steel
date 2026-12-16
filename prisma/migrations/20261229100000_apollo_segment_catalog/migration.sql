-- CreateEnum
CREATE TYPE "ApolloKeywordOrigin" AS ENUM ('SEED', 'HARVEST', 'MANUAL');

-- CreateEnum
CREATE TYPE "ApolloKeywordStatus" AS ENUM ('PENDING', 'ACTIVE', 'INACTIVE', 'DISABLED');

-- CreateTable
CREATE TABLE "apollo_segments" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "synonyms" TEXT[],
    "naics_codes" TEXT[],
    "sic_codes" TEXT[],
    "active" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "apollo_segments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "apollo_keywords" (
    "id" TEXT NOT NULL,
    "term" TEXT NOT NULL,
    "normalized_term" TEXT NOT NULL,
    "segment_id" TEXT,
    "origin" "ApolloKeywordOrigin" NOT NULL,
    "last_count" INTEGER,
    "last_count_at" TIMESTAMP(3),
    "status" "ApolloKeywordStatus" NOT NULL DEFAULT 'PENDING',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "apollo_keywords_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "apollo_segments_slug_key" ON "apollo_segments"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "apollo_keywords_normalized_term_key" ON "apollo_keywords"("normalized_term");

-- CreateIndex
CREATE INDEX "apollo_keywords_segment_id_idx" ON "apollo_keywords"("segment_id");

-- CreateIndex
CREATE INDEX "apollo_keywords_status_last_count_at_idx" ON "apollo_keywords"("status", "last_count_at");

-- AddForeignKey
ALTER TABLE "apollo_keywords" ADD CONSTRAINT "apollo_keywords_segment_id_fkey" FOREIGN KEY ("segment_id") REFERENCES "apollo_segments"("id") ON DELETE SET NULL ON UPDATE CASCADE;
