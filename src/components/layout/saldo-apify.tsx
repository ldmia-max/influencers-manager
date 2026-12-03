"use client";

import { useSaldoApify } from "@/hooks/queries/use-saldo-apify";
import { puede, type Rol } from "@/lib/permissions";
import { cn } from "@/lib/utils";

const cifra = (n: number) =>
  n.toLocaleString("es-CO", { minimumFractionDigits: 0, maximumFractionDigits: 2 });

// En UTC y no en hora de Bogota: Apify define el ciclo por dias UTC
// (2 dic 00:00 → 1 ene 23:59 UTC), y pasado a Bogota cada limite
// retrocede un dia y el aviso diria que se reinicia antes de tiempo.
const fechaCorta = (iso: string) =>
  new Date(iso).toLocaleDateString("es-CO", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });

/**
 * Gastado / tope del plan de Apify en el ciclo actual, p. ej.
 * «Apify 17,2 / 19 USD». Solo administracion y mercadeo.
 *
 * El color avisa antes de que se acabe: cuando Apify llega al tope deja
 * de leer sin decir nada a la app —asi se paro Impacto del contenido a
 * finales de noviembre—, y la unica forma de verlo venir es aqui.
 */
export function SaldoApify({ role, className }: { role: string; className?: string }) {
  const visible = puede(role as Rol, "consumoApify", "leer");
  const { data, isError } = useSaldoApify(visible);

  if (!visible) return null;

  if (isError) {
    return (
      <span
        className={cn("shrink-0 text-xs text-gray-400", className)}
        title="No se pudo leer el saldo de Apify"
      >
        Apify —
      </span>
    );
  }
  if (!data) return null;

  const uso = data.limiteUsd > 0 ? data.gastadoUsd / data.limiteUsd : 0;
  const restante = Math.max(0, data.limiteUsd - data.gastadoUsd);
  const reinicio = new Date(new Date(data.cicloFin).getTime() + 1);

  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-md border px-2 py-1 text-xs font-medium tabular-nums",
        uso >= 0.9
          ? "border-red-200 bg-red-50 text-red-700"
          : uso >= 0.7
            ? "border-amber-200 bg-amber-50 text-amber-800"
            : // Mismo color que el hover de las opciones del menu, fijo:
              // es un indicador, no un boton, asi que no reacciona al raton.
              "border-transparent bg-accent text-accent-foreground",
        className
      )}
      title={`Gastado en Apify este ciclo: ${cifra(data.gastadoUsd)} de ${cifra(
        data.limiteUsd
      )} USD. Quedan ${cifra(restante)} USD. El ciclo va del ${fechaCorta(
        data.cicloInicio
      )} al ${fechaCorta(data.cicloFin)} y se reinicia el ${fechaCorta(
        reinicio.toISOString()
      )}.`}
    >
      <span>Apify</span>
      {cifra(data.gastadoUsd)} / {cifra(data.limiteUsd)} USD
    </span>
  );
}
