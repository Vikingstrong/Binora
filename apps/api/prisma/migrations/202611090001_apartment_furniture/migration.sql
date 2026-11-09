CREATE TABLE "ApartmentFurniture" (
  "userId" UUID NOT NULL,
  "apartmentId" UUID NOT NULL,
  "furniture" JSONB NOT NULL,
  "revision" INTEGER NOT NULL DEFAULT 1,
  "sourcePlanId" UUID NOT NULL,
  "sourceRevision" INTEGER NOT NULL,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "ApartmentFurniture_pkey" PRIMARY KEY ("userId", "apartmentId"),
  CONSTRAINT "ApartmentFurniture_revision_check" CHECK ("revision" > 0 AND "sourceRevision" >= 0),
  CONSTRAINT "ApartmentFurniture_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ApartmentFurniture_apartmentId_fkey" FOREIGN KEY ("apartmentId") REFERENCES "Apartment"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "ApartmentFurniture_apartmentId_idx" ON "ApartmentFurniture"("apartmentId");
