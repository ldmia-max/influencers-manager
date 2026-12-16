import { z } from "zod";

/**
 * La URL se valida a fondo en la capa de datos (`validarUrl`), que
 * ademas comprueba que el dominio sea de una red conocida. Aqui solo se
 * exige que venga algo con forma de texto: repetir la regla en dos
 * sitios garantiza que un dia dejen de coincidir.
 */
export const registrarEntregaSchema = z.object({
  campaignServiceId: z.string().min(1, "Falta el formato"),
  /**
   * Vacia en los formatos efimeros. Que se exija o no lo decide la capa
   * de datos, que es la unica que sabe si el formato deja enlace; aqui
   * no se puede comprobar sin consultar la base.
   */
  url: z.string().nullish(),
  publicadoEn: z.coerce.date().nullish(),
  notas: z.string().max(500, "Máximo 500 caracteres").nullish(),
  /** Solo en formatos efímeros; la capa de datos lo rechaza en el resto. */
  vistasReportadas: z.coerce.number().int().min(0).nullish(),
  /** Respuestas y reacciones juntas: una story no se puede desglosar. */
  interaccionesReportadas: z.coerce.number().int().min(0).nullish(),
  /**
   * Qué formato es la pieza. Obligatorio en la práctica para un combo,
   * que agrupa varios y no permite deducirlo; opcional en el resto, donde
   * el contratado ya lo dice.
   */
  serviceTypeId: z.string().min(1).nullish(),
  /** Contenido de más, fuera de lo contratado. */
  esExtra: z.boolean().optional(),
});

/**
 * Cifras que reporta el creador de una historia o un directo.
 *
 * Las dos son opcionales por separado, pero tiene que llegar alguna: se
 * anota lo que se sabe hoy y lo demas mas tarde, sin que apuntar una
 * borre la otra.
 */
const cifra = z.coerce
  .number({ message: "Escribe un número" })
  .int("Sin decimales")
  .min(0, "No puede ser negativo");

export const cifrasReportadasSchema = z
  .object({
    vistas: cifra.nullish(),
    interacciones: cifra.nullish(),
    meGusta: cifra.nullish(),
    comentarios: cifra.nullish(),
  })
  .refine(
    (v) =>
      v.vistas != null ||
      v.interacciones != null ||
      v.meGusta != null ||
      v.comentarios != null,
    { message: "Indica al menos una cifra" }
  );

export const actualizarEntregaSchema = z
  .object({
    url: z.string().min(1).optional(),
    publicadoEn: z.coerce.date().nullish(),
    notas: z.string().max(500).nullish(),
    /** Qué formato se publicó. La capa de datos valida que sea de la red. */
    serviceTypeId: z.string().min(1).nullish(),
    /** A qué formato contratado cuenta, si se corrigió la red. */
    campaignServiceId: z.string().min(1).optional(),
    esExtra: z.boolean().optional(),
  })
  .refine((d) => Object.keys(d).length > 0, {
    message: "No hay nada que cambiar",
  });

export const fechaLimiteSchema = z.object({
  /** Null quita el plazo, dejando el formato «sin plazo». */
  fechaLimite: z.coerce.date().nullable(),
  /**
   * Aplica la misma fecha a todos los formatos de la campana. Es lo
   * habitual al arrancar; despues se afinan los que difieran.
   */
  aplicarATodos: z.boolean().optional(),
});

export const participacionSchema = z.discriminatedUnion("accion", [
  z.object({
    accion: z.literal("retirar"),
    origen: z.enum(["INFLUENCER", "CLIENTE", "AGENCIA"], {
      message: "Indica quién decidió el retiro",
    }),
    motivo: z.string().max(500, "Máximo 500 caracteres").nullish(),
  }),
  z.object({ accion: z.literal("reactivar") }),
  /** Deshacer un rechazo del cliente: vuelve a quedar pendiente. */
  z.object({ accion: z.literal("devolver-rechazado") }),
]);

/**
 * Cifras de una publicacion que ningun scraper puede leer.
 *
 * Las tres son opcionales por separado y `null` las borra, pero tiene
 * que llegar alguna clave: se anota lo que se sabe hoy y lo demas mas
 * tarde, sin que escribir una borre las otras.
 */
export const cifrasDePublicacionSchema = z
  .object({
    /** Solo en las redes que lo reportan, y nunca en un formato efímero. */
    alcance: cifra.nullish(),
    compartidos: cifra.nullish(),
    reposteos: cifra.nullish(),
  })
  .refine((d) => Object.keys(d).length > 0, {
    message: "No hay nada que cambiar",
  });
