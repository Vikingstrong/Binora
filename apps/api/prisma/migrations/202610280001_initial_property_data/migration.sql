-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "PublicationStatus" AS ENUM ('DRAFT', 'PUBLISHED');

-- CreateEnum
CREATE TYPE "ApartmentStatus" AS ENUM ('AVAILABLE', 'RESERVED', 'SOLD');

-- CreateTable
CREATE TABLE "Developer" (
    "id" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "publicationStatus" "PublicationStatus" NOT NULL DEFAULT 'DRAFT',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Developer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Project" (
    "id" UUID NOT NULL,
    "developerId" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "city" VARCHAR(120) NOT NULL,
    "address" VARCHAR(300) NOT NULL,
    "description" VARCHAR(5000) NOT NULL DEFAULT '',
    "publicationStatus" "PublicationStatus" NOT NULL DEFAULT 'DRAFT',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Project_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Building" (
    "id" UUID NOT NULL,
    "developerId" UUID NOT NULL,
    "projectId" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "floorsCount" INTEGER NOT NULL,

    CONSTRAINT "Building_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Floor" (
    "id" UUID NOT NULL,
    "developerId" UUID NOT NULL,
    "buildingId" UUID NOT NULL,
    "number" INTEGER NOT NULL,

    CONSTRAINT "Floor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FloorPlan" (
    "id" UUID NOT NULL,
    "developerId" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "drawingUrl" VARCHAR(2048),
    "geometry" JSONB,
    "geometryVersion" INTEGER,

    CONSTRAINT "FloorPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Apartment" (
    "id" UUID NOT NULL,
    "developerId" UUID NOT NULL,
    "floorId" UUID NOT NULL,
    "floorPlanId" UUID,
    "number" VARCHAR(30) NOT NULL,
    "rooms" INTEGER NOT NULL,
    "area" DECIMAL(8,2) NOT NULL,
    "price" DECIMAL(14,2),
    "currency" VARCHAR(3),
    "status" "ApartmentStatus" NOT NULL DEFAULT 'AVAILABLE',
    "publicationStatus" "PublicationStatus" NOT NULL DEFAULT 'DRAFT',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Apartment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Project_developerId_publicationStatus_idx" ON "Project"("developerId", "publicationStatus");

-- CreateIndex
CREATE UNIQUE INDEX "Project_id_developerId_key" ON "Project"("id", "developerId");

-- CreateIndex
CREATE UNIQUE INDEX "Building_id_developerId_key" ON "Building"("id", "developerId");

-- CreateIndex
CREATE UNIQUE INDEX "Building_projectId_name_key" ON "Building"("projectId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "Floor_id_developerId_key" ON "Floor"("id", "developerId");

-- CreateIndex
CREATE UNIQUE INDEX "Floor_buildingId_number_key" ON "Floor"("buildingId", "number");

-- CreateIndex
CREATE INDEX "FloorPlan_developerId_idx" ON "FloorPlan"("developerId");

-- CreateIndex
CREATE UNIQUE INDEX "FloorPlan_id_developerId_key" ON "FloorPlan"("id", "developerId");

-- CreateIndex
CREATE INDEX "Apartment_floorPlanId_developerId_idx" ON "Apartment"("floorPlanId", "developerId");

-- CreateIndex
CREATE INDEX "Apartment_publicationStatus_id_idx" ON "Apartment"("publicationStatus", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Apartment_floorId_number_key" ON "Apartment"("floorId", "number");

-- AddForeignKey
ALTER TABLE "Project" ADD CONSTRAINT "Project_developerId_fkey" FOREIGN KEY ("developerId") REFERENCES "Developer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Building" ADD CONSTRAINT "Building_projectId_developerId_fkey" FOREIGN KEY ("projectId", "developerId") REFERENCES "Project"("id", "developerId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Floor" ADD CONSTRAINT "Floor_buildingId_developerId_fkey" FOREIGN KEY ("buildingId", "developerId") REFERENCES "Building"("id", "developerId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FloorPlan" ADD CONSTRAINT "FloorPlan_developerId_fkey" FOREIGN KEY ("developerId") REFERENCES "Developer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Apartment" ADD CONSTRAINT "Apartment_floorId_developerId_fkey" FOREIGN KEY ("floorId", "developerId") REFERENCES "Floor"("id", "developerId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Apartment" ADD CONSTRAINT "Apartment_floorPlanId_developerId_fkey" FOREIGN KEY ("floorPlanId", "developerId") REFERENCES "FloorPlan"("id", "developerId") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Invariants also apply to writes outside the API.
ALTER TABLE "Building" ADD CONSTRAINT "Building_floorsCount_positive" CHECK ("floorsCount" > 0);
ALTER TABLE "Floor" ADD CONSTRAINT "Floor_number_positive" CHECK ("number" > 0);
ALTER TABLE "Apartment" ADD CONSTRAINT "Apartment_rooms_positive" CHECK ("rooms" > 0);
ALTER TABLE "Apartment" ADD CONSTRAINT "Apartment_area_positive" CHECK ("area" > 0);
ALTER TABLE "Apartment" ADD CONSTRAINT "Apartment_price_currency" CHECK (
  ("price" IS NULL AND "currency" IS NULL) OR
  ("price" IS NOT NULL AND "price" >= 0 AND "currency" IS NOT NULL AND "currency" ~ '^[A-Z]{3}$')
);
ALTER TABLE "FloorPlan" ADD CONSTRAINT "FloorPlan_geometry_version" CHECK (
  ("geometry" IS NULL AND "geometryVersion" IS NULL) OR
  ("geometry" IS NOT NULL AND "geometryVersion" IS NOT NULL AND "geometryVersion" > 0)
);
