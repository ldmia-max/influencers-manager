"use client";

import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { mesLegible } from "@/lib/pagos";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

/**
 * Filtros de la seccion UGC.
 *
 * En la URL, como los de campanas y pagos: "lo de Auteco en 2026" se
 * puede guardar o mandar por chat. Se parte de window.location y no de
 * useSearchParams porque la pestana se apunta con history.replaceState,
 * que el router no ve: leyendo sus parametros, filtrar devolveria a la
 * primera pestana.
 */
const TODOS = "__todos__";

function useAplicar() {
  const router = useRouter();
  return (cambios: Record<string, string | null>) => {
    const siguiente = new URLSearchParams(window.location.search);
    for (const [clave, valor] of Object.entries(cambios)) {
      if (!valor || valor === TODOS) siguiente.delete(clave);
      else siguiente.set(clave, valor);
    }
    const query = siguiente.toString();
    router.push(query ? `/ugc?${query}` : "/ugc");
  };
}

function Filtro({
  etiqueta,
  valor,
  todos,
  opciones,
  ancho,
  onCambio,
}: {
  etiqueta: string;
  valor: string | null;
  todos: string;
  opciones: { id: string; nombre: string }[];
  ancho: string;
  onCambio: (v: string) => void;
}) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs text-gray-500">{etiqueta}</span>
      <Select value={valor ?? TODOS} onValueChange={onCambio}>
        <SelectTrigger className={`h-8 text-xs ${ancho}`}>
          <SelectValue placeholder={etiqueta} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={TODOS}>{todos}</SelectItem>
          {opciones.map((o) => (
            <SelectItem key={o.id} value={o.id}>
              {o.nombre}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/** El ano de la pestana General. Solo ofrece anos con contrataciones. */
export function FiltroAnioUgc({
  anios,
  actual,
}: {
  anios: number[];
  actual: number | null;
}) {
  const aplicar = useAplicar();
  return (
    <Filtro
      etiqueta="Año"
      valor={actual ? String(actual) : null}
      todos="Todos los años"
      opciones={anios.map((a) => ({ id: String(a), nombre: String(a) }))}
      ancho="w-36"
      onCambio={(v) => aplicar({ anio: v })}
    />
  );
}

/** UGC, Cliente y Mes, para las cartas y los pagos. */
export function FiltrosContratacionesUgc({
  perfiles,
  clientes,
  meses,
  perfilActual,
  clienteActual,
  mesActual,
}: {
  perfiles: { id: string; nombre: string }[];
  clientes: { id: string; nombre: string }[];
  /** "YYYY-MM", solo los que tienen contrataciones. */
  meses: string[];
  perfilActual: string | null;
  clienteActual: string | null;
  mesActual: string | null;
}) {
  const aplicar = useAplicar();
  return (
    <div className="flex flex-wrap items-end gap-3">
      <Filtro
        etiqueta="UGC"
        valor={perfilActual}
        todos="Todos los creadores"
        opciones={perfiles}
        ancho="w-56"
        onCambio={(v) => aplicar({ ugc: v })}
      />
      <Filtro
        etiqueta="Cliente"
        valor={clienteActual}
        todos="Todos los clientes"
        opciones={clientes}
        ancho="w-56"
        onCambio={(v) => aplicar({ cliente: v })}
      />
      <Filtro
        etiqueta="Mes"
        valor={mesActual}
        todos="Todos los meses"
        opciones={meses.map((m) => ({ id: m, nombre: mesLegible(m) }))}
        ancho="w-44 capitalize"
        onCambio={(v) => aplicar({ mes: v })}
      />
      {(perfilActual || clienteActual || mesActual) && (
        <Button
          size="sm"
          variant="ghost"
          className="h-8 text-xs text-gray-500"
          onClick={() => aplicar({ ugc: null, cliente: null, mes: null })}
        >
          <X className="mr-1 h-3.5 w-3.5" />
          Quitar filtros
        </Button>
      )}
    </div>
  );
}
