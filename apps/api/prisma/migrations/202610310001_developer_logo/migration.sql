CREATE TABLE "DeveloperLogo" (
 "id" UUID NOT NULL,
 "developerId" UUID NOT NULL,
 "storageKey" VARCHAR(80) NOT NULL,
 "altText" VARCHAR(160) NOT NULL,
 "width" INTEGER NOT NULL,
 "height" INTEGER NOT NULL,
 "byteSize" INTEGER NOT NULL,
 "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMPTZ(3) NOT NULL,
 CONSTRAINT "DeveloperLogo_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "DeveloperLogo_dimensions" CHECK ("width" > 0 AND "height" > 0 AND "byteSize" > 0),
 CONSTRAINT "DeveloperLogo_storageKey" CHECK ("storageKey" ~ '^[0-9a-f-]{36}\.webp$')
);
CREATE UNIQUE INDEX "DeveloperLogo_developerId_key" ON "DeveloperLogo"("developerId");
CREATE UNIQUE INDEX "DeveloperLogo_storageKey_key" ON "DeveloperLogo"("storageKey");
ALTER TABLE "DeveloperLogo" ADD CONSTRAINT "DeveloperLogo_developerId_fkey" FOREIGN KEY ("developerId") REFERENCES "Developer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
