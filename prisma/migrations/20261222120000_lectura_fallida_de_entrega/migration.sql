-- Ultimo intento fallido de leer las metricas de una publicacion.
ALTER TABLE "CampaignEntrega" ADD COLUMN "lecturaFallidaEn" TIMESTAMP(3);
ALTER TABLE "CampaignEntrega" ADD COLUMN "motivoLecturaFallida" TEXT;
