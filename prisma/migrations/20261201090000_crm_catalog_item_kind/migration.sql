-- CreateEnum
CREATE TYPE "CrmCatalogItemKind" AS ENUM ('PRODUCT', 'SERVICE');

-- AlterTable
ALTER TABLE "crm_products" ADD COLUMN "kind" "CrmCatalogItemKind" NOT NULL DEFAULT 'PRODUCT';
