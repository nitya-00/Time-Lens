ALTER TABLE "Friendship"
  ADD COLUMN "senderDetails" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "recipientDetails" BOOLEAN NOT NULL DEFAULT false;
