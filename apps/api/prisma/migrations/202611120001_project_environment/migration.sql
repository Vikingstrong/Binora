ALTER TABLE "Project" ADD COLUMN "environment" JSONB,
ADD COLUMN "environmentRevision" INTEGER NOT NULL DEFAULT 0;
