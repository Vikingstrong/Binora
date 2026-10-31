CREATE TABLE "Conversation" (
 "id" UUID PRIMARY KEY, "buyerId" UUID NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
 "apartmentId" UUID NOT NULL REFERENCES "Apartment"("id") ON DELETE RESTRICT,
 "assignedAdminId" UUID REFERENCES "User"("id") ON DELETE SET NULL,
 "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE("buyerId","apartmentId")
);
CREATE INDEX "Conversation_assignedAdminId_updatedAt_idx" ON "Conversation"("assignedAdminId","updatedAt");
CREATE INDEX "Conversation_apartmentId_idx" ON "Conversation"("apartmentId");
CREATE TABLE "Message" (
 "id" UUID PRIMARY KEY, "conversationId" UUID NOT NULL REFERENCES "Conversation"("id") ON DELETE CASCADE,
 "senderId" UUID REFERENCES "User"("id") ON DELETE SET NULL, "clientId" UUID NOT NULL,
 "side" VARCHAR(10) NOT NULL CHECK ("side" IN ('BUYER','ADMIN')),
 "text" VARCHAR(2000) NOT NULL CHECK (length(btrim("text")) > 0),
 "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE("conversationId","clientId")
);
CREATE INDEX "Message_conversationId_createdAt_id_idx" ON "Message"("conversationId","createdAt","id");
CREATE INDEX "Message_senderId_createdAt_idx" ON "Message"("senderId","createdAt");
