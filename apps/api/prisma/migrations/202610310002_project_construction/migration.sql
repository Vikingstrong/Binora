CREATE TYPE "ConstructionStatus" AS ENUM ('UNDER_CONSTRUCTION', 'COMPLETED');
ALTER TABLE "Project"
  ADD COLUMN "constructionStatus" "ConstructionStatus",
  ADD COLUMN "completionYear" INTEGER,
  ADD CONSTRAINT "Project_completionYear_check" CHECK (
    "completionYear" IS NULL OR
    ("constructionStatus" IS NOT NULL AND "completionYear" BETWEEN 1900 AND 2200)
  );
CREATE INDEX "Project_publicationStatus_constructionStatus_completionYear_idx"
  ON "Project"("publicationStatus", "constructionStatus", "completionYear");
