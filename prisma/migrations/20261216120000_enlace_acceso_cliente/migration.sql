-- CreateTable
CREATE TABLE "EnlaceAccesoCliente" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revocadoEn" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "verTodas" BOOLEAN NOT NULL DEFAULT true,
    "usos" INTEGER NOT NULL DEFAULT 0,
    "ultimoUsoEn" TIMESTAMP(3),
    "clientContactId" TEXT NOT NULL,
    "creadoPorId" TEXT,

    CONSTRAINT "EnlaceAccesoCliente_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EnlaceAccesoCliente_tokenHash_key" ON "EnlaceAccesoCliente"("tokenHash");

-- CreateIndex
CREATE INDEX "EnlaceAccesoCliente_clientContactId_idx" ON "EnlaceAccesoCliente"("clientContactId");

-- AddForeignKey
ALTER TABLE "EnlaceAccesoCliente" ADD CONSTRAINT "EnlaceAccesoCliente_clientContactId_fkey" FOREIGN KEY ("clientContactId") REFERENCES "ClientContact"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EnlaceAccesoCliente" ADD CONSTRAINT "EnlaceAccesoCliente_creadoPorId_fkey" FOREIGN KEY ("creadoPorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

