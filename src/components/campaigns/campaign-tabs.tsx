"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

/**
 * Las secciones de la ficha de campana, repartidas en pestanas.
 *
 * Antes iban una debajo de otra y la pagina crecia sin parar: con los
 * formatos, las sustituciones, las entregas y el impacto, mirar el
 * presupuesto obligaba a subir por delante de todo lo demas.
 *
 * Los paneles llegan ya renderizados desde el servidor: este componente
 * solo decide cual se ve. Asi la ficha sigue siendo una sola peticion y
 * cambiar de pestana no vuelve a consultar la base de datos.
 *
 * Las pestanas que no aplican no se pintan: una campana que todavia no
 * arranco no tiene nada que entregar ni que medir, y una pestana vacia
 * invita a pulsarla para no encontrar nada.
 */
export interface PestanaCampana {
  valor: string;
  etiqueta: string;
  contenido: ReactNode;
}

/**
 * La pestana abierta se apunta en el enlace (#impacto) para que una
 * recarga vuelva a ella. Varios botones de la ficha recargan la pagina
 * entera a proposito —Actualizar metricas, retirar o reemplazar a un
 * influencer, cambiar un precio— porque `router.refresh()` no repinta en
 * produccion; sin esto cada uno devolvia a General a quien estaba
 * trabajando en otra pestana. Va en el hash y no en la query para que
 * cambiar de pestana no pida nada al servidor.
 */
export function CampaignTabs({ pestanas }: { pestanas: PestanaCampana[] }) {
  const primera = pestanas[0]?.valor ?? "";
  const [activa, setActiva] = useState(primera);

  // Despues de hidratar: el servidor no ve el hash, asi que el primer
  // pintado tiene que coincidir con el suyo (la primera pestana).
  useEffect(() => {
    const delEnlace = decodeURIComponent(window.location.hash.slice(1));
    if (delEnlace && pestanas.some((p) => p.valor === delEnlace)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- leer el hash solo es posible tras montar
      setActiva(delEnlace);
    }
  }, [pestanas]);

  const cambiar = (valor: string) => {
    setActiva(valor);
    // replaceState conservando el estado del router de Next: sin el,
    // el boton Atras dejaria de funcionar dentro de la app.
    const url = `${window.location.pathname}${window.location.search}#${encodeURIComponent(valor)}`;
    window.history.replaceState(window.history.state, "", url);
  };

  if (pestanas.length === 0) return null;

  return (
    <Tabs value={activa} onValueChange={cambiar} className="gap-4">
      {/* Las pestanas ocupan todo el ancho y se reparten en partes
          iguales: w-full en la lista mas el flex-1 que el boton ya
          trae. Sin barra de desplazamiento -- en pantallas estrechas
          la etiqueta parte en dos lineas (whitespace-normal) y la
          lista crece con ella (h-auto), en vez de esconder pestanas
          detras de un deslizamiento que no se ve que este ahi. */}
      <TabsList className="group-data-[orientation=horizontal]/tabs:h-auto w-full">
        {pestanas.map((p) => (
          <TabsTrigger
            key={p.valor}
            value={p.valor}
            className="h-auto py-1.5 text-center whitespace-normal data-[state=active]:bg-marca data-[state=active]:text-white data-[state=inactive]:hover:bg-accent/10"
          >
            {p.etiqueta}
          </TabsTrigger>
        ))}
      </TabsList>

      {pestanas.map((p) => (
        <TabsContent key={p.valor} value={p.valor} className="space-y-6">
          {p.contenido}
        </TabsContent>
      ))}
    </Tabs>
  );
}
