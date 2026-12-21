"use client";

import { useState } from "react";
import { Building2, CalendarDays, Check, Loader2, Pencil, Trash2, X } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { PriceInput } from "@/components/ui/price-input";
import { Input } from "@/components/ui/input";
import { formatNumber } from "@/lib/format";
import { apiDelete, apiPatch } from "@/services/api";
import type { ContratacionUgcVista } from "@/data-access/ugc";

/** "YYYY-MM-DD" de una fecha en Bogota, que es lo que espera <input type="date">. */
function diaBogota(fecha: string | Date) {
  return new Date(fecha).toLocaleDateString("en-CA", {
    timeZone: "America/Bogota",
  });
}

function hoyEnBogota() {
  return diaBogota(new Date());
}

/**
 * Una contratacion UGC: quien, cuando, para que cliente y por cuanto.
 *
 * Despues de cambiar un precio o borrar se recarga la pagina entera, no
 * se usa `router.refresh()`: en el build de produccion no repinta, y
 * aqui cambian a la vez la carta, la General y Pagos.
 */
export function TarjetaContratacionUgc({
  c,
  puedeEditar,
  puedeBorrar,
}: {
  c: ContratacionUgcVista;
  puedeEditar: boolean;
  puedeBorrar: boolean;
}) {
  const [editando, setEditando] = useState<string | null>(null);
  const [precio, setPrecio] = useState("");
  const [editandoFecha, setEditandoFecha] = useState(false);
  const [nuevaFecha, setNuevaFecha] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Con dinero girado el precio queda cerrado; con cualquier dato de
  // pago, borrar se llevaria papeles por delante. El servidor lo vuelve
  // a comprobar: esto solo evita ofrecer un boton que va a fallar.
  const editable = puedeEditar && !c.conAbonos;
  const borrable = puedeBorrar && !c.conPago;

  const guardarPrecio = async (servicioId: string) => {
    setOcupado(true);
    setError(null);
    try {
      await apiPatch(`/api/ugc/${c.id}/servicios/${servicioId}/precio`, {
        basePrice: Number(precio),
      });
      window.location.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo cambiar el precio");
      setOcupado(false);
    }
  };

  const guardarFecha = async () => {
    setOcupado(true);
    setError(null);
    try {
      await apiPatch(`/api/ugc/${c.id}/fecha`, { fecha: nuevaFecha });
      // La fecha mueve la carta de sitio en la lista, el ano en General y
      // el grupo de /pagos: se recarga entera.
      window.location.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo cambiar la fecha");
      setOcupado(false);
    }
  };

  const borrar = async () => {
    if (
      !window.confirm(
        `¿Eliminar la contratación de ${c.perfil} para ${c.cliente}? No se puede deshacer.`
      )
    ) {
      return;
    }
    setOcupado(true);
    setError(null);
    try {
      await apiDelete(`/api/ugc/${c.id}`);
      window.location.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo eliminar");
      setOcupado(false);
    }
  };

  const fecha = new Date(c.contratadoEn).toLocaleDateString("es-CO", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "America/Bogota",
  });

  // Una fila por contratacion: perfil y fecha, cliente, formatos, valor y
  // acciones. En pantallas estrechas las celdas se apilan.
  return (
    <Card className="gap-0 py-0">
      <CardContent className="flex flex-col gap-3 p-4 md:grid md:grid-cols-[minmax(0,15rem)_minmax(0,12rem)_minmax(0,1fr)_7rem_1.25rem] md:items-center md:gap-6 md:py-3">
        {/* Perfil y fecha */}
        <div className="flex min-w-0 items-center gap-3">
          <Avatar className="h-10 w-10 shrink-0">
            {c.foto && <AvatarImage src={c.foto} alt={c.perfil} />}
            <AvatarFallback>{c.perfil.slice(0, 2).toUpperCase()}</AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <p className="truncate font-medium text-gray-900">{c.perfil}</p>
            {editandoFecha ? (
              <span className="mt-0.5 flex items-center gap-1">
                <Input
                  type="date"
                  value={nuevaFecha}
                  max={hoyEnBogota()}
                  onChange={(e) => setNuevaFecha(e.target.value)}
                  className="h-7 w-36 text-xs"
                />
                <button
                  type="button"
                  title="Guardar fecha"
                  className="text-violet-700 hover:text-violet-900 disabled:opacity-40"
                  disabled={ocupado || !nuevaFecha}
                  onClick={guardarFecha}
                >
                  {ocupado ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Check className="h-3.5 w-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  title="Cancelar"
                  className="text-gray-400 hover:text-gray-700"
                  onClick={() => setEditandoFecha(false)}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </span>
            ) : (
              <p className="flex items-center gap-1 text-xs text-gray-500">
                <CalendarDays className="h-3.5 w-3.5" />
                {fecha}
                {puedeEditar && (
                  <button
                    type="button"
                    title="Cambiar la fecha de contratación"
                    className="ml-0.5 text-gray-400 hover:text-violet-700"
                    onClick={() => {
                      setError(null);
                      setNuevaFecha(diaBogota(c.contratadoEn));
                      setEditandoFecha(true);
                    }}
                  >
                    <Pencil className="h-3 w-3" />
                  </button>
                )}
              </p>
            )}
          </div>
        </div>

        {/* Cliente */}
        <span className="flex min-w-0 items-center gap-1 text-sm text-gray-600">
          <Building2 className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate" title={c.cliente}>
            {c.cliente}
          </span>
        </span>

        {/* Formatos */}
        <ul className="min-w-0 space-y-1 text-xs text-gray-600">
          {c.servicios.map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-2">
              <span className="min-w-0 truncate" title={s.descripcion}>
                {s.esCombo ? "Combo" : `${s.cantidad} ×`} {s.descripcion}{" "}
                <span className="text-gray-400">· {s.plataforma}</span>
              </span>
              {editando === s.id ? (
                <span className="flex items-center gap-1">
                  <PriceInput
                    value={precio}
                    onChange={setPrecio}
                    className="h-7 w-28 text-xs"
                  />
                  <button
                    type="button"
                    title="Guardar"
                    className="text-violet-700 hover:text-violet-900 disabled:opacity-40"
                    disabled={ocupado || !Number(precio)}
                    onClick={() => guardarPrecio(s.id)}
                  >
                    {ocupado ? (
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
                </span>
              ) : (
                <span className="flex items-center gap-1 whitespace-nowrap tabular-nums">
                  ${formatNumber(Math.round(s.subtotal))}
                  {editable && (
                    <button
                      type="button"
                      title={
                        s.esCombo
                          ? "Cambiar el precio del combo"
                          : "Cambiar el precio unitario"
                      }
                      className="text-gray-400 hover:text-violet-700"
                      onClick={() => {
                        setError(null);
                        setPrecio(String(Math.round(s.precioUnitario)));
                        setEditando(s.id);
                      }}
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                  )}
                </span>
              )}
            </li>
          ))}
        </ul>

        {/* Valor */}
        <span className="whitespace-nowrap font-semibold text-gray-900 tabular-nums md:text-right">
          ${formatNumber(Math.round(c.valor))}
        </span>

        {/* Acciones */}
        <div className="flex justify-end">
          {borrable && (
            <button
              type="button"
              title="Eliminar contratación"
              className="text-gray-400 hover:text-red-600 disabled:opacity-40"
              disabled={ocupado}
              onClick={borrar}
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>

        {error && (
          <p className="text-xs text-red-600 md:col-span-5">{error}</p>
        )}
      </CardContent>
    </Card>
  );
}
