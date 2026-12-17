"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { periodoLegible } from "@/lib/campaign-utils";

/**
 * Filtros de la lista de campanas: cliente, contacto, mes y estado.
 *
 * En la URL y no en estado, como los de /pagos: asi "las de Auteco en
 * noviembre" se puede guardar en favoritos o mandar por chat, y la
 * pagina sigue siendo un componente de servidor que lee searchParams.
 *
 * Las opciones salen de las campanas que esa persona puede ver, no de
 * los filtros aplicados: si salieran de la lista filtrada, elegir un
 * mes dejaria ese mes como unica opcion y no habria forma de volver.
 * La excepcion es el contacto, que se acota al cliente elegido —un
 * contacto de otra empresa no puede devolver nada—.
 */
const TODOS = "__todos__";

export interface OpcionCliente {
  id: string;
  nombre: string;
}

export interface OpcionContacto {
  id: string;
  nombre: string;
  clientId: string;
  empresa: string;
}

export function FiltrosCampanas({
  clientes,
  contactos,
  periodos,
  estados,
}: {
  clientes: OpcionCliente[];
  contactos: OpcionContacto[];
  /** "YYYY-MM", ya ordenados de mas reciente a mas antiguo. */
  periodos: string[];
  estados: { valor: string; etiqueta: string }[];
}) {
  const router = useRouter();
  const params = useSearchParams();

  const cliente = params.get("clientId");
  const contacto = params.get("contactId");
  const periodo = params.get("periodo");
  const estado = params.get("status");

  const aplicar = (cambios: Record<string, string | null>) => {
    const siguiente = new URLSearchParams(params.toString());
    for (const [clave, valor] of Object.entries(cambios)) {
      if (!valor || valor === TODOS) siguiente.delete(clave);
      else siguiente.set(clave, valor);
    }
    // Filtrar rehace la lista entera: la pagina en la que estuvieras
    // ya no significa nada.
    siguiente.delete("page");
    const query = siguiente.toString();
    router.push(query ? `/campaigns?${query}` : "/campaigns");
  };

  const contactosVisibles = cliente
    ? contactos.filter((c) => c.clientId === cliente)
    : contactos;

  const hayFiltros = Boolean(cliente || contacto || periodo || estado);

  return (
    <div className="flex flex-wrap items-end gap-3">
      <Filtro etiqueta="Cliente">
        <Select
          value={cliente ?? TODOS}
          onValueChange={(v) => {
            // El contacto elegido puede no ser de la empresa nueva: se
            // suelta para no dejar una combinacion que nunca devuelve nada.
            const sigueValido =
              v === TODOS ||
              !contacto ||
              contactos.some((c) => c.id === contacto && c.clientId === v);
            aplicar({ clientId: v, ...(sigueValido ? {} : { contactId: null }) });
          }}
        >
          <SelectTrigger className="h-8 w-52 text-xs">
            <SelectValue placeholder="Cliente" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={TODOS}>Todos los clientes</SelectItem>
            {clientes.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {c.nombre}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Filtro>

      <Filtro etiqueta="Contacto">
        <Select
          value={contacto ?? TODOS}
          onValueChange={(v) => aplicar({ contactId: v })}
        >
          <SelectTrigger className="h-8 w-56 text-xs">
            <SelectValue placeholder="Contacto" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={TODOS}>Todos los contactos</SelectItem>
            {contactosVisibles.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {/* Sin cliente elegido, la empresa desambigua: dos
                    clientes pueden tener a alguien con el mismo nombre. */}
                {cliente ? c.nombre : `${c.nombre} · ${c.empresa}`}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Filtro>

      <Filtro etiqueta="Mes">
        <Select
          value={periodo ?? TODOS}
          onValueChange={(v) => aplicar({ periodo: v })}
        >
          <SelectTrigger className="h-8 w-44 text-xs">
            <SelectValue placeholder="Mes" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={TODOS}>Todos los meses</SelectItem>
            {periodos.map((p) => {
              const [anio, mes] = p.split("-");
              return (
                <SelectItem key={p} value={p}>
                  {periodoLegible(Number(anio), Number(mes))}
                </SelectItem>
              );
            })}
          </SelectContent>
        </Select>
      </Filtro>

      <Filtro etiqueta="Estado">
        <Select
          value={estado ?? TODOS}
          onValueChange={(v) => aplicar({ status: v })}
        >
          <SelectTrigger className="h-8 w-40 text-xs">
            <SelectValue placeholder="Estado" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={TODOS}>Todos los estados</SelectItem>
            {estados.map((e) => (
              <SelectItem key={e.valor} value={e.valor}>
                {e.etiqueta}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Filtro>

      {hayFiltros && (
        <Button
          size="sm"
          variant="ghost"
          className="h-8 text-xs text-gray-500"
          onClick={() =>
            aplicar({ clientId: null, contactId: null, periodo: null, status: null })
          }
        >
          <X className="mr-1 h-3.5 w-3.5" />
          Quitar filtros
        </Button>
      )}
    </div>
  );
}

function Filtro({
  etiqueta,
  children,
}: {
  etiqueta: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs text-gray-500">{etiqueta}</span>
      {children}
    </div>
  );
}
