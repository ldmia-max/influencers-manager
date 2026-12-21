"use client";

import { useState } from "react";
import { Check, Loader2, Pencil, X } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatNumber } from "@/lib/format";
import {
  ETIQUETA_TIPO_PERSONA,
  documentosObligatoriosCompletos,
} from "@/lib/pagos";
import type { PagoVista } from "@/data-access/pagos";
import { apiPatch, apiPost } from "@/services/api";
import { Dinero, EstadoBadge, Vencimiento } from "@/components/pagos/piezas";
import { PanelDocumentos } from "@/components/pagos/panel-documentos";
import { ComprobanteDePago } from "@/components/pagos/comprobante-de-pago";
import {
  BotonAvisoDePago,
  FechaAvisoDePago,
} from "@/components/pagos/aviso-de-pago";

const SIN_TIPO = "__sin__";

/**
 * Los pagos de una campana, desde su pestana.
 *
 * Es la vista de mercadeo: a quien hay que pagar, cuanto segun lo
 * contratado, que documentos faltan y con que tipo de persona se
 * negocio. Lo que registra contabilidad se ve, pero no se toca.
 *
 * Tras guardar no se recarga la pagina: el estado, los impuestos, el
 * plazo y el saldo son calculados, asi que se pinta el pago tal como lo
 * devuelve el servidor ya recalculado. Recargar devolvia la ficha a la
 * pestana General, y `router.refresh()` no repinta en produccion.
 *
 * La misma tabla sirve a la pestana Pagos de UGC (`modo="ugc"`), con
 * tres diferencias: no hay columna Influencer —el nombre completo, que
 * es a quien se le paga, va primero—, hay una columna Cliente porque
 * cada fila es una contratacion para uno, y el tipo de persona no se
 * elige: el UGC se factura siempre como persona natural.
 */
export function PagosCampana({
  pagos: pagosDelServidor,
  puedeEditar,
  puedeAvisar = puedeEditar,
  modo = "campana",
}: {
  pagos: PagoVista[];
  puedeEditar: boolean;
  modo?: "campana" | "ugc";
  /**
   * Avisar a contabilidad no edita nada del pago, asi que no espera a
   * que la campana este En proceso: los papeles suelen completarse
   * despues de cerrarla.
   */
  puedeAvisar?: boolean;
}) {
  /**
   * Los pagos que cambiaron en esta visita, tal como los devolvio el
   * servidor. Se pintan encima de los de la carga: subir un documento ya
   * no recarga la pagina —que devolvia la ficha a General y cerraba la
   * barra lateral— y `router.refresh()` no repinta en produccion.
   *
   * Son la respuesta del servidor, no una suposicion: estado, contador
   * y totales salen ya recalculados. Una recarga los descarta, y con
   * ella llegan los mismos valores desde la base.
   */
  const [actualizados, setActualizados] = useState<Record<string, PagoVista>>({});
  const pagos = pagosDelServidor.map(
    (p) => actualizados[p.campaignProfileId] ?? p
  );
  const esUgc = modo === "ugc";
  const actualizar = (p: PagoVista) =>
    setActualizados((a) => ({ ...a, [p.campaignProfileId]: p }));

  const [editando, setEditando] = useState<string | null>(null);
  const [borrador, setBorrador] = useState({
    fecha: "",
    tipo: SIN_TIPO,
    observaciones: "",
  });
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  /**
   * Los avisos enviados en esta visita, pintados por el propio
   * componente: `router.refresh()` no repinta en produccion, y recargar
   * la pagina entera por una fecha seria desproporcionado.
   */
  const [avisos, setAvisos] = useState<Record<string, string>>({});
  const [avisando, setAvisando] = useState<string | null>(null);
  const [avisoOk, setAvisoOk] = useState<string | null>(null);

  const avisar = async (p: PagoVista) => {
    setAvisando(p.campaignProfileId);
    setError(null);
    setAvisoOk(null);
    try {
      const r = await apiPost<{ avisoPagoEnviadoEn: string }>(
        `/api/pagos/${p.campaignProfileId}/aviso`,
        {}
      );
      setAvisos((a) => ({ ...a, [p.campaignProfileId]: r.avisoPagoEnviadoEn }));
      setAvisoOk(`Aviso enviado: ya se puede pagar a ${p.influencer}.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo enviar el aviso");
    } finally {
      setAvisando(null);
    }
  };

  const guardar = async (id: string, datos: Record<string, unknown>) => {
    setOcupado(id);
    setError(null);
    try {
      // El servidor devuelve el pago recalculado —plazo, reserva con el
      // tipo nuevo, estado— y se pinta solo esta tabla: recargar la
      // pagina devolvia la ficha a la pestana General.
      const actualizado = await apiPatch<PagoVista>(
        `/api/pagos/${id}/documentos`,
        datos
      );
      actualizar(actualizado);
      setEditando(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Algo falló");
    } finally {
      setOcupado(null);
    }
  };

  // Dos cifras distintas, y las dos hacen falta aqui: lo que se le paga
  // al influencer es la base; lo que descuenta del presupuesto es esa
  // base con el margen, que es el precio que vio el cliente.
  const coste = pagos.reduce((s, p) => s + p.base, 0);
  const consumido = pagos.reduce((s, p) => s + p.precioCliente, 0);
  const reserva = pagos.reduce((s, p) => s + p.reserva, 0);
  const saldo = pagos.reduce((s, p) => s + p.saldo, 0);
  const sinDocumentos = pagos.filter(
    (p) => p.estado === "PENDIENTE_DOCUMENTOS"
  ).length;
  const sinTipo = pagos.filter((p) => !p.tipoPersona).length;

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0">
        <CardTitle className="text-base">
          {esUgc ? "Pagos UGC" : "Pagos a influencers"}
        </CardTitle>
        <span className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-gray-500">
          <span title="Lo pactado con los influencers, sin el margen del cliente">
            {esUgc ? "Coste UGC" : "Coste influencers"}{" "}
            <Dinero valor={coste} destacado />
          </span>
          {/* El UGC no descuenta de ningun presupuesto: lo paga la agencia. */}
          {!esUgc && (
            <span title="Lo que descuenta del presupuesto: el precio que vio el cliente, con el margen">
              Consumido del presupuesto <Dinero valor={consumido} destacado />
            </span>
          )}
          <span title="Lo que hay que tener reservado, con IVA donde aplica">
            A reservar <Dinero valor={reserva} destacado />
          </span>
          <span>
            Falta pagar <Dinero valor={saldo} destacado />
          </span>
        </span>
      </CardHeader>

      <CardContent className="space-y-3">
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        )}
        {avisoOk && (
          <div className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">
            {avisoOk}
          </div>
        )}

        {pagos.length === 0 ? (
          <p className="py-6 text-center text-sm text-gray-500">
            {esUgc
              ? "No hay contrataciones UGC con esos filtros."
              : "No hay influencers aprobados y contratados en esta campaña."}
          </p>
        ) : (
          <>
            {sinDocumentos > 0 && (
              <p className="text-xs text-amber-700">
                Faltan documentos de {sinDocumentos} influencer
                {sinDocumentos === 1 ? "" : "s"}: contabilidad no puede registrar
                el pago hasta que estén.
              </p>
            )}
            {sinTipo > 0 && (
              <p className="text-xs text-gray-500">
                De {sinTipo} {sinTipo === 1 ? "influencer" : "influencers"} no se
                sabe cómo factura, así que se reserva el peor caso —con IVA—
                hasta que llegue su RUT.
              </p>
            )}

            <div className="overflow-x-auto">
              <table className="w-full min-w-[76rem] text-xs">
                <thead>
                  <tr className="text-left text-gray-500">
                    {!esUgc && (
                      <th className="px-2 py-1 font-medium">Influencer</th>
                    )}
                    <th className="px-2 py-1 font-medium">Nombre completo</th>
                    {esUgc && <th className="px-2 py-1 font-medium">Cliente</th>}
                    <th className="px-2 py-1 font-medium">Cómo factura</th>
                    <th className="px-2 py-1 text-right font-medium">
                      Precio base
                    </th>
                    <th className="px-2 py-1 text-right font-medium">A reservar</th>
                    <th className="px-2 py-1 text-center font-medium">Documentos</th>
                    <th className="px-2 py-1 text-center font-medium">Enviar</th>
                    <th className="px-2 py-1 font-medium">Envió</th>
                    <th className="px-2 py-1 font-medium">Cuenta de cobro</th>
                    <th className="px-2 py-1 text-center font-medium">Vence en</th>
                    <th className="px-2 py-1 font-medium">Estado</th>
                    {puedeEditar && <th className="w-16 px-2 py-1" />}
                  </tr>
                </thead>
                <tbody>
                  {pagos.map((p) => (
                    <tr
                      key={p.campaignProfileId}
                      className={`border-t border-gray-200/70 align-top text-gray-600 ${
                        p.estado === "PAGADO" ? "bg-sky-50" : "odd:bg-marca/5"
                      }`}
                    >
                      {!esUgc && (
                        <td className="px-2 py-2">
                          <p className="font-medium text-gray-900">{p.influencer}</p>
                        </td>
                      )}
                      <td className="px-2 py-2">
                        {p.nombreCompleto ? (
                          <p className={esUgc ? "font-medium text-gray-900" : "text-gray-900"}>
                            {p.nombreCompleto}
                          </p>
                        ) : esUgc ? (
                          // Sin columna Influencer, "sin registrar" a secas
                          // no diria a quien se le debe: el nombre del
                          // perfil queda como pista hasta que llegue el
                          // nombre completo.
                          <p className="text-gray-400">
                            sin registrar ·{" "}
                            <span className="text-gray-600">{p.influencer}</span>
                          </p>
                        ) : (
                          <p className="text-gray-400">sin registrar</p>
                        )}
                        {p.documentoIdentidad && (
                          <p className="text-[11px] text-gray-400">
                            {p.documentoIdentidad}
                          </p>
                        )}
                      </td>
                      {esUgc && (
                        <td className="px-2 py-2">
                          <p className="text-gray-900">{p.cliente}</p>
                          {/* El mismo creador y cliente pueden repetirse:
                              la fecha distingue una contratacion de otra. */}
                          {p.contratadoEn && (
                            <p className="text-[11px] text-gray-400">
                              contratado el{" "}
                              {new Date(p.contratadoEn).toLocaleDateString("es-CO", {
                                timeZone: "America/Bogota",
                              })}
                            </p>
                          )}
                        </td>
                      )}
                      <td className="px-2 py-2">
                        {esUgc ? (
                          <p className="text-gray-900">Persona natural</p>
                        ) : editando === p.campaignProfileId ? (
                          <Select
                            value={borrador.tipo}
                            onValueChange={(v) =>
                              setBorrador((b) => ({ ...b, tipo: v }))
                            }
                          >
                            <SelectTrigger className="h-7 w-40 text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value={SIN_TIPO}>
                                Todavía no se sabe
                              </SelectItem>
                              <SelectItem value="NATURAL">
                                Persona natural
                              </SelectItem>
                              <SelectItem value="JURIDICA">
                                Persona jurídica
                              </SelectItem>
                            </SelectContent>
                          </Select>
                        ) : p.tipoPersona ? (
                          <>
                            <p className="text-gray-900">
                              {ETIQUETA_TIPO_PERSONA[p.tipoPersona]}
                            </p>
                            <p className="text-[11px] text-gray-400">
                              {p.tipoVerificado
                                ? "confirmado con el RUT"
                                : "pactado al negociar"}
                            </p>
                          </>
                        ) : (
                          <p className="text-gray-400">sin confirmar</p>
                        )}
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums">
                        <Dinero valor={p.base} destacado />
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums">
                        <Dinero valor={p.reserva} />
                        {!p.tipoPersona && (
                          <p className="text-[11px] text-gray-400">peor caso</p>
                        )}
                      </td>
                      <td className="px-2 py-2 text-center">
                        <PanelDocumentos
                          pago={p}
                          puedeEditar={puedeEditar}
                          onActualizado={actualizar}
                        />
                      </td>
                      <td className="px-2 py-2 text-center">
                        <BotonAvisoDePago
                          completo={documentosObligatoriosCompletos(p)}
                          pagado={p.estado === "PAGADO"}
                          puedeAvisar={puedeAvisar}
                          enviando={avisando === p.campaignProfileId}
                          yaEnviado={
                            !!(avisos[p.campaignProfileId] ?? p.avisoPagoEnviadoEn)
                          }
                          onEnviar={() => avisar(p)}
                        />
                      </td>
                      <td className="px-2 py-2 whitespace-nowrap">
                        <FechaAvisoDePago
                          fecha={avisos[p.campaignProfileId] ?? p.avisoPagoEnviadoEn}
                        />
                      </td>
                      <td className="px-2 py-2">
                        {editando === p.campaignProfileId ? (
                          <div className="space-y-1">
                            <Input
                              type="date"
                              value={borrador.fecha}
                              onChange={(e) =>
                                setBorrador((b) => ({ ...b, fecha: e.target.value }))
                              }
                              className="h-7 w-36 text-xs"
                            />
                            <Input
                              placeholder="Observaciones"
                              value={borrador.observaciones}
                              onChange={(e) =>
                                setBorrador((b) => ({
                                  ...b,
                                  observaciones: e.target.value,
                                }))
                              }
                              maxLength={1000}
                              className="h-7 w-44 text-xs"
                            />
                          </div>
                        ) : (
                          <>
                            {p.fechaCuentaCobro ? (
                              new Date(p.fechaCuentaCobro).toLocaleDateString("es-CO")
                            ) : (
                              <span className="text-gray-400">—</span>
                            )}
                            {p.observaciones && (
                              <p className="mt-0.5 max-w-[12rem] text-[11px] text-gray-500">
                                {p.observaciones}
                              </p>
                            )}
                          </>
                        )}
                      </td>
                      <td className="px-2 py-2 text-center">
                        <Vencimiento
                          dias={p.dias}
                          plazo={p.plazo}
                          pagado={p.estado === "PAGADO"}
                        />
                      </td>
                      <td className="px-2 py-2">
                        <div className="flex items-center gap-1 whitespace-nowrap">
                          <EstadoBadge
                            estado={p.estado}
                            loPagaElCliente={p.loPagaElCliente}
                          />
                          <ComprobanteDePago
                            abonos={p.abonos}
                            pagado={p.estado === "PAGADO" && !p.loPagaElCliente}
                          />
                        </div>
                        {/* Pagado, lo que se viene a buscar es cuando se
                            pago; el documento de la DIAN es cosa de
                            contabilidad y sigue en su pantalla. La fecha
                            se guarda a mediodia UTC, asi que se lee en
                            UTC para que servidor y navegador den el
                            mismo dia. */}
                        {p.estado === "PAGADO" && p.abonos.length > 0 ? (
                          <p className="mt-0.5 text-[11px] text-gray-500">
                            pagado el{" "}
                            {new Date(
                              p.abonos[p.abonos.length - 1].fecha
                            ).toLocaleDateString("es-CO", { timeZone: "UTC" })}
                          </p>
                        ) : p.documento && (
                          <p className="mt-0.5 text-[11px] text-gray-500">
                            doc. {p.documento}
                          </p>
                        )}
                      </td>
                      {puedeEditar && (
                        <td className="px-2 py-2">
                          {editando === p.campaignProfileId ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                title="Guardar"
                                className="text-violet-700 hover:text-violet-900 disabled:opacity-40"
                                disabled={ocupado === p.campaignProfileId}
                                onClick={() =>
                                  guardar(p.campaignProfileId, {
                                    fechaCuentaCobro: borrador.fecha || null,
                                    // En UGC el tipo no se elige: es natural.
                                    ...(!esUgc && {
                                      tipoPersona:
                                        borrador.tipo === SIN_TIPO
                                          ? null
                                          : borrador.tipo,
                                    }),
                                    observaciones: borrador.observaciones || null,
                                  })
                                }
                              >
                                {ocupado === p.campaignProfileId ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Check className="h-3.5 w-3.5" />
                                )}
                              </button>
                              <button
                                type="button"
                                title="Cancelar"
                                className="text-gray-400 hover:text-gray-700"
                                onClick={() => setEditando(null)}
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              title={
                                esUgc
                                  ? "Editar fecha y observaciones"
                                  : "Editar fecha, tipo y observaciones"
                              }
                              className="text-gray-400 hover:text-violet-700"
                              onClick={() => {
                                setBorrador({
                                  fecha: p.fechaCuentaCobro
                                    ? p.fechaCuentaCobro.slice(0, 10)
                                    : "",
                                  tipo: p.tipoPersona ?? SIN_TIPO,
                                  observaciones: p.observaciones ?? "",
                                });
                                setEditando(p.campaignProfileId);
                              }}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-gray-300 font-semibold text-gray-900">
                    <td className="px-2 py-2" colSpan={3}>
                      Total
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums">
                      ${formatNumber(Math.round(coste))}
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums">
                      ${formatNumber(Math.round(reserva))}
                    </td>
                    <td className="px-2 py-2" colSpan={puedeEditar ? 7 : 6} />
                  </tr>
                </tfoot>
              </table>
            </div>

            <p className="text-[11px] text-gray-500">
              {esUgc
                ? "Una fila por contratación, aunque el creador o el cliente se repitan. El valor sale de los formatos contratados, sin margen. Los impuestos y el valor final los calcula y los registra contabilidad en su pantalla de Pagos."
                : "El contratado sale de los formatos de la campaña, sin el margen del cliente. Los impuestos y el valor final los calcula y los registra contabilidad en su pantalla de Pagos."}
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
