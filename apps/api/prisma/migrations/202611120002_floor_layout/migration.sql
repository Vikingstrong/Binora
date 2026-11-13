CREATE TABLE "FloorLayout" (
 "floorId" UUID NOT NULL PRIMARY KEY,
 "revision" INTEGER NOT NULL DEFAULT 1,
 "document" JSONB NOT NULL,
 "drawingKey" VARCHAR(80),
 "drawingWidth" INTEGER,
 "drawingHeight" INTEGER,
 CONSTRAINT "FloorLayout_floorId_fkey" FOREIGN KEY ("floorId") REFERENCES "Floor"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
