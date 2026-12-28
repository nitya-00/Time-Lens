CREATE TABLE "Friendship" (
  "id" TEXT PRIMARY KEY,
  "senderId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "recipientId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "invitedEmail" TEXT NOT NULL,
  "accepted" BOOLEAN NOT NULL DEFAULT false,
  "senderDay" BOOLEAN NOT NULL DEFAULT false,
  "recipientDay" BOOLEAN NOT NULL DEFAULT false,
  "senderStatus" BOOLEAN NOT NULL DEFAULT false,
  "recipientStatus" BOOLEAN NOT NULL DEFAULT false,
  "senderSeen" TIMESTAMP(3),
  "recipientSeen" TIMESTAMP(3),
  CHECK ("senderId" <> "recipientId"),
  CHECK ("accepted" OR NOT ("senderDay" OR "recipientDay" OR "senderStatus" OR "recipientStatus"))
);
CREATE UNIQUE INDEX "Friendship_pair" ON "Friendship" (LEAST("senderId","recipientId"), GREATEST("senderId","recipientId"));
CREATE INDEX "Friendship_senderId_idx" ON "Friendship" ("senderId");
CREATE INDEX "Friendship_recipientId_idx" ON "Friendship" ("recipientId");
-- Only the trusted server role can manage consent.
ALTER TABLE "Friendship" ENABLE ROW LEVEL SECURITY;
