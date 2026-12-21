import { Suspense } from "react";
import { connection } from "next/server";
import { ShieldCheck } from "lucide-react";
import { getAuditLog, getAuditActions } from "@/data-access/audit";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ACCIONES } from "@/lib/audit";

/**
 * Registro de auditoria. Solo ADMIN: el layout de /admin ya lo exige.
 *
 * Es de SOLO LECTURA a proposito, sin borrar ni editar: un registro que
 * se puede alterar desde la propia aplicacion no prueba nada.
 */

type Accion = (typeof ACCIONES)[keyof typeof ACCIONES];

/**
 * Nombre legible de cada accion. Tipado contra ACCIONES para que una
 * accion nueva no compile sin su etiqueta: sin ella el filtro y la tabla
 * mostraban el codigo interno («campaign.influencer_discarded»), que no
 * le dice nada a quien usa la aplicacion.
 */
const ETIQUETAS_ACTUALES: Record<Accion, string> = {
  "auth.login_ok": "Acceso",
  "auth.login_failed": "Acceso fallido",
  "auth.locked": "Cuenta bloqueada",
  "campaign.status_changed": "Cambio de etapa de campaña",
  "campaign.markup_changed": "Cambio de margen",
  "approval.verified": "Cliente verificado",
  "approval.submitted": "Aprobación enviada por el cliente",
  "profile.deleted": "Perfil eliminado",
  "category.deleted": "Categoría eliminada",
  "user.created": "Usuario creado",
  "user.updated": "Usuario modificado",
  "user.deleted": "Usuario eliminado",
  "client.access_granted": "Acceso al portal concedido",
  "client.access_revoked": "Acceso al portal revocado",
  "client.password_link_requested": "Enlace de contraseña solicitado",
  "client.password_changed": "Contraseña del portal cambiada",
  "client.direct_link_created": "Enlace de acceso directo creado",
  "client.direct_link_revoked": "Enlace de acceso directo revocado",
  "client.direct_link_used": "Entrada por enlace de acceso directo",
  "campaign.influencer_withdrawn": "Influencer retirado",
  "campaign.influencer_reinstated": "Influencer devuelto a la campaña",
  "campaign.rejection_undone": "Rechazo del cliente deshecho",
  "campaign.influencer_added": "Influencer añadido a campaña",
  "campaign.delivery_figures_set": "Cifras de publicación anotadas",
  "pago.abono_registrado": "Abono registrado",
  "pago.abono_eliminado": "Abono eliminado",
  "pago.aviso_enviado": "Aviso de pago a contabilidad",
  "pago.pago_notificado": "Pago notificado al influencer",
  "campaign.influencer_approved_by_agency": "Influencer aprobado por la agencia",
  "campaign.influencer_rejected_by_agency": "Influencer rechazado por la agencia",
  "campaign.service_decided_by_agency": "Formato decidido por la agencia",
  "campaign.service_price_changed": "Precio de formato cambiado",
  "campaign.influencer_discarded": "Influencer descartado",
  "campaign.review_link_resent": "Enlace de revisión reenviado",
  "apify.consumo": "Consumo de Apify",
  "ugc.contracted": "Contratación UGC",
  "ugc.service_price_changed": "Precio UGC cambiado",
  "ugc.date_changed": "Fecha UGC cambiada",
  "ugc.deleted": "Contratación UGC eliminada",
};

/** Acciones que ya no se registran pero siguen en el historial. */
const ETIQUETAS: Record<string, string> = {
  "campaign.deleted": "Campaña eliminada",
  "campaign.archived": "Campaña archivada",
  "campaign.restored": "Campaña restaurada",
  "client.deleted": "Cliente eliminado",
  ...ETIQUETAS_ACTUALES,
};

const etiqueta = (accion: string) => ETIQUETAS[accion] ?? accion;

const COLOR: Record<string, string> = {
  "auth.login_failed": "bg-amber-100 text-amber-800",
  "auth.locked": "bg-red-100 text-red-800",
  "campaign.deleted": "bg-red-100 text-red-800",
  "campaign.archived": "bg-amber-100 text-amber-800",
  "profile.deleted": "bg-red-100 text-red-800",
  "client.deleted": "bg-red-100 text-red-800",
  "category.deleted": "bg-red-100 text-red-800",
  "user.deleted": "bg-red-100 text-red-800",
  "approval.submitted": "bg-green-100 text-green-800",
  "apify.consumo": "bg-sky-100 text-sky-800",
};

type Filtros = { action?: string; actor?: string; page?: string };

function enlace(base: Filtros, cambios: Filtros) {
  const p = new URLSearchParams();
  const final = { ...base, ...cambios };
  if (final.action) p.set("action", final.action);
  if (final.actor) p.set("actor", final.actor);
  if (final.page) p.set("page", final.page);
  const q = p.toString();
  return q ? `/admin/auditoria?${q}` : "/admin/auditoria";
}

async function Contenido({
  searchParams,
}: {
  searchParams: Promise<Filtros>;
}) {
  await connection();
  const params = await searchParams;
  const page = params.page ? parseInt(params.page) : 1;

  const [{ entries, total, totalPages }, acciones] = await Promise.all([
    getAuditLog({
      action: params.action,
      actorEmail: params.actor,
      page,
      pageSize: 50,
    }),
    getAuditActions(),
  ]);

  const fecha = new Intl.DateTimeFormat("es-CO", {
    dateStyle: "short",
    timeStyle: "medium",
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5" />
          Auditoría
          <span className="ml-2 text-sm font-normal text-gray-500">
            {total} {total === 1 ? "evento" : "eventos"}
          </span>
        </CardTitle>
      </CardHeader>

      <CardContent>
        {/* Un formulario GET y no botones por accion: con treinta acciones
            la fila de botones ocupaba media pantalla. Sin JavaScript: el
            filtro vive en la URL, como la paginacion. */}
        <form
          method="get"
          action="/admin/auditoria"
          className="mb-4 flex flex-wrap items-center gap-2"
        >
          {params.actor && <input type="hidden" name="actor" value={params.actor} />}
          <label htmlFor="filtro-accion" className="text-sm text-gray-600">
            Acción
          </label>
          <select
            id="filtro-accion"
            name="action"
            defaultValue={params.action ?? ""}
            className="h-9 min-w-64 rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            <option value="">Todas ({acciones.reduce((t, a) => t + a.total, 0)})</option>
            {[...acciones]
              .sort((x, y) => etiqueta(x.action).localeCompare(etiqueta(y.action), "es"))
              .map((a) => (
                <option key={a.action} value={a.action}>
                  {etiqueta(a.action)} ({a.total})
                </option>
              ))}
          </select>
          <Button type="submit" size="sm">
            Filtrar
          </Button>
          {params.action && (
            <a href={enlace({ actor: params.actor }, {})} className="text-sm text-gray-500 underline">
              Quitar filtro
            </a>
          )}
        </form>

        {entries.length === 0 ? (
          <p className="py-8 text-center text-sm text-gray-500">
            No hay eventos registrados todavía.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs uppercase text-gray-500">
                  <th className="py-2 pr-4 font-medium">Cuándo</th>
                  <th className="py-2 pr-4 font-medium">Acción</th>
                  <th className="py-2 pr-4 font-medium">Quién</th>
                  <th className="py-2 pr-4 font-medium">Qué</th>
                  <th className="py-2 font-medium">Origen</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {entries.map((e) => (
                  <tr key={e.id} className="align-top">
                    <td className="whitespace-nowrap py-2 pr-4 text-gray-500">
                      {fecha.format(e.createdAt)}
                    </td>
                    <td className="py-2 pr-4">
                      <Badge
                        variant="secondary"
                        className={COLOR[e.action] ?? "bg-gray-100 text-gray-800"}
                      >
                        {etiqueta(e.action)}
                      </Badge>
                    </td>
                    <td className="py-2 pr-4">
                      <div className="text-gray-900">{e.actorEmail ?? "—"}</div>
                      <div className="text-xs text-gray-400">{e.actorType}</div>
                    </td>
                    <td className="py-2 pr-4 text-gray-700">{e.summary ?? "—"}</td>
                    <td className="whitespace-nowrap py-2 text-xs text-gray-400">
                      {e.ip ?? "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {totalPages > 1 && (
          <div className="mt-4 flex items-center justify-between text-sm">
            <span className="text-gray-500">
              Página {page} de {totalPages}
            </span>
            <div className="flex gap-2">
              {page > 1 && (
                <a
                  href={enlace(params, { page: String(page - 1) })}
                  className="rounded-lg border px-3 py-1"
                >
                  Anterior
                </a>
              )}
              {page < totalPages && (
                <a
                  href={enlace(params, { page: String(page + 1) })}
                  className="rounded-lg border px-3 py-1"
                >
                  Siguiente
                </a>
              )}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export default function AuditoriaPage({
  searchParams,
}: {
  searchParams: Promise<Filtros>;
}) {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-gray-900">Auditoría</h1>
      <Suspense
        fallback={<div className="h-64 animate-pulse rounded-lg bg-gray-200" />}
      >
        <Contenido searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
