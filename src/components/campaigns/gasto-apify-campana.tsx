import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { GastoApifyDeCampana } from "@/data-access/consumo-apify";

const usd = (n: number) =>
  `${n.toLocaleString("es-CO", { minimumFractionDigits: 2, maximumFractionDigits: 4 })} USD`;

const fecha = (d: Date) =>
  d.toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric", timeZone: "America/Bogota" });

const veces = (n: number) => `${n} ${n === 1 ? "vez" : "veces"}`;

/**
 * Lo que esta campana lleva gastado en Apify leyendo sus metricas.
 *
 * Para presupuestar: al cerrar una campana, mercadeo ve cuanto costo
 * seguir su contenido y puede incluirlo en la siguiente. Lo de la tarea
 * diaria es la parte de cada ejecucion que corresponde a las
 * publicaciones de esta campana. Solo agencia: no se pasa al portal.
 */
export function GastoApifyCampana({ gasto }: { gasto: GastoApifyDeCampana }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Gasto en Apify de esta campaña</CardTitle>
      </CardHeader>
      <CardContent className="space-y-1 text-sm text-gray-700">
        {gasto.desde === null ? (
          <p className="text-gray-500">
            Todavía no hay lecturas registradas. Se anota cada actualización
            desde que existe este registro; las anteriores no tienen coste guardado.
          </p>
        ) : (
          <>
            <p className="text-2xl font-semibold tabular-nums text-gray-900">
              {usd(gasto.totalUsd)}
            </p>
            <p>
              Diaria automática: {usd(gasto.diariaUsd)} ({veces(gasto.actualizacionesDiarias)}) ·
              Botón «Actualizar»: {usd(gasto.manualUsd)} ({veces(gasto.actualizacionesManuales)})
            </p>
            <p className="text-xs text-gray-500">
              Del {fecha(gasto.desde)} al {fecha(gasto.hasta ?? gasto.desde)}. Cada
              lectura y su coste quedan también en Auditoría.
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
