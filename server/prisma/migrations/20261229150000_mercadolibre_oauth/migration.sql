CREATE TABLE "MercadoLibreConnection" (
    "userId" TEXT NOT NULL,
    "sellerId" TEXT NOT NULL,
    "nickname" TEXT NOT NULL,
    "accessCipher" TEXT NOT NULL,
    "refreshCipher" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "connectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "needsReauth" BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT "MercadoLibreConnection_pkey" PRIMARY KEY ("userId")
);
CREATE UNIQUE INDEX "MercadoLibreConnection_sellerId_key" ON "MercadoLibreConnection"("sellerId");
ALTER TABLE "MercadoLibreConnection" ADD CONSTRAINT "MercadoLibreConnection_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "MercadoLibreAttempt" (
    "stateHash" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "verifierCipher" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "MercadoLibreAttempt_pkey" PRIMARY KEY ("stateHash")
);
CREATE UNIQUE INDEX "MercadoLibreAttempt_sessionId_key" ON "MercadoLibreAttempt"("sessionId");
CREATE INDEX "MercadoLibreAttempt_expiresAt_idx" ON "MercadoLibreAttempt"("expiresAt");
ALTER TABLE "MercadoLibreAttempt" ADD CONSTRAINT "MercadoLibreAttempt_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "Session"("id") ON DELETE CASCADE ON UPDATE CASCADE;
