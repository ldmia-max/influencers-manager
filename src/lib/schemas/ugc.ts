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

/**
 * Nueva fecha de una contratacion, como dia de calendario "YYYY-MM-DD".
 *
 * Se guarda a mediodia UTC, igual que la fecha de la cuenta de cobro: a
 * medianoche, en Bogota se leeria como el dia anterior —y una del dia 1
 * caeria en el mes de antes, en la General y en /pagos—.
 */
export const fechaContratacionUgcSchema = z.object({
  fecha: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha no válida")
    // Que el dia exista: Date convierte en silencio un 31 de febrero en
    // 3 de marzo, y se guardaria una fecha que nadie escribio.
    .refine((v) => {
      const d = new Date(`${v}T12:00:00.000Z`);
      return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
    }, "Fecha no válida")
    .transform((v) => new Date(`${v}T12:00:00.000Z`)),
});

/** Nuevo precio unitario de un formato ya contratado. */
export const precioServicioUgcSchema = z.object({
  basePrice: z.coerce
    .number({ message: "Escribe un número" })
    .positive("El precio debe ser mayor que cero"),
});
