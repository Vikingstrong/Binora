ALTER TABLE "Developer" ADD COLUMN "homepagePosition" INTEGER;
CREATE UNIQUE INDEX "Developer_homepagePosition_key" ON "Developer"("homepagePosition");
ALTER TABLE "Developer" ADD CONSTRAINT "Developer_homepagePosition_range" CHECK ("homepagePosition" BETWEEN 1 AND 3);
