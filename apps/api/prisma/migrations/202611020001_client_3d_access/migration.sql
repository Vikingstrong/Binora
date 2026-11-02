CREATE TABLE "ApartmentViewGrant" (
  "userId" UUID NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
  "apartmentId" UUID NOT NULL REFERENCES "Apartment"("id") ON DELETE CASCADE,
  "expiresAt" TIMESTAMPTZ(3) NOT NULL,
  PRIMARY KEY ("userId", "apartmentId")
);
CREATE INDEX "ApartmentViewGrant_expiresAt_idx" ON "ApartmentViewGrant"("expiresAt");
CREATE TABLE "ViewBalanceEntry" (
  "id" UUID NOT NULL PRIMARY KEY,
  "userId" UUID NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
  "apartmentId" UUID NOT NULL REFERENCES "Apartment"("id") ON DELETE CASCADE,
  "delta" INTEGER NOT NULL CHECK ("delta" = -1),
  "balanceAfter" INTEGER NOT NULL CHECK ("balanceAfter" >= 0),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "ViewBalanceEntry_userId_createdAt_idx" ON "ViewBalanceEntry"("userId", "createdAt");
