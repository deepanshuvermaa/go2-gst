CREATE TABLE "StoredDocument" (
  "path" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "organizationId" TEXT,
  "contentType" TEXT NOT NULL,
  "bytes" BYTEA NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "StoredDocument_pkey" PRIMARY KEY ("path")
);

CREATE INDEX "StoredDocument_userId_idx" ON "StoredDocument"("userId");
