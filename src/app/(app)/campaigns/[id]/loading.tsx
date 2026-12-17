import { Loader2 } from "lucide-react";

/**
 * Lo que se ve mientras se arma la ficha de una campana.
 *
 * La ficha consulta mucho (perfiles, entregas, metricas, pagos,
 * informe) y tarda en pintar. Sin esto quedaba la lista anterior en
 * pantalla y no se sabia si el clic habia funcionado. Imita la forma
 * de la ficha —cabecera, tarjetas de resumen, pestañas— para que el
 * salto al contenido real no mueva todo de sitio.
 */
export default function CargandoCampana() {
  return (
    <div className="space-y-6" aria-busy="true">
      <div className="flex items-center gap-2 text-sm text-gray-500">
        <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
        Cargando campaña…
      </div>
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-2">
          <div className="h-8 w-72 animate-pulse rounded bg-gray-200" />
          <div className="h-4 w-96 animate-pulse rounded bg-gray-200" />
        </div>
        <div className="h-9 w-32 animate-pulse rounded bg-gray-200" />
      </div>
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {[...Array(4)].map((_, i) => (
          <div key={i} className="h-28 animate-pulse rounded-lg bg-gray-200" />
        ))}
      </div>
      <div className="h-10 w-full max-w-2xl animate-pulse rounded bg-gray-200" />
      <div className="h-96 animate-pulse rounded-lg bg-gray-200" />
    </div>
  );
}
