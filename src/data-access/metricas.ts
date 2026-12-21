import { prisma } from "@/lib/prisma";
import {
  obtenerMetricasDePublicaciones,
  guardarImagenRemota,
  plataformaDeUrl,
  recogerEjecuciones,
  FALLO_DE_LA_CONSULTA,
} from "@/lib/apify";
import {
  registrarConsumos,
  type ContextoConsumo,
  type FilaConsumo,
} from "./consumo-apify";
import { idDePublicacion } from "@/lib/social-handles";

/**
 * Refresco de las metricas de los contenidos entregados.
 *
 * Se persigue un mes desde que se publico el contenido. Pasado ese
 * plazo una publicacion apenas se mueve, y seguir consultandola gasta
 * credito de Apify para dibujar una linea plana.
 */

/** Cuanto tiempo se sigue una publicacion desde que se publico. */
export const DIAS_DE_SEGUIMIENTO = 30;

/**
 * Margen entre capturas.
 *
 * Algo menos de 24 h para que una tarea diaria no se salte un dia por
 * arrancar unos minutos antes que la vispera.
 */
const HORAS_ENTRE_CAPTURAS = 20;

/**
 * Si la tarea programada lee metricas. Apagada salvo que
 * `METRICAS_DIARIAS=true`: cada lectura diaria gasta credito de Apify
 * sobre todas las campanas en curso, y la agencia prefiere decidir
 * cuando se mide con el boton «Actualizar» de cada campana. Se apaga
 * aqui y no quitando la tarea de Dokploy porque esa misma tarea manda
 * los avisos de entregas, que no gastan nada y no deben dejar de salir.
 */
export function metricasDiariasActivas(): boolean {
  return process.env.METRICAS_DIARIAS === "true";
}

/**
 * Que entregas toca refrescar.
 *
 * `publicadoEn` puede venir vacio —no siempre se sabe cuando se publico—
 * y entonces cuenta la fecha en que se registro el link. Es una
 * aproximacion, pero preferible a no seguir nunca esa publicacion.
 */
export async function entregasParaRefrescar(limite = 200) {
  const ahora = new Date();
  const desde = new Date(ahora.getTime() - DIAS_DE_SEGUIMIENTO * 24 * 60 * 60 * 1000);
  const corte = new Date(ahora.getTime() - HORAS_ENTRE_CAPTURAS * 60 * 60 * 1000);

  const candidatas = await prisma.campaignEntrega.findMany({
    where: {
      // Sin URL no hay nada que consultar: los formatos efimeros se
      // confirman a mano y sus cifras solo las ve el creador.
      url: { not: null },
      OR: [{ publicadoEn: { gte: desde } }, { publicadoEn: null, entregadoEn: { gte: desde } }],
    },
    orderBy: { entregadoEn: "desc" },
    take: limite,
    select: {
      id: true,
      url: true,
      metricas: {
        orderBy: { capturadoEn: "desc" },
        take: 1,
        select: { capturadoEn: true },
      },
    },
  });

  // La ultima captura se filtra aqui y no en la consulta porque Prisma no
  // sabe comparar contra el maximo de una relacion.
  return candidatas.filter(
    (e) => !e.metricas[0] || e.metricas[0].capturadoEn < corte
  );
}

/**
 * Lee y guarda las metricas de las entregas indicadas.
 *
 * Agrupa por plataforma para mandar una sola llamada por red en lugar de
 * una por link: cada arranque de actor tiene coste fijo.
 *
 * Lo que no se consiga leer no se guarda. Una publicacion borrada, o una
 * cuenta que se hizo privada, dejaria ceros en el historico que luego se
 * leerian como una caida real de audiencia.
 */
export async function refrescarMetricas(
  entregas: { id: string; url: string | null }[],
  contexto: ContextoConsumo
): Promise<{
  consultadas: number;
  guardadas: number;
  porPlataforma: Record<string, number>;
  costoUsd: number;
  noLeidas: PublicacionNoLeida[];
}> {
  const porPlataforma = new Map<string, { id: string; url: string }[]>();
  // De que campana es cada entrega: el coste de cada ejecucion se
  // reparte entre las campanas cuyas publicaciones entraron en ella.
  const campanaDe = await campanasDeEntregas(entregas.map((e) => e.id));
  const consumos: FilaConsumo[] = [];

  /** Entrega -> por que no se leyo. */
  const fallos = new Map<string, { url: string; motivo: string }>();
  /** Entregas que si trajeron cifras. */
  const leidas = new Set<string>();

  for (const entrega of entregas) {
    if (!entrega.url) continue;
    const plataforma = plataformaDeUrl(entrega.url);
    if (!plataforma || plataforma === "kick") {
      fallos.set(entrega.id, {
        url: entrega.url,
        motivo: plataforma
          ? "Kick no tiene lector de publicaciones en Apify"
          : "la red de este enlace no tiene lector de métricas",
      });
      continue;
    }
    const lista = porPlataforma.get(plataforma) ?? [];
    lista.push({ id: entrega.id, url: entrega.url });
    porPlataforma.set(plataforma, lista);
  }

  let guardadas = 0;
  const resumen: Record<string, number> = {};
  /** Portadas recien leidas, por entrega. */
  const portadas = new Map<string, string>();

  for (const [plataforma, lista] of porPlataforma) {
    const errores = new Map<string, string>();
    const { resultado: metricas, ejecuciones } = await recogerEjecuciones(() =>
      obtenerMetricasDePublicaciones(
        plataforma,
        lista.map((e) => e.url),
        errores
      )
    );

    const filas = lista
      .map((entrega) => {
        // Primero por identificador de publicacion, que sobrevive a los
        // parametros que anaden las apps al copiar el enlace; la URL
        // exacta queda como respaldo.
        const id = idDePublicacion(entrega.url);
        const m = (id ? metricas.get(id) : undefined) ?? metricas.get(entrega.url);
        if (!m) {
          const fallo = errores.get(FALLO_DE_LA_CONSULTA);
          fallos.set(entrega.id, {
            url: entrega.url,
            motivo:
              (id ? errores.get(id) : undefined) ??
              errores.get(entrega.url) ??
              (fallo
                ? `falló la consulta a Apify (${fallo})`
                : "Apify no la devolvió"),
          });
          return null;
        }
        if (m.miniatura) portadas.set(entrega.id, m.miniatura);
        return {
          entregaId: entrega.id,
          vistas: m.vistas,
          meGusta: m.meGusta,
          comentarios: m.comentarios,
          compartidos: m.compartidos,
          guardados: m.guardados,
          reposteos: m.reposteos,
        };
      })
      .filter((f): f is NonNullable<typeof f> => f !== null);

    if (filas.length > 0) {
      await prisma.campaignEntregaMetrica.createMany({ data: filas });
      guardadas += filas.length;
      for (const f of filas) leidas.add(f.entregaId);
    }
    resumen[plataforma] = filas.length;

    const conCifras = new Set(filas.map((f) => f.entregaId));
    consumos.push(...repartirPorCampana(plataforma, lista, conCifras, ejecuciones, campanaDe));
  }

  await guardarPortadas(portadas);
  await registrarConsumos(contexto, consumos);
  await anotarIntentos(leidas, fallos);

  return {
    consultadas: entregas.length,
    guardadas,
    porPlataforma: resumen,
    costoUsd: consumos.reduce((t, c) => t + c.costoUsd, 0),
    noLeidas: await describirNoLeidas(fallos),
  };
}

/**
 * Deja en cada entrega si su ultima lectura fallo y por que.
 *
 * Lo que se leyo borra el fallo anterior; lo que no, lo anota con la hora
 * de ahora. Errores tragados: no poder anotar el motivo no puede costar
 * las cifras que ya se guardaron.
 */
async function anotarIntentos(
  leidas: Set<string>,
  fallos: Map<string, { url: string; motivo: string }>
) {
  try {
    if (leidas.size > 0) {
      await prisma.campaignEntrega.updateMany({
        where: { id: { in: [...leidas] } },
        data: { lecturaFallidaEn: null, motivoLecturaFallida: null },
      });
    }
    const porMotivo = new Map<string, string[]>();
    for (const [id, f] of fallos) {
      porMotivo.set(f.motivo, [...(porMotivo.get(f.motivo) ?? []), id]);
    }
    const ahora = new Date();
    for (const [motivo, ids] of porMotivo) {
      await prisma.campaignEntrega.updateMany({
        where: { id: { in: ids } },
        data: { lecturaFallidaEn: ahora, motivoLecturaFallida: motivo.slice(0, 500) },
      });
    }
  } catch (error) {
    console.error("No se pudo anotar el resultado de la lectura:", error);
  }
}

/**
 * Una publicacion que se pidio y no trajo cifras.
 *
 * Antes el boton «Actualizar» recargaba igual se leyera todo o nada, y
 * una publicacion restringida por edad se quedaba con su ultima cifra
 * sin que nadie supiera que no se estaba midiendo.
 */
export interface PublicacionNoLeida {
  entregaId: string;
  influencer: string;
  url: string;
  motivo: string;
}

async function describirNoLeidas(
  fallos: Map<string, { url: string; motivo: string }>
): Promise<PublicacionNoLeida[]> {
  if (fallos.size === 0) return [];
  const filas = await prisma.campaignEntrega.findMany({
    where: { id: { in: [...fallos.keys()] } },
    select: {
      id: true,
      campaignService: {
        select: {
          campaignProfilePlatform: {
            select: { campaignProfile: { select: { profile: { select: { name: true } } } } },
          },
        },
      },
    },
  });
  const nombre = new Map(
    filas.map((f) => [
      f.id,
      f.campaignService.campaignProfilePlatform.campaignProfile.profile.name,
    ])
  );
  return [...fallos]
    .map(([entregaId, f]) => ({
      entregaId,
      influencer: nombre.get(entregaId) ?? "—",
      url: f.url,
      motivo: f.motivo,
    }))
    .sort((a, b) => a.influencer.localeCompare(b.influencer, "es"));
}

async function campanasDeEntregas(ids: string[]) {
  const filas = await prisma.campaignEntrega.findMany({
    where: { id: { in: ids } },
    select: {
      id: true,
      campaignService: {
        select: {
          campaignProfilePlatform: {
            select: {
              campaignProfile: {
                select: { campaign: { select: { id: true, name: true } } },
              },
            },
          },
        },
      },
    },
  });
  return new Map(
    filas.map((f) => [
      f.id,
      f.campaignService.campaignProfilePlatform.campaignProfile.campaign,
    ])
  );
}

/**
 * Una fila de consumo por ejecucion y campana, con el coste repartido
 * segun cuantas publicaciones de cada campana se consultaron.
 *
 * La tarea diaria lee de una vez todas las publicaciones de una red, de
 * todas las campanas; repartir por publicacion es lo que mejor se
 * acerca a lo que Apify cobra, que crece con lo que lee.
 */
function repartirPorCampana(
  plataforma: string,
  lista: { id: string }[],
  conCifras: Set<string>,
  ejecuciones: { actor: string; runId: string; costoUsd: number }[],
  campanaDe: Map<string, { id: string; name: string }>
): FilaConsumo[] {
  const porCampana = new Map<string, { name: string; publicaciones: number; guardadas: number }>();
  for (const e of lista) {
    const c = campanaDe.get(e.id);
    if (!c) continue;
    const acc = porCampana.get(c.id) ?? { name: c.name, publicaciones: 0, guardadas: 0 };
    acc.publicaciones++;
    if (conCifras.has(e.id)) acc.guardadas++;
    porCampana.set(c.id, acc);
  }
  const total = lista.length || 1;
  return ejecuciones.flatMap((ej) =>
    [...porCampana].map(([campaignId, c]) => ({
      actor: ej.actor,
      runId: ej.runId,
      costoEjecucionUsd: ej.costoUsd,
      costoUsd: (ej.costoUsd * c.publicaciones) / total,
      publicaciones: c.publicaciones,
      guardadas: c.guardadas,
      detalle: plataforma,
      campaignId,
      campana: c.name,
    }))
  );
}

/**
 * Descarga la portada de las publicaciones que aun no la tienen.
 *
 * Solo la primera vez: la portada de un post no cambia, y descargarla
 * en cada refresco llenaria el disco de copias. Va despues de guardar
 * las metricas y con sus errores tragados, porque una imagen que no
 * baja no puede costar la medicion del dia.
 */
async function guardarPortadas(portadas: Map<string, string>) {
  if (portadas.size === 0) return;
  const sinPortada = await prisma.campaignEntrega.findMany({
    where: { id: { in: [...portadas.keys()] }, miniaturaUrl: null },
    select: { id: true },
  });
  for (const { id } of sinPortada) {
    try {
      const url = await guardarImagenRemota(portadas.get(id)!, "publicaciones", id);
      if (url) {
        await prisma.campaignEntrega.update({
          where: { id },
          data: { miniaturaUrl: url },
        });
      }
    } catch (error) {
      console.error(`No se pudo guardar la portada de ${id}:`, error);
    }
  }
}

/**
 * Refresca ahora mismo todas las entregas de una campana.
 *
 * Tampoco filtra por `participacion`, por lo mismo que
 * `historicoDeCampana`: si las publicaciones de un retirado entran en
 * la grafica, tienen que leerse con las demas. Filtrandolas, pulsar
 * "Actualizar" antes de un informe dejaba sus cifras un dia atrasadas
 * frente al resto y la curva hacia un escalon que no estaba en los
 * datos. La tarea diaria nunca las filtro —`entregasParaRefrescar` solo
 * mira la URL y el plazo—, asi que esto tambien las pone de acuerdo.
 */
export async function refrescarMetricasDeCampana(
  campaignId: string,
  contexto: ContextoConsumo
) {
  const entregas = await prisma.campaignEntrega.findMany({
    where: {
      url: { not: null },
      campaignService: {
        campaignProfilePlatform: { campaignProfile: { campaignId } },
      },
    },
    select: { id: true, url: true },
  });

  if (entregas.length === 0) {
    return { consultadas: 0, guardadas: 0, porPlataforma: {}, costoUsd: 0, noLeidas: [] };
  }
  return refrescarMetricas(entregas, contexto);
}

/**
 * Historico de metricas de una campana, para los graficos.
 *
 * Devuelve una fila por captura y entrega. Agregar por dia se hace
 * arriba, en el componente, porque quien pinta la grafica es quien sabe
 * si quiere el total de la campana o el desglose por influencer.
 *
 * **Incluye a los retirados.** Impacto mide lo que la gente vio, no lo
 * que se contrato: el contenido se publico, esas vistas existen y
 * retirarse despues no las borra. Son los dos ejes de siempre
 * —`status` dice si el cliente aprobo, `participacion` si sigue
 * contratado— y aqui no manda ninguno de los dos, manda si hubo
 * publicacion.
 *
 * Antes filtraba `participacion: "ACTIVO"` y eso rompia dos cosas a la
 * vez. Dentro de la propia ficha de la agencia: la tabla por
 * publicacion lista a los retirados —se arma sin filtro— mientras la
 * curva y los totales los ignoraban, de modo que una fila visible no
 * sumaba en ningun sitio. Y entre pantallas: el portal del cliente trae
 * las capturas sin filtrar, asi que la misma campana le salia mas alta
 * a el que a la agencia, y eso solo se descubre comparando dos
 * pantallas en una reunion.
 *
 * El presupuesto y el total contratado siguen descontando a los
 * retirados. Esa es otra pregunta —cuanto se paga— y tiene otra
 * respuesta.
 */
export async function historicoDeCampana(campaignId: string) {
  return prisma.campaignEntregaMetrica.findMany({
    where: {
      entrega: {
        campaignService: {
          campaignProfilePlatform: { campaignProfile: { campaignId } },
        },
      },
    },
    orderBy: { capturadoEn: "asc" },
    select: {
      capturadoEn: true,
      origen: true,
      // Quien anoto una cifra a mano, para la etiqueta de cada fila en
      // Impacto. Solo la ficha de la agencia lo lee; el portal del
      // cliente arma sus capturas con su propia consulta.
      reportadaPor: { select: { name: true } },
      vistas: true,
      interacciones: true,
      meGusta: true,
      comentarios: true,
      compartidos: true,
      guardados: true,
      reposteos: true,
      entrega: {
        select: {
          id: true,
          url: true,
          // Que pieza es, para poder nombrarla en el desglose por
          // publicacion: "Reel", "Story"... Nulo en las entregas
          // anteriores a ese campo.
          serviceType: { select: { displayName: true } },
          campaignService: {
            select: {
              campaignProfilePlatform: {
                select: {
                  socialAccount: {
                    select: {
                      username: true,
                      platform: { select: { name: true, displayName: true } },
                    },
                  },
                  campaignProfile: {
                    select: { profile: { select: { id: true, name: true } } },
                  },
                },
              },
            },
          },
        },
      },
    },
  });
}
