ALTER TABLE "FloorPlan" ADD COLUMN "editorRevision" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "editorCalibration" JSONB;
ALTER TABLE "FloorPlan" ADD CONSTRAINT "FloorPlan_editorRevision_nonnegative" CHECK ("editorRevision" >= 0);
