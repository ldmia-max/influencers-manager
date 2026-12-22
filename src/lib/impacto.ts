import { redAdmiteAlcance } from "@/lib/campaign-utils";

/**
 * Lo medido y lo anotado a mano de cada publicacion, fundido en una sola
 * pieza.
 *
 * Vive aqui, sin "use client", porque lo usan dos sitios que no pueden
 * discrepar: Impacto del contenido, que lo pinta en el navegador, y el
 * informe de resultados, que lo arma en el servidor. Dos copias de esta
 * regla acabarian dando dos totales distintos de la misma campana.
 */

export interface CapturaMetrica {
  capturadoEn: string;
  /** MEDIDA la leyó Apify; REPORTADA la dijo el creador. */
  origen: string;
  /** Quien anoto la cifra, en las REPORTADAS. Solo la ficha de la agencia lo trae. */
  reportadaPor?: string | null;
  /**
   * Lo pone `rellenarCapturas` cuando esta lectura de Apify trajo menos
   * que lo anotado a mano antes y se conservo lo anotado.
   */
  sostenida?: Sostenida;
  vistas: number | null;
  /**
   * Interacciones en un solo numero, cuando la cifra la anoto una
   * persona. Nulo en lo que mide el scraper, que si trae el desglose.
   */
  interacciones?: number | null;
  meGusta: number | null;
  comentarios: number | null;
  compartidos: number | null;
  guardados: number | null;
  /** Solo TikTok: publicar el contenido en el perfil propio. */
  reposteos?: number | null;
  entregaId: string;
  /** Enlace de la publicación. Vacío en formatos sin enlace permanente. */
  url?: string | null;
  /** "Reel", "Story"… Nulo en entregas anteriores a que se señalara. */
  formato?: string | null;
  influencer: string;
  plataforma: string;
  username: string;
}

/**
 * Una publicacion registrada, con las cifras que se escriben a mano.
 *
 * Llega aparte de las capturas porque una entrega de hoy todavia no
 * tiene medicion y aun asi hay que poder anotarle el alcance.
 */
export interface Publicacion {
  entregaId: string;
  influencer: string;
  plataforma: string;
  username: string;
  url: string | null;
  formato: string | null;
  /**
   * Si esta red reporta alcance. Instagram lo llama así y TikTok
   * «Total espectadores»: lo mismo con otro nombre, y las dos solo se
   * lo enseñan a su autor en su panel, que es por lo que esta cifra se
   * teclea en vez de leerse.
   */
  admiteAlcance: boolean;
  esEfimero: boolean;
  alcance: number | null;
  /**
   * Si en esta red se cuentan reposteos. Solo Instagram, y nunca en
   * una historia (`fundirPiezas` lo descarta aunque esto diga true).
   *
   * Es una decision de la agencia, no de las redes: TikTok publica un
   * repostCount y se sigue guardando, pero aqui no se muestra ni se
   * suma. En YouTube y Kick no existe el concepto.
   */
  admiteReposteos: boolean;
  compartidosReportados: number | null;
  reposteosReportados: number | null;
  /**
   * Ultima vez que Apify no pudo leerla, y por que. Solo la ficha de la
   * agencia lo trae; el portal del cliente no lo necesita ni lo ve.
   */
  lecturaFallidaEn?: string | null;
  motivoLecturaFallida?: string | null;
  /**
   * Contenido que el creador publico por su cuenta, fuera del contrato.
   *
   * Cuenta igual —son vistas reales— pero no es lo contratado, asi que
   * se puede mirar aparte: la campana sola, lo extra solo, o todo junto.
   */
  esExtra: boolean;
}

/** Lo medido y lo anotado, ya fundidos: es lo que se pinta y lo que se suma. */
export interface Pieza {
  entregaId: string;
  influencer: string;
  plataforma: string;
  username: string;
  url: string | null;
  formato: string | null;
  admiteAlcance: boolean;
  esEfimero: boolean;
  admiteReposteos: boolean;
  esExtra: boolean;
  origen: string;
  vistas: number | null;
  meGusta: number | null;
  comentarios: number | null;
  compartidos: number | null;
  reposteos: number | null;
  guardados: number | null;
  interacciones: number | null;
  alcance: number | null;
  /** Que cifras de esta fila las escribio una persona, no el scraper. */
  aMano: { compartidos: boolean; reposteos: boolean };
  /** De donde salen las cifras de la fila y de cuando son. */
  fuente: FuenteDeCifras;
}

/** Las cifras de una captura, por nombre. */
type CifrasParciales = Partial<Record<(typeof CIFRAS_DE_CAPTURA)[number], number>>;

/** Una lectura de Apify que quedo por debajo de lo anotado a mano. */
export interface Sostenida {
  /** Cuando y quien anoto la cifra que se conserva. */
  anotadaEn: string;
  anotadaPor: string | null;
  /** Cuando leyo Apify, y lo que leyo en las cifras que quedaron por debajo. */
  medidaEn: string;
  medidas: CifrasParciales;
}

/**
 * La etiqueta de cada fila en Impacto.
 *
 * - APIFY: la ultima cifra la leyo Apify.
 * - MANO: la anoto una persona; `apifyMenor` si Apify leyo despues menos
 *   y se conservo lo anotado.
 * - SIN_ACTUALIZAR: el ultimo intento de Apify fallo despues de la
 *   ultima cifra que hay; se sigue mostrando esa.
 * - SIN_CIFRAS: nunca se leyo ni se anoto nada.
 */
export type FuenteDeCifras =
  | { tipo: "APIFY"; en: string }
  | {
      tipo: "MANO";
      /** Null si se acaba de anotar en este navegador. */
      en: string | null;
      por: string | null;
      apifyMenor: { en: string; medidas: CifrasParciales } | null;
    }
  | {
      tipo: "SIN_ACTUALIZAR";
      fallidaEn: string;
      motivo: string | null;
      /** De cuando es la cifra que se sigue mostrando. */
      ultimaEn: string | null;
    }
  | { tipo: "SIN_CIFRAS" };

/** Lo que el modal puede cambiar de una publicacion. */
export type CifrasAMano = {
  alcance: number | null;
  compartidosReportados: number | null;
  reposteosReportados: number | null;
  /**
   * Solo en los efimeros, y solo si se acaban de anotar.
   *
   * `undefined` es "no se tocó" y deja mandar a la ultima captura;
   * `null` seria "sin dato", que aqui no se usa porque una casilla
   * vacia significa dejar la cifra como estaba.
   */
  vistas?: number | null;
  interacciones?: number | null;
  /** Solo en publicaciones con enlace, y solo si se acaban de anotar. */
  meGusta?: number | null;
  comentarios?: number | null;
};

/**
 * El «Me gusta» de una publicacion, tal como lo muestra su columna.
 *
 * Una historia o un directo no tienen me gusta: tienen un unico numero
 * de interacciones —respuestas y reacciones juntas, lo que su autor ve
 * en su panel—, y ese numero ocupa la columna «Me gusta». Impacto (la
 * tarjeta, la curva, cada influencer y cada red) y el informe leen de
 * aqui, para que todos sumen exactamente lo que se ve en la columna.
 */
export function meGustaDe(c: {
  interacciones?: number | null;
  meGusta?: number | null;
}): number | null {
  return c.interacciones ?? c.meGusta ?? null;
}

/**
 * Las interacciones de una publicacion.
 *
 * Una historia trae un unico numero porque su autor no ve mas: no se
 * puede sumar un desglose que la plataforma no da. Cuando existe manda
 * sobre la suma, que ahi valdria cero.
 *
 * Vive aqui y no dentro de un bucle porque ahora la usan dos calculos
 * —el aporte por influencer y el engagement— y dos copias de esta regla
 * acabarian dando dos numeros distintos para lo mismo.
 */
export function interaccionesDe(c: {
  interacciones: number | null;
  meGusta: number | null;
  comentarios: number | null;
  compartidos: number | null;
  reposteos: number | null;
}): number {
  return (
    c.interacciones ??
    (c.meGusta ?? 0) +
      (c.comentarios ?? 0) +
      (c.compartidos ?? 0) +
      (c.reposteos ?? 0)
  );
}

/** Las cifras de una captura que pueden faltar en una lectura. */
const CIFRAS_DE_CAPTURA = [
  "vistas",
  "meGusta",
  "comentarios",
  "compartidos",
  "guardados",
  "reposteos",
  "interacciones",
] as const;

/**
 * Las capturas con cada hueco relleno con el ultimo valor conocido de
 * esa misma publicacion.
 *
 * Las cifras son acumuladas: una publicacion no pierde vistas de un dia
 * para otro. Pero una lectura puede llegar vacia —un post que se hizo
 * privado, uno que Apify a veces no puede abrir por "sensible" o
 * "restringido"— y todo lo que toma la ultima captura la contaba como
 * cero. En produccion eso hundia la curva de Evolucion en escalones y
 * picos que no existieron: el dia en que un video dejaba de leerse, sus
 * vistas salian del total.
 *
 * Un hueco no es un dato, es la falta de uno: se rellena con lo ultimo
 * que si se supo. Lo que nunca se supo —un carrusel no publica vistas—
 * sigue en null, porque no hay nada anterior que arrastrar. Un valor
 * negativo tampoco es dato: Instagram da `likesCount = -1` cuando el
 * creador oculta los me gusta, y se guardaba como -1.
 *
 * Arreglarlo aqui, al leer, y no borrando las capturas vacias deja bien
 * tambien las que ya estan en la base, sin tocarlas.
 */
export function rellenarCapturas<T extends CapturaMetrica>(capturas: T[]): T[] {
  const ordenadas = [...capturas].sort((a, b) =>
    a.capturadoEn < b.capturadoEn ? -1 : a.capturadoEn > b.capturadoEn ? 1 : 0,
  );
  type Cifras = CifrasParciales;
  const conocido = new Map<string, Cifras>();
  /** Lo ultimo anotado a mano de cada publicacion, con quien y cuando. */
  const pisos = new Map<string, { cifras: Cifras; en: string; por: string | null }>();
  const rellenas = ordenadas.map((c) => {
    const previo = conocido.get(c.entregaId) ?? {};
    const relleno = { ...c };
    for (const clave of CIFRAS_DE_CAPTURA) {
      const valor = c[clave];
      if (typeof valor === "number" && valor >= 0) {
        previo[clave] = valor;
      } else {
        relleno[clave] = previo[clave] ?? null;
      }
    }
    conocido.set(c.entregaId, previo);

    // Lo anotado a mano es un suelo para lo que Apify lea despues. Quien
    // lo anota suele mirarlo en el panel del creador, que cuenta mas que
    // el contador publico que ve Apify: una lectura posterior mas baja no
    // desmiente la cifra anotada, solo dice que Apify ve menos. Se
    // conserva lo anotado hasta que Apify lo supere.
    //
    // Solo frente a Apify: una cifra a mano siempre puede corregir a
    // otra a mano, tambien hacia abajo —si no, un 20.000 escrito por
    // 2.000 no tendria arreglo—. Y entre dos lecturas de Apify sigue
    // mandando la mas reciente, abajo.
    if (c.origen === "REPORTADA") {
      const cifras: Cifras = {};
      for (const clave of CIFRAS_DE_CAPTURA) {
        const v = relleno[clave];
        if (typeof v === "number") cifras[clave] = v;
      }
      pisos.set(c.entregaId, {
        cifras,
        en: c.capturadoEn,
        por: c.reportadaPor ?? null,
      });
    } else {
      const piso = pisos.get(c.entregaId);
      if (piso) {
        const medidas: Cifras = {};
        for (const clave of CIFRAS_DE_CAPTURA) {
          const v = relleno[clave];
          const suelo = piso.cifras[clave];
          if (typeof v === "number" && suelo !== undefined && v < suelo) {
            medidas[clave] = v;
            relleno[clave] = suelo;
          }
        }
        if (Object.keys(medidas).length > 0) {
          // Lo que se muestra es lo anotado: cuenta como reportada en el
          // asterisco del influencer y en los recuentos.
          relleno.origen = "REPORTADA";
          relleno.sostenida = {
            anotadaEn: piso.en,
            anotadaPor: piso.por,
            medidaEn: c.capturadoEn,
            medidas,
          };
        }
      }
    }
    return relleno;
  });

  // Una lectura que una posterior de la misma publicacion desmiente no
  // se cree. Si un video tenia 147.400 vistas el 30/10 no puede tener
  // 22.900 el 31/10: las cifras solo suben. En produccion Apify devolvio
  // asi, dias sueltos, cifras infladas de un TikTok entre lecturas
  // normales —los comentarios seguian una sola serie continua, era el
  // mismo video— y la curva dibujaba picos de un dia que no existieron.
  // Se recorre hacia atras y cada cifra se topa con la menor que se leyo
  // despues; la ultima lectura no cambia nunca, asi que los totales de
  // hoy son los mismos.
  const minimoPosterior = new Map<string, Cifras>();
  for (let i = rellenas.length - 1; i >= 0; i--) {
    const c = rellenas[i];
    const minimo = minimoPosterior.get(c.entregaId) ?? {};
    for (const clave of CIFRAS_DE_CAPTURA) {
      const valor = c[clave];
      if (typeof valor !== "number") continue;
      const tope = minimo[clave];
      if (tope !== undefined && valor > tope) {
        c[clave] = tope;
      } else {
        minimo[clave] = valor;
      }
    }
    minimoPosterior.set(c.entregaId, minimo);
  }
  return rellenas;
}

/**
 * Las piezas de la vista elegida, con lo medido y lo anotado fundidos.
 *
 * `cifrasLocales` es lo que el navegador acaba de anotar y el servidor
 * aun no ha devuelto; el informe no lo usa.
 */
/**
 * De donde salen las cifras de una fila. Las fechas se comparan como
 * texto: todas llegan en ISO de `toISOString()`, que ordena igual.
 */
export function fuenteDe(
  c: CapturaMetrica | undefined,
  pub: Pick<Publicacion, "lecturaFallidaEn" | "motivoLecturaFallida"> | null,
  recienAnotada: boolean
): FuenteDeCifras {
  if (recienAnotada) return { tipo: "MANO", en: null, por: null, apifyMenor: null };
  const fallidaEn = pub?.lecturaFallidaEn ?? null;
  if (fallidaEn && (!c || fallidaEn > c.capturadoEn)) {
    return {
      tipo: "SIN_ACTUALIZAR",
      fallidaEn,
      motivo: pub?.motivoLecturaFallida ?? null,
      ultimaEn: c?.capturadoEn ?? null,
    };
  }
  if (!c) return { tipo: "SIN_CIFRAS" };
  // Antes que el origen: una lectura sostenida ya viene marcada REPORTADA.
  if (c.sostenida) {
    return {
      tipo: "MANO",
      en: c.sostenida.anotadaEn,
      por: c.sostenida.anotadaPor,
      apifyMenor: { en: c.sostenida.medidaEn, medidas: c.sostenida.medidas },
    };
  }
  if (c.origen === "REPORTADA") {
    return { tipo: "MANO", en: c.capturadoEn, por: c.reportadaPor ?? null, apifyMenor: null };
  }
  return { tipo: "APIFY", en: c.capturadoEn };
}

export function fundirPiezas(
  capturas: CapturaMetrica[],
  publicaciones: Publicacion[],
  entra: (esExtra: boolean) => boolean,
  cifrasLocales: Record<string, CifrasAMano> = {},
): { capturasDeLaVista: CapturaMetrica[]; actuales: Pieza[] } {
  const extraPorEntrega = new Map(
    publicaciones.map((pub) => [pub.entregaId, pub.esExtra])
  );
  // Con los huecos rellenos antes de nada: la ultima captura de cada
  // publicacion y la curva de Evolucion salen de aqui.
  const capturasDeLaVista = rellenarCapturas(capturas).filter((c) =>
    entra(extraPorEntrega.get(c.entregaId) ?? false)
  );

  const ultimaPorEntrega = new Map<string, CapturaMetrica>();
  for (const c of capturasDeLaVista) {
    const previa = ultimaPorEntrega.get(c.entregaId);
    if (!previa || c.capturadoEn > previa.capturadoEn) {
      ultimaPorEntrega.set(c.entregaId, c);
    }
  }

  // Una fila por publicacion registrada, no por captura: una entrega
  // de hoy todavia no tiene medicion y aun asi tiene que poder
  // anotarse. Lo medido y lo escrito a mano se funden aqui, antes de
  // sumar nada, para que las tarjetas, los totales por red, el aporte
  // por influencer y las filas de abajo salgan del mismo sitio y no
  // puedan discrepar.
  const actuales: Pieza[] = [];
  const vistos = new Set<string>();
  for (const pub of publicaciones) {
    if (!entra(pub.esExtra)) continue;
    const local = cifrasLocales[pub.entregaId];
    const alcance = local ? local.alcance : pub.alcance;
    const compartidosAMano = local
      ? local.compartidosReportados
      : pub.compartidosReportados;
    const reposteosAMano = local
      ? local.reposteosReportados
      : pub.reposteosReportados;
    const c = ultimaPorEntrega.get(pub.entregaId);
    vistos.add(pub.entregaId);
    // Una historia no se repostea: lo que se hace con ella es
    // compartirla, que ya tiene su casilla. Se decide aqui, donde se
    // funden las cifras, para que la pantalla, el portal y el informe
    // no puedan discrepar.
    const admiteReposteos = pub.admiteReposteos && !pub.esEfimero;
    actuales.push({
      entregaId: pub.entregaId,
      influencer: pub.influencer,
      plataforma: pub.plataforma,
      username: pub.username,
      url: pub.url,
      formato: pub.formato,
      admiteAlcance: pub.admiteAlcance,
      esEfimero: pub.esEfimero,
      admiteReposteos,
      esExtra: pub.esExtra,
      // Lo recien anotado es una captura REPORTADA aunque el servidor
      // todavia no la haya devuelto.
      origen:
        local &&
        (local.vistas !== undefined ||
          local.interacciones !== undefined ||
          local.meGusta !== undefined ||
          local.comentarios !== undefined)
          ? "REPORTADA"
          : (c?.origen ?? "MEDIDA"),
      // Lo que se acaba de anotar manda sobre la ultima captura: la
      // captura nueva ya esta en la base, pero el servidor no repinta
      // de forma fiable en produccion.
      vistas: local?.vistas !== undefined ? local.vistas : (c?.vistas ?? null),
      meGusta: local?.meGusta !== undefined ? local.meGusta : (c?.meGusta ?? null),
      comentarios:
        local?.comentarios !== undefined ? local.comentarios : (c?.comentarios ?? null),
      interacciones:
        local?.interacciones !== undefined
          ? local.interacciones
          : (c?.interacciones ?? null),
      guardados: c?.guardados ?? null,
      // Lo escrito a mano manda sobre lo medido: alguien miro el panel
      // del creador —la unica fuente donde Instagram publica estas dos
      // cifras— y corrigio lo que habia.
      compartidos: compartidosAMano ?? c?.compartidos ?? null,
      reposteos: admiteReposteos
        ? (reposteosAMano ?? c?.reposteos ?? null)
        : null,
      alcance,
      aMano: {
        compartidos: compartidosAMano !== null,
        reposteos: admiteReposteos && reposteosAMano !== null,
      },
      fuente: fuenteDe(
        c,
        pub,
        Boolean(
          local &&
            (local.vistas !== undefined ||
              local.interacciones !== undefined ||
              local.meGusta !== undefined ||
              local.comentarios !== undefined)
        )
      ),
    });
  }
  // Una medicion de una entrega que no llego en la lista no deberia
  // existir, pero perderla en silencio seria peor que pintarla.
  for (const c of ultimaPorEntrega.values()) {
    if (vistos.has(c.entregaId)) continue;
    actuales.push({
      entregaId: c.entregaId,
      influencer: c.influencer,
      plataforma: c.plataforma,
      username: c.username,
      url: c.url ?? null,
      formato: c.formato ?? null,
      admiteAlcance: redAdmiteAlcance(c.plataforma),
      esEfimero: false,
      admiteReposteos: c.plataforma.toLowerCase() === "instagram",
      esExtra: false,
      origen: c.origen,
      vistas: c.vistas,
      meGusta: c.meGusta,
      comentarios: c.comentarios,
      interacciones: c.interacciones ?? null,
      guardados: c.guardados,
      compartidos: c.compartidos,
      reposteos:
        c.plataforma.toLowerCase() === "instagram" ? (c.reposteos ?? null) : null,
      alcance: null,
      aMano: { compartidos: false, reposteos: false },
      fuente: fuenteDe(c, null, false),
    });
  }

  return { capturasDeLaVista, actuales };
}

/**
 * Engagement sobre el alcance de un conjunto de piezas.
 */
export function engagementSobreAlcance(actuales: Pieza[]): {
  engagement: number | null;
  piezasConAlcance: number;
} {
  let alcanceTotal = 0;
  let interaccionesDelAlcance = 0;
  let piezasConAlcance = 0;
  for (const c of actuales) {
    const vieron = c.alcance ?? c.vistas;
    if (vieron === null || vieron <= 0) continue;
    alcanceTotal += vieron;
    interaccionesDelAlcance += interaccionesDe(c);
    piezasConAlcance += 1;
  }
  const engagement =
    alcanceTotal > 0 ? (interaccionesDelAlcance / alcanceTotal) * 100 : null;

  return { engagement, piezasConAlcance };
}
