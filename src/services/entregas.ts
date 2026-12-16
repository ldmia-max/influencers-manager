import { apiPost, apiPatch, apiDelete } from "./api";

export interface RegistrarEntregaPayload {
  campaignServiceId: string;
  /** Vacia en los formatos efimeros, que se confirman con la fecha. */
  url?: string | null;
  publicadoEn?: string | null;
  notas?: string | null;
  /** Solo en formatos efímeros. */
  vistasReportadas?: number | null;
  /** Respuestas y reacciones juntas. Solo en formatos efímeros. */
  interaccionesReportadas?: number | null;
  /** Qué formato es la pieza. La interfaz lo envía siempre. */
  serviceTypeId?: string | null;
  /** Contenido de más, fuera de lo contratado. */
  esExtra?: boolean;
}

export interface EntregaCreada {
  id: string;
  url: string | null;
  entregadoEn: string;
}

export function registrarEntrega(campaignId: string, datos: RegistrarEntregaPayload) {
  return apiPost<EntregaCreada>(`/api/campaigns/${campaignId}/entregas`, datos);
}

export function actualizarEntrega(
  campaignId: string,
  entregaId: string,
  datos: {
    url?: string;
    publicadoEn?: string | null;
    notas?: string | null;
    serviceTypeId?: string | null;
    campaignServiceId?: string;
    esExtra?: boolean;
  }
) {
  return apiPatch<{ id: string; url: string }>(
    `/api/campaigns/${campaignId}/entregas/${entregaId}`,
    datos
  );
}

export function eliminarEntrega(campaignId: string, entregaId: string) {
  return apiDelete<{ eliminado: string }>(
    `/api/campaigns/${campaignId}/entregas/${entregaId}`
  );
}

/**
 * Quita a un influencer que espera aprobación. Sin motivo: no llegó a
 * estar contratado.
 */
export function descartarInfluencer(campaignId: string, campaignProfileId: string) {
  return apiDelete<{ influencer: { id: string; name: string } }>(
    `/api/campaigns/${campaignId}/influencers/${campaignProfileId}`
  );
}

/**
 * Anota lo que reportó el creador de una historia o directo: vistas,
 * interacciones, o las dos. La que no se manda conserva su último valor.
 */
export function registrarCifras(
  campaignId: string,
  entregaId: string,
  cifras: {
    vistas?: number | null;
    interacciones?: number | null;
    meGusta?: number | null;
    comentarios?: number | null;
  }
) {
  return apiPost<{
    id: string;
    vistas: number | null;
    interacciones: number | null;
    meGusta: number | null;
    comentarios: number | null;
    capturadoEn: string;
  }>(`/api/campaigns/${campaignId}/entregas/${entregaId}/vistas`, cifras);
}

export function fijarFechaLimite(
  campaignId: string,
  servicioId: string,
  datos: { fechaLimite: string | null; aplicarATodos?: boolean }
) {
  return apiPatch<{ id?: string; formatosActualizados?: number }>(
    `/api/campaigns/${campaignId}/formatos/${servicioId}`,
    datos
  );
}

export type AccionParticipacion =
  | { accion: "retirar"; origen: "INFLUENCER" | "CLIENTE" | "AGENCIA"; motivo?: string | null }
  | { accion: "reactivar" }
  /** Deshacer un rechazo del cliente: el influencer vuelve a pendiente. */
  | { accion: "devolver-rechazado" };

export function cambiarParticipacion(
  campaignId: string,
  perfilId: string,
  datos: AccionParticipacion
) {
  return apiPatch<{ id: string; participacion: string }>(
    `/api/campaigns/${campaignId}/participacion/${perfilId}`,
    datos
  );
}
