import { z } from "zod";
import { agregarInfluencerSchema } from "./campaign";

/**
 * Alta de una contratacion UGC: el mismo perfil y formatos que al
 * anadir un influencer a una campana, mas el cliente para quien se
 * contrata.
 *
 * Los precios del tarifario NO viajan: se leen en el servidor. Lo unico
 * con precio que manda el navegador es el combo, que por definicion no
 * esta en ningun tarifario.
 */
export const crearContratacionUgcSchema = agregarInfluencerSchema.extend({
  clientId: z.string().min(1, "Selecciona el cliente"),
});

export type CrearContratacionUgcPayload = z.infer<
  typeof crearContratacionUgcSchema
>;

/** Nuevo precio unitario de un formato ya contratado. */
export const precioServicioUgcSchema = z.object({
  basePrice: z.coerce
    .number({ message: "Escribe un número" })
    .positive("El precio debe ser mayor que cero"),
});
