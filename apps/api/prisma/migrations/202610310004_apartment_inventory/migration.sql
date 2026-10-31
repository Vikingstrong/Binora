ALTER TABLE "Apartment" ADD COLUMN "description" VARCHAR(5000) NOT NULL DEFAULT '';
ALTER TABLE "Apartment" DROP CONSTRAINT "Apartment_rooms_positive";
ALTER TABLE "Apartment" ADD CONSTRAINT "Apartment_rooms_range" CHECK ("rooms" BETWEEN 0 AND 100);
CREATE TABLE "ApartmentPhoto" (
 "id" UUID NOT NULL PRIMARY KEY,
 "apartmentId" UUID NOT NULL REFERENCES "Apartment"("id") ON DELETE RESTRICT,
 "storageKey" VARCHAR(80) NOT NULL UNIQUE,
 "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "ApartmentPhoto_apartmentId_createdAt_idx" ON "ApartmentPhoto"("apartmentId", "createdAt");
ALTER TABLE "Building" ADD COLUMN "description" VARCHAR(5000) NOT NULL DEFAULT '';
