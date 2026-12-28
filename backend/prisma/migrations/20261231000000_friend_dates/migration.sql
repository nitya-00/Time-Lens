ALTER TABLE "Friendship"
  ADD COLUMN "senderFrom" DATE,
  ADD COLUMN "senderTo" DATE,
  ADD COLUMN "recipientFrom" DATE,
  ADD COLUMN "recipientTo" DATE,
  ADD CHECK (("senderFrom" IS NULL AND "senderTo" IS NULL) OR
    ("senderDay" AND "senderFrom" IS NOT NULL AND "senderTo" IS NOT NULL AND "senderFrom" <= "senderTo")),
  ADD CHECK (("recipientFrom" IS NULL AND "recipientTo" IS NULL) OR
    ("recipientDay" AND "recipientFrom" IS NOT NULL AND "recipientTo" IS NOT NULL AND "recipientFrom" <= "recipientTo"));
