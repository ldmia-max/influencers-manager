"use client";

import { useState, type ReactNode } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

// Solo el tipo: un valor exportado desde un modulo "use client" llega a
// la pagina de servidor como referencia de cliente, no como el array.
export type PestanaUgc = "general" | "perfiles" | "pagos";

/**
 * Las tres pestanas de la seccion UGC.
 *
 * Los paneles llegan ya renderizados desde el servidor; cambiar de
 * pestana no vuelve a consultar nada. La abierta se apunta en la query
 * (`?pestana=`) y no en el hash, para que /pagos pueda enlazar directo a
 * los pagos UGC de un cliente y para que una recarga —tras contratar o
 * cambiar un precio— vuelva a la misma.
 */
export function PestanasUgc({
  inicial,
  general,
  perfiles,
  pagos,
}: {
  inicial: PestanaUgc;
  general: ReactNode;
  perfiles: ReactNode;
  pagos: ReactNode;
}) {
  const [activa, setActiva] = useState<PestanaUgc>(inicial);

  const cambiar = (v: string) => {
    setActiva(v as PestanaUgc);
    const siguiente = new URLSearchParams(window.location.search);
    if (v === "general") siguiente.delete("pestana");
    else siguiente.set("pestana", v);
    const query = siguiente.toString();
    // Conservando el estado del router de Next: sin el, Atras dejaria de
    // funcionar dentro de la app.
    window.history.replaceState(
      window.history.state,
      "",
      query ? `?${query}` : window.location.pathname
    );
  };

  return (
    <Tabs value={activa} onValueChange={cambiar} className="gap-4">
      <TabsList>
        <TabsTrigger value="general" className="px-4">
          General
        </TabsTrigger>
        <TabsTrigger value="perfiles" className="px-4">
          Perfiles y formatos
        </TabsTrigger>
        <TabsTrigger value="pagos" className="px-4">
          Pagos
        </TabsTrigger>
      </TabsList>
      <TabsContent value="general">{general}</TabsContent>
      <TabsContent value="perfiles">{perfiles}</TabsContent>
      <TabsContent value="pagos">{pagos}</TabsContent>
    </Tabs>
  );
}
