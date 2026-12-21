-- AlterTable
ALTER TABLE "PagoInfluencer" ADD COLUMN     "contratacionUgcId" TEXT,
ALTER COLUMN "campaignProfileId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "ContratacionUgc" (
    "id" TEXT NOT NULL,
    "profileId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "contratadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "creadoPorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContratacionUgc_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ServicioUgc" (
    "id" TEXT NOT NULL,
    "contratacionId" TEXT NOT NULL,
    "platformId" TEXT NOT NULL,
    "serviceTypeId" TEXT,
    "descripcion" TEXT NOT NULL,
    "esCombo" BOOLEAN NOT NULL DEFAULT false,
    "quantity" INTEGER NOT NULL,
    "basePrice" DECIMAL(10,2) NOT NULL,

    CONSTRAINT "ServicioUgc_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ContratacionUgc_clientId_idx" ON "ContratacionUgc"("clientId");

-- CreateIndex
CREATE INDEX "ContratacionUgc_profileId_idx" ON "ContratacionUgc"("profileId");

-- CreateIndex
CREATE INDEX "ContratacionUgc_contratadoEn_idx" ON "ContratacionUgc"("contratadoEn");

-- CreateIndex
CREATE INDEX "ServicioUgc_contratacionId_idx" ON "ServicioUgc"("contratacionId");

-- CreateIndex
CREATE UNIQUE INDEX "PagoInfluencer_contratacionUgcId_key" ON "PagoInfluencer"("contratacionUgcId");

-- AddForeignKey
ALTER TABLE "PagoInfluencer" ADD CONSTRAINT "PagoInfluencer_contratacionUgcId_fkey" FOREIGN KEY ("contratacionUgcId") REFERENCES "ContratacionUgc"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContratacionUgc" ADD CONSTRAINT "ContratacionUgc_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "Profile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContratacionUgc" ADD CONSTRAINT "ContratacionUgc_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContratacionUgc" ADD CONSTRAINT "ContratacionUgc_creadoPorId_fkey" FOREIGN KEY ("creadoPorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServicioUgc" ADD CONSTRAINT "ServicioUgc_contratacionId_fkey" FOREIGN KEY ("contratacionId") REFERENCES "ContratacionUgc"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServicioUgc" ADD CONSTRAINT "ServicioUgc_platformId_fkey" FOREIGN KEY ("platformId") REFERENCES "SocialPlatform"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServicioUgc" ADD CONSTRAINT "ServicioUgc_serviceTypeId_fkey" FOREIGN KEY ("serviceTypeId") REFERENCES "ServiceType"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Cada pago es de una sola cosa: un influencer en una campana o una
-- contratacion UGC. Sin esto un pago podria quedar huerfano (sin
-- ninguna) o contarse dos veces (con las dos), y su importe saldria de
-- un sitio u otro segun quien lo leyera.
ALTER TABLE "PagoInfluencer" ADD CONSTRAINT "PagoInfluencer_un_solo_origen"
  CHECK (num_nonnulls("campaignProfileId", "contratacionUgcId") = 1);
