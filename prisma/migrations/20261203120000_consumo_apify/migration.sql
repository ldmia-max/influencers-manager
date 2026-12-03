-- Lo que cuesta cada llamada a Apify, por campana, para presupuestarlo.

-- CreateEnum
CREATE TYPE "MotivoConsumoApify" AS ENUM ('METRICAS_MANUAL', 'METRICAS_DIARIA', 'PERFIL', 'BUSQUEDA_IA');

-- CreateTable
CREATE TABLE "ConsumoApify" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "motivo" "MotivoConsumoApify" NOT NULL,
    "actor" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "costoEjecucionUsd" DECIMAL(12,6) NOT NULL,
    "costoUsd" DECIMAL(12,6) NOT NULL,
    "publicaciones" INTEGER NOT NULL DEFAULT 0,
    "guardadas" INTEGER NOT NULL DEFAULT 0,
    "detalle" TEXT,
    "campaignId" TEXT,
    "usuarioId" TEXT,

    CONSTRAINT "ConsumoApify_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ConsumoApify_campaignId_createdAt_idx" ON "ConsumoApify"("campaignId", "createdAt");

-- CreateIndex
CREATE INDEX "ConsumoApify_createdAt_idx" ON "ConsumoApify"("createdAt");

-- AddForeignKey
ALTER TABLE "ConsumoApify" ADD CONSTRAINT "ConsumoApify_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConsumoApify" ADD CONSTRAINT "ConsumoApify_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

