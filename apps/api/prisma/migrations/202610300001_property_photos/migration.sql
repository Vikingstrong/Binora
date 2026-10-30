CREATE TABLE "PropertyPhoto" (
  "id" UUID NOT NULL,
  "developerId" UUID NOT NULL,
  "projectId" UUID,
  "storageKey" VARCHAR(80) NOT NULL,
  "altText" VARCHAR(160) NOT NULL,
  "width" INTEGER NOT NULL,
  "height" INTEGER NOT NULL,
  "byteSize" INTEGER NOT NULL,
  "position" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PropertyPhoto_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PropertyPhoto_dimensions" CHECK ("width" > 0 AND "height" > 0 AND "byteSize" > 0 AND "position" >= 0),
  CONSTRAINT "PropertyPhoto_storageKey" CHECK ("storageKey" ~ '^[0-9a-f-]{36}\.webp$')
);
CREATE UNIQUE INDEX "PropertyPhoto_storageKey_key" ON "PropertyPhoto"("storageKey");
CREATE INDEX "PropertyPhoto_developerId_projectId_position_idx" ON "PropertyPhoto"("developerId", "projectId", "position");
ALTER TABLE "PropertyPhoto" ADD CONSTRAINT "PropertyPhoto_developerId_fkey" FOREIGN KEY ("developerId") REFERENCES "Developer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PropertyPhoto" ADD CONSTRAINT "PropertyPhoto_projectId_developerId_fkey" FOREIGN KEY ("projectId", "developerId") REFERENCES "Project"("id", "developerId") ON DELETE RESTRICT ON UPDATE CASCADE;
