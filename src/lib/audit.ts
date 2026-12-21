import "server-only";
import { prisma } from "@/lib/prisma";
import type { AuditActor, Prisma } from "@prisma/client";

/**
 * Registro de auditoria: quien hizo que y cuando.
 *
 * Nace de un hueco concreto: si un cliente decia "yo no aprobe eso", no
 * habia forma de demostrar nada. Y como en esta aplicacion borrar es
 * fisico, una eliminacion no dejaba rastro alguno.
 *
 * No se registra todo. Un log de cada lectura y cada edicion menor se
 * vuelve ilegible y nadie lo mira. Se anotan los hechos que alguien
 * podria tener que reconstruir o discutir: accesos, cambios de estado
 * de campana, decisiones del cliente, cambios de dinero, borrados y
 * gestion de cuentas.
 */

interface EntradaAuditoria {
  action: string;
  entity: string;
  entityId?: string | null;
  actorType: AuditActor;
  actorId?: string | null;
  actorEmail?: string | null;
  summary?: string;
  metadata?: Prisma.InputJsonValue;
  /** Cabeceras de la peticion, si el punto de llamada las tiene. */
  req?: Request;
}

function ipDe(req?: Request): string | null {
  if (!req) return null;
  // Detras de Traefik la real es la primera de x-forwarded-for; el
  // resto son los proxies intermedios.
  const reenviada = req.headers.get("x-forwarded-for");
  if (reenviada) return reenviada.split(",")[0].trim();
  return req.headers.get("x-real-ip");
}

/**
 * Anota un hecho. NUNCA lanza.
 *
 * Si auditar fallara y esa excepcion subiera, un problema al escribir
 * el registro tumbaria la operacion que se estaba auditando: se
 * perderia el dato Y la accion. Preferimos perder la anotacion y
 * dejarla en el log del servidor.
 */
export async function auditar(entrada: EntradaAuditoria): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        action: entrada.action,
        entity: entrada.entity,
        entityId: entrada.entityId ?? null,
        actorType: entrada.actorType,
        actorId: entrada.actorId ?? null,
        actorEmail: entrada.actorEmail ?? null,
        summary: entrada.summary,
        metadata: entrada.metadata,
        ip: ipDe(entrada.req),
        userAgent: entrada.req?.headers.get("user-agent")?.slice(0, 300) ?? null,
      },
    });
  } catch (error) {
    console.error("[auditoria] No se pudo registrar:", entrada.action, error);
  }
}

/** Acciones registradas, en un solo sitio para que no se inventen sobre la marcha. */
export const ACCIONES = {
  loginOk: "auth.login_ok",
  loginFallido: "auth.login_failed",
  cuentaBloqueada: "auth.locked",

  campanaEstado: "campaign.status_changed",
  campanaMargen: "campaign.markup_changed",

  aprobacionVerificada: "approval.verified",
  aprobacionEnviada: "approval.submitted",

  perfilBorrado: "profile.deleted",
  categoriaBorrada: "category.deleted",

  usuarioCreado: "user.created",
  usuarioModificado: "user.updated",
  usuarioBorrado: "user.deleted",

  accesoPortalConcedido: "client.access_granted",
  accesoPortalRevocado: "client.access_revoked",

  /// Se pidio un enlace para poner contrasena en el portal. Queda
  /// constancia aunque el correo no exista: lo que importa auditar es el
  /// intento, y la respuesta al navegador es la misma en los dos casos
  /// para no revelar que correos tienen acceso.
  contrasenaPortalSolicitada: "client.password_link_requested",
  /// El cliente eligio contrasena con ese enlace.
  contrasenaPortalCambiada: "client.password_changed",
  /// Enlace de acceso directo al portal, sin contrasena: quien lo emitio,
  /// quien lo retiro y cada vez que se abrio. Es la puerta mas comoda
  /// del portal, asi que es la que mas rastro tiene que dejar.
  enlaceAccesoCreado: "client.direct_link_created",
  enlaceAccesoRevocado: "client.direct_link_revoked",
  enlaceAccesoUsado: "client.direct_link_used",

  /// Retirar a un influencer cambia lo que cuesta la campana, asi que
  /// deja rastro igual que el margen.
  influencerRetirado: "campaign.influencer_withdrawn",
  influencerReactivado: "campaign.influencer_reinstated",
  /// Deshacer un rechazo del cliente. Mercadeo devuelve a la propuesta a
  /// alguien que el cliente habia descartado, asi que queda constancia
  /// de quien lo hizo y de por que lo habia rechazado.
  rechazoDeshecho: "campaign.rejection_undone",
  influencerAnadido: "campaign.influencer_added",
  /// Cifras que ningun scraper lee —alcance, compartidos y reposteos—
  /// escritas a mano sobre una publicacion. Quedan sin fuente que las
  /// respalde, asi que la trazabilidad es quien las anoto.
  cifrasDePublicacionAnotadas: "campaign.delivery_figures_set",
  /// Dinero que sale: un abono a un influencer, y deshacerlo.
  abonoRegistrado: "pago.abono_registrado",
  abonoEliminado: "pago.abono_eliminado",
  /// Aviso a contabilidad de que los papeles estan y se puede pagar. La
  /// tabla solo guarda el ultimo; aqui queda cada envio y quien pulso.
  avisoDePagoEnviado: "pago.aviso_enviado",
  /// Correo de que un influencer quedo pagado. Lo dispara el pago, no
  /// un boton: queda aqui para saber que salio y a donde.
  pagoRealizadoNotificado: "pago.pago_notificado",
  /// Aprobar en nombre del cliente un gasto que el no ha visto.
  influencerAprobadoPorAgencia: "campaign.influencer_approved_by_agency",
  /// Rechazar en nombre del cliente, y decidir un formato suyo. Misma
  /// razon: es una respuesta que el cliente no dio con su enlace.
  influencerRechazadoPorAgencia: "campaign.influencer_rejected_by_agency",
  formatoDecididoPorAgencia: "campaign.service_decided_by_agency",
  /// Repreciar un formato ya contratado. Es dinero acordado que
  /// cambia despues de acordarse: el cliente lo aprobo a un importe y
  /// pasa a otro, y contabilidad le pagara al influencer por el nuevo.
  formatoRepreciado: "campaign.service_price_changed",
  /// Quitar un tanteo que el cliente nunca vio. Es el unico borrado real
  /// de un influencer en una campana, asi que se registra aqui lo que
  /// deja de existir en la tabla.
  influencerDescartado: "campaign.influencer_discarded",
  /// Se volvio a mandar por correo un enlace de revision que ya
  /// existia. Queda registrado porque la pregunta que llega despues es
  /// siempre "¿se le mandó o no?", y el boton se pulsa justo cuando el
  /// correo esta fallando y nadie se fia de lo que dice la pantalla.
  enlaceRevisionReenviado: "campaign.review_link_resent",
  /// Una ejecucion de Apify y lo que costo: el saldo es dinero de la
  /// agencia y la barra del menu solo dice cuanto queda, no en que se fue.
  consumoApify: "apify.consumo",
  /// Contrataciones UGC: gasto de la agencia por cliente. Se auditan
  /// alta, cambio de precio y borrado porque mueven dinero que luego
  /// paga contabilidad.
  ugcContratado: "ugc.contracted",
  ugcRepreciado: "ugc.service_price_changed",
  ugcFechaCambiada: "ugc.date_changed",
  ugcEliminado: "ugc.deleted",
} as const;
