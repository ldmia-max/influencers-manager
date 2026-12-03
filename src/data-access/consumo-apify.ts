import { cacheLife, cacheTag, revalidateTag } from "next/cache";
import type { MotivoConsumoApify } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { auditar, ACCIONES } from "@/lib/audit";
import {
  limitesDeLaCuenta,
  recogerEjecuciones,
  type LimitesApify,
} from "@/lib/apify";

/**
 * Lo que se gasta en Apify.
 *
 * Cada ejecucion se guarda en `ConsumoApify` (para sumar lo de una
 * campana al cerrarla y presupuestar las siguientes) y se anota en la
 * auditoria (para ver quien gasto que y cuando, en orden). La auditoria
 * no sirve para sumar —su detalle es una frase—, y la tabla no sirve
 * para leer de un vistazo; por eso las dos.
 */

/** Quien pide la lectura. Sin usuario es la tarea diaria. */
export interface ContextoConsumo {
  motivo: MotivoConsumoApify;
  usuario?: { id: string; email: string } | null;
}

export interface FilaConsumo {
  actor: string;
  runId: string;
  costoEjecucionUsd: number;
  costoUsd: number;
  publicaciones?: number;
  guardadas?: number;
  detalle?: string | null;
  campaignId?: string | null;
  /** Solo para la frase de la auditoria. */
  campana?: string | null;
}

const MOTIVO_LEGIBLE: Record<MotivoConsumoApify, string> = {
  METRICAS_MANUAL: "Actualización de métricas (botón)",
  METRICAS_DIARIA: "Actualización diaria de métricas",
  PERFIL: "Sincronización de perfil",
  BUSQUEDA_IA: "Búsqueda con IA",
};

/** Precision suficiente para lo que cuesta una ejecucion (centesimas de centavo). */
export function usd(valor: number): string {
  return `${valor.toLocaleString("es-CO", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  })} USD`;
}

/**
 * Guarda y audita lo que costaron unas ejecuciones. NUNCA lanza: no
 * poder anotar un gasto no puede tumbar la lectura que ya se pago.
 */
export async function registrarConsumos(
  contexto: ContextoConsumo,
  filas: FilaConsumo[]
): Promise<void> {
  if (filas.length === 0) return;
  try {
    await prisma.consumoApify.createMany({
      data: filas.map((f) => ({
        motivo: contexto.motivo,
        actor: f.actor,
        runId: f.runId,
        costoEjecucionUsd: f.costoEjecucionUsd,
        costoUsd: f.costoUsd,
        publicaciones: f.publicaciones ?? 0,
        guardadas: f.guardadas ?? 0,
        detalle: f.detalle ?? null,
        campaignId: f.campaignId ?? null,
        usuarioId: contexto.usuario?.id ?? null,
      })),
    });
  } catch (error) {
    console.error("[apify] No se pudo guardar el consumo:", error);
  }

  for (const f of filas) {
    const partes = [MOTIVO_LEGIBLE[contexto.motivo]];
    if (f.campana) partes.push(`«${f.campana}»`);
    if (f.publicaciones) {
      partes.push(
        `${f.publicaciones} ${f.publicaciones === 1 ? "publicación" : "publicaciones"}, ${f.guardadas ?? 0} con cifras`
      );
    }
    if (f.detalle) partes.push(f.detalle);
    partes.push(
      f.costoUsd === f.costoEjecucionUsd
        ? usd(f.costoUsd)
        : `${usd(f.costoUsd)} (su parte de una ejecución de ${usd(f.costoEjecucionUsd)})`
    );
    await auditar({
      action: ACCIONES.consumoApify,
      entity: f.campaignId ? "Campaign" : "Apify",
      entityId: f.campaignId ?? f.runId,
      actorType: contexto.usuario ? "USER" : "SYSTEM",
      actorId: contexto.usuario?.id ?? null,
      actorEmail: contexto.usuario?.email ?? null,
      summary: partes.join(" · "),
      metadata: {
        motivo: contexto.motivo,
        actor: f.actor,
        runId: f.runId,
        costoUsd: f.costoUsd,
        costoEjecucionUsd: f.costoEjecucionUsd,
      },
    });
  }

  // El saldo de la barra acaba de cambiar. Fuera de una peticion (un
  // script) no hay cache que invalidar, y eso no es un error.
  try {
    revalidateTag("apify-saldo", "minutes");
  } catch {}
}

/**
 * Ejecuta algo que llama a Apify y anota lo que costo, todo a una
 * misma cuenta: un perfil, una busqueda. Las metricas no pasan por
 * aqui porque reparten cada ejecucion entre varias campanas.
 */
export async function conConsumoApify<T>(
  contexto: ContextoConsumo & { detalle?: string | null },
  fn: () => Promise<T>
): Promise<T> {
  const { resultado, ejecuciones } = await recogerEjecuciones(fn);
  await registrarConsumos(
    contexto,
    ejecuciones.map((e) => ({
      actor: e.actor,
      runId: e.runId,
      costoEjecucionUsd: e.costoUsd,
      costoUsd: e.costoUsd,
      detalle: contexto.detalle ?? null,
    }))
  );
  return resultado;
}

/**
 * Lo gastado y el tope del plan, para la barra del menu.
 *
 * En cache unos minutos: la barra se pinta en cada pagina de cada
 * usuario y no hace falta preguntarle a Apify cada vez. Se invalida en
 * cuanto se anota un consumo. Apify actualiza su propio contador con
 * algo de retraso, asi que justo despues de una lectura puede tardar un
 * poco en reflejarla.
 */
export async function saldoApify(): Promise<LimitesApify | null> {
  "use cache";
  cacheLife("minutes");
  cacheTag("apify-saldo");
  return limitesDeLaCuenta();
}

/** Lo gastado en Apify por una campana, para presupuestar las siguientes. */
export async function gastoApifyDeCampana(campaignId: string) {
  const filas = await prisma.consumoApify.findMany({
    where: { campaignId },
    select: { costoUsd: true, motivo: true, runId: true, createdAt: true },
    orderBy: { createdAt: "asc" },
  });
  const suma = (motivo?: MotivoConsumoApify) =>
    filas
      .filter((f) => !motivo || f.motivo === motivo)
      .reduce((t, f) => t + Number(f.costoUsd), 0);
  // Una actualizacion lee cada red en su propia ejecucion: se cuentan
  // las pulsaciones/dias, no las ejecuciones. Se agrupan por minuto.
  const momentos = (motivo: MotivoConsumoApify) =>
    new Set(
      filas
        .filter((f) => f.motivo === motivo)
        .map((f) => f.createdAt.toISOString().slice(0, 16))
    ).size;
  return {
    totalUsd: suma(),
    manualUsd: suma("METRICAS_MANUAL"),
    diariaUsd: suma("METRICAS_DIARIA"),
    actualizacionesManuales: momentos("METRICAS_MANUAL"),
    actualizacionesDiarias: momentos("METRICAS_DIARIA"),
    desde: filas[0]?.createdAt ?? null,
    hasta: filas.at(-1)?.createdAt ?? null,
  };
}

export type GastoApifyDeCampana = Awaited<ReturnType<typeof gastoApifyDeCampana>>;
