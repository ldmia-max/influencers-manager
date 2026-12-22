"use client";

import { useEffect, useMemo, useState } from "react";
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";
import {
  AlertTriangle,
  Eye,
  Heart,
  Loader2,
  MessageCircle,
  Pencil,
  RefreshCw,
  Repeat2,
  Share2,
  Target,
  TrendingUp,
  Users,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatCompactNumber, formatNumber } from "@/lib/format";
import { apiPatch, apiPost } from "@/services/api";
import { Barra, LeyendaDeBarras } from "./prevision-campana";
import {
  VISUALIZACIONES_POR_SEGUIDOR,
  nombreDelAlcanceEn,
} from "@/lib/campaign-utils";
import { ZONA_AGENCIA } from "@/lib/fechas-agencia";
import { registrarCifras } from "@/services/entregas";
import {
  engagementSobreAlcance,
  fundirPiezas,
  type CapturaMetrica,
  type CifrasAMano,
  type FuenteDeCifras,
  type Pieza,
  type Publicacion,
  meGustaDe,
} from "@/lib/impacto";

// Los tipos viven en @/lib/impacto, que tambien usa el informe; se
// reexportan para no cambiar a quien ya los importaba de aqui.
export type { CapturaMetrica, Publicacion };

interface Props {
  campaignId: string;
  capturas: CapturaMetrica[];
  /** Una por entrega registrada, haya sido medida o no. */
  publicaciones?: Publicacion[];
  /**
   * El portal del cliente solo mira: no refresca ni gasta crédito.
   * Para saber de cuándo son las cifras tiene la fecha de última
   * actualización, que se pinta siempre.
   */
  puedeRefrescar?: boolean;
  /**
   * Cerrada la campana sus cifras son historia comercial: lo que se le
   * entrego al cliente, y no se reescribe.
   */
  puedeEditarCifras?: boolean;
  /**
   * Seguidores sumados de los creadores contratados. De aqui sale el
   * estimado de visualizaciones, que es el 25%.
   *
   * Opcional: sin el, la barra no se pinta. Una campana sin seguidores
   * daria un estimado de cero y una barra que no diria nada.
   */
  seguidores?: number;
  /**
   * Si cada fila dice de donde salen sus cifras: Apify, a mano o sin
   * actualizar. Solo en la ficha de la agencia; al cliente no le dice
   * nada y el motivo de un fallo de lectura no es asunto suyo.
   */
  mostrarFuente?: boolean;
}

/**
 * General primero y por defecto: es lo que de verdad vio la gente, y
 * quien abre Impacto viene a eso. Campana y Extra estan detras para
 * separar lo contratado de lo que el creador regalo.
 */
const VISTAS = [
  {
    clave: "general" as const,
    nombre: "General",
    explica: "Todo junto: lo contratado y lo extra",
  },
  {
    clave: "campana" as const,
    nombre: "Campaña",
    explica: "Solo el contenido contratado",
  },
  {
    clave: "extra" as const,
    nombre: "Extra",
    explica: "Solo lo que el creador publicó por su cuenta",
  },
];

/**
 * El engagement, escrito como se lee en voz alta.
 *
 * Un decimal solo cuando aporta: "5 %" y no "5,0 %", pero "0,8 %" y no
 * "1 %", que redondeando a entero perderia justo donde la cifra es
 * pequena y la diferencia importa.
 */
function porcentajeLegible(valor: number): string {
  const uno = Math.round(valor * 10) / 10;
  const texto = Number.isInteger(uno)
    ? String(uno)
    : uno.toFixed(1).replace(".", ",");
  return `${texto} %`;
}

const SERIES = [
  { clave: "vistas" as const, nombre: "Vistas", color: "#7c3aed", icono: Eye },
  { clave: "meGusta" as const, nombre: "Me gusta", color: "#ec4899", icono: Heart },
  { clave: "comentarios" as const, nombre: "Comentarios", color: "#0ea5e9", icono: MessageCircle },
  { clave: "compartidos" as const, nombre: "Compartidos", color: "#22c55e", icono: Share2 },
  { clave: "reposteos" as const, nombre: "Reposteos", color: "#f97316", icono: Repeat2 },
];

/** Las cifras con grafica de evolucion, en el orden de sus botones. */
const EN_EVOLUCION: (typeof SERIES)[number]["clave"][] = [
  "vistas",
  "meGusta",
  "comentarios",
];

type ClaveDeCifra = (typeof SERIES)[number]["clave"];

/**
 * El valor de una cifra en una publicacion, tal como lo muestra su
 * columna en la tabla.
 *
 * El unico caso que no es leer el campo es «Me gusta»: una historia o un
 * directo no tienen me gusta, tienen un unico numero de interacciones
 * —respuestas y reacciones juntas, lo que su autor ve en su panel—, y la
 * tabla lo pone en esa columna. La tarjeta de arriba, la curva y los
 * totales de cada influencer y de cada red leen de aqui, para que todos
 * sumen exactamente lo que se ve en la columna.
 */
function cifraDe(
  c: {
    vistas?: number | null;
    meGusta?: number | null;
    comentarios?: number | null;
    compartidos?: number | null;
    reposteos?: number | null;
    interacciones?: number | null;
  },
  clave: ClaveDeCifra,
): number | null {
  if (clave === "meGusta") return meGustaDe(c);
  return c[clave] ?? null;
}

/**
 * Los totales de un grupo de publicaciones —un influencer, una de sus
 * cuentas o una red entera— y cuantas publicaciones aportan cada uno.
 * El "con" es lo que distingue un cero medido de una red que no da ese
 * dato: con cero publicaciones que lo aporten se pinta una raya.
 */
interface SumaDeCifras {
  publicaciones: number;
  reportadas: number;
  vistas: number;
  conVistas: number;
  meGusta: number;
  conMeGusta: number;
  comentarios: number;
  conComentarios: number;
  compartidos: number;
  conCompartidos: number;
  reposteos: number;
  conReposteos: number;
  alcance: number;
  conAlcance: number;
}

function sumaVacia(): SumaDeCifras {
  return {
    publicaciones: 0,
    reportadas: 0,
    vistas: 0,
    conVistas: 0,
    meGusta: 0,
    conMeGusta: 0,
    comentarios: 0,
    conComentarios: 0,
    compartidos: 0,
    conCompartidos: 0,
    reposteos: 0,
    conReposteos: 0,
    alcance: 0,
    conAlcance: 0,
  };
}

function sumarCifras(suma: SumaDeCifras, c: Pieza) {
  suma.publicaciones += 1;
  if (c.origen === "REPORTADA") suma.reportadas += 1;
  const anadir = (
    valor: number | null | undefined,
    clave: "vistas" | "meGusta" | "comentarios" | "compartidos" | "reposteos" | "alcance",
    con: "conVistas" | "conMeGusta" | "conComentarios" | "conCompartidos" | "conReposteos" | "conAlcance",
  ) => {
    if (valor == null) return;
    suma[clave] += valor;
    suma[con] += 1;
  };
  anadir(c.vistas, "vistas", "conVistas");
  anadir(cifraDe(c, "meGusta"), "meGusta", "conMeGusta");
  anadir(c.comentarios, "comentarios", "conComentarios");
  anadir(c.compartidos, "compartidos", "conCompartidos");
  anadir(c.reposteos, "reposteos", "conReposteos");
  anadir(c.alcance, "alcance", "conAlcance");
}

/**
 * Una cifra agregada, o una raya cuando ninguna de las publicaciones que
 * la componen la publica.
 *
 * `cuantasLaDan` es el numero de publicaciones del grupo que traen ese
 * dato. Si es cero no se ha medido un cero: es que esa red no lo da para
 * ese tipo de contenido —un carrusel de Instagram no tiene vistas—, y
 * escribir 0 seria afirmar que nadie lo vio. La misma regla que ya usan
 * las tarjetas de arriba con `disponible`.
 */
function Cifra({
  valor,
  cuantasLaDan,
  titulo,
}: {
  valor: number;
  cuantasLaDan: number;
  titulo: string;
}) {
  if (cuantasLaDan === 0) {
    return (
      <span className="text-gray-400" title={titulo}>
        —
      </span>
    );
  }
  return <>{formatNumber(valor)}</>;
}

/**
 * Las cifras sumadas de un influencer o de una red, una por cada columna
 * de la tabla y en su mismo orden. Cada una es la suma de su columna,
 * asi que se pueden comprobar a mano.
 */
function CifrasDelGrupo({
  suma,
  conAlcance,
  className = "",
}: {
  suma: SumaDeCifras;
  conAlcance: boolean;
  className?: string;
}) {
  const cifras = [
    {
      nombre: "Vistas",
      icono: <Eye className="h-3.5 w-3.5 text-violet-600" />,
      valor: suma.vistas,
      con: suma.conVistas,
      falta: "Esta red no publica el número de vistas para este tipo de contenido",
    },
    {
      nombre: "Me gusta (en historias y directos, sus interacciones)",
      icono: <Heart className="h-3.5 w-3.5 text-pink-600" />,
      valor: suma.meGusta,
      con: suma.conMeGusta,
      falta: "Ninguna de estas publicaciones tiene me gusta",
    },
    {
      nombre: "Comentarios",
      icono: <MessageCircle className="h-3.5 w-3.5 text-sky-600" />,
      valor: suma.comentarios,
      con: suma.conComentarios,
      falta: "Esta red no publica el número de comentarios para este contenido",
    },
    {
      nombre: "Compartidos",
      icono: <Share2 className="h-3.5 w-3.5 text-green-600" />,
      valor: suma.compartidos,
      con: suma.conCompartidos,
      falta: "Ninguna de estas publicaciones tiene compartidos",
    },
    {
      nombre: "Reposteos",
      icono: <Repeat2 className="h-3.5 w-3.5 text-orange-500" />,
      valor: suma.reposteos,
      con: suma.conReposteos,
      falta: "Ninguna de estas publicaciones tiene reposteos",
    },
    ...(conAlcance
      ? [
          {
            nombre: "Alcance",
            icono: <Users className="h-3.5 w-3.5 text-gray-600" />,
            valor: suma.alcance,
            con: suma.conAlcance,
            falta: "Nadie ha anotado el alcance de estas publicaciones",
          },
        ]
      : []),
  ];
  return (
    <span className={`flex flex-wrap gap-x-4 gap-y-1 ${className}`}>
      {cifras.map((c) => (
        <span key={c.nombre} className="flex items-center gap-1" title={c.nombre}>
          {c.icono}
          <span className="font-semibold text-gray-900">
            <Cifra valor={c.valor} cuantasLaDan={c.con} titulo={c.falta} />
          </span>
        </span>
      ))}
    </span>
  );
}

function dia(iso: string): string {
  return iso.slice(0, 10);
}

export function MetricasCampana({
  campaignId,
  capturas,
  publicaciones = [],
  puedeRefrescar = false,
  puedeEditarCifras = false,
  seguidores = 0,
  mostrarFuente = false,
}: Props) {
  const [refrescando, setRefrescando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultadoRefresco, setResultadoRefresco] =
    useState<ResultadoRefresco | null>(null);

  // El resultado del ultimo «Actualizar» sobrevive a la recarga en
  // sessionStorage: la pagina se recarga entera para repintar las cifras,
  // y sin esto el aviso de lo que no se pudo leer se perderia con ella.
  // Se lee una sola vez y se borra, para que no reaparezca al volver.
  useEffect(() => {
    const clave = claveAvisoRefresco(campaignId);
    const guardado = sessionStorage.getItem(clave);
    if (!guardado) return;
    sessionStorage.removeItem(clave);
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- sessionStorage solo existe en el navegador
      setResultadoRefresco(JSON.parse(guardado) as ResultadoRefresco);
    } catch {
      // Un valor corrupto no merece un error en pantalla.
    }
  }, [campaignId]);
  /**
   * Lo que se acaba de anotar, dibujado por el propio componente.
   *
   * `router.refresh()` no repinta en la compilacion de produccion, asi
   * que esperar al servidor dejaria la tabla congelada hasta recargar.
   * Cuando el servidor vuelve a mandar la publicacion con esas cifras,
   * el valor de aqui y el de alli ya coinciden y no se duplica nada.
   */
  const [cifrasLocales, setCifrasLocales] = useState<Record<string, CifrasAMano>>({});
  const [editando, setEditando] = useState<Pieza | null>(null);
  /**
   * Que contenido se esta mirando.
   *
   * Lo contratado y lo que el creador publico de mas responden a
   * preguntas distintas —si la campana cumplio, y cuanto regalo el
   * creador— y sumarlos siempre las confunde. Tambien hace falta el
   * total, que es lo que de verdad vio la gente.
   */
  const [vista, setVista] = useState<"campana" | "extra" | "general">("general");
  /** Que cifra dibuja la grafica de Evolucion. */
  const [claveEvolucion, setClaveEvolucion] =
    useState<(typeof SERIES)[number]["clave"]>("vistas");
  const hayExtra = publicaciones.some((p) => p.esExtra);

  /**
   * Si la columna de alcance tiene algo que decir.
   *
   * En el portal del cliente no se puede escribir y no llegan cifras
   * anotadas, asi que seria una columna entera de rayas: ruido que
   * ademas insinua que falta un dato.
   */
  const hayAlcance =
    puedeEditarCifras || publicaciones.some((pub) => pub.alcance !== null);

  const datos = useMemo(() => {
    // Ultima captura de cada entrega. Sumar todas las capturas contaria
    // varias veces la misma publicacion: las metricas son acumuladas, no
    // incrementos.
    // Que publicaciones entran. Se filtra aqui, antes de cualquier
    // cuenta, para que las tarjetas, los totales por red, el aporte por
    // influencer, la evolucion y las filas hablen todas del mismo
    // conjunto y no puedan discrepar.
    const entra = (extra: boolean) =>
      vista === "general" ? true : vista === "extra" ? extra : !extra;
    const { capturasDeLaVista, actuales } = fundirPiezas(
      capturas,
      publicaciones,
      entra,
      cifrasLocales,
    );

    const totales = SERIES.map((s) => {
      // Si ninguna publicacion da el dato, no se muestra la tarjeta: un
      // cero se leeria como "nadie lo compartio", que es distinto de
      // "esta red no lo publica".
      const conDato = actuales.filter((c) => cifraDe(c, s.clave) !== null);
      return {
        ...s,
        valor: conDato.reduce((suma, c) => suma + (cifraDe(c, s.clave) ?? 0), 0),
        disponible: conDato.length > 0,
        cobertura: conDato.length,
      };
    });

    /**
     * Engagement sobre el alcance: de cuanta gente que vio la
     * publicacion salio una interaccion.
     *
     * El denominador es el alcance cuando la red lo da —Instagram y
     * TikTok,
     * y solo si alguien lo anoto— y las vistas cuando no: son las dos
     * maneras que tiene cada red de decir cuanta gente lo vio.
     *
     * Una pieza que no da ninguna de las dos queda fuera ENTERA, tambien
     * sus interacciones. Sumar los likes de un carrusel —que no publica
     * vistas— sobre el alcance de las demas inflaria el porcentaje con
     * un numerador que el denominador no cubre.
     */
    const { engagement, piezasConAlcance } = engagementSobreAlcance(actuales);

    /**
     * El alcance sumado: solo lo que alguien anoto a mano.
     *
     * No entra en SERIES porque no viene de las capturas —ningun scraper
     * lo lee, cada red se lo ensena solo al autor—, asi que no tiene
     * curva de evolucion. Y no cae a las vistas como el denominador del
     * engagement: aqui la casilla dice "alcance", y mezclarle vistas
     * seria sumar dos cosas distintas bajo un mismo nombre.
     */
    const conAlcance = actuales.filter((c) => c.alcance !== null);
    const alcance = {
      valor: conAlcance.reduce((suma, c) => suma + (c.alcance ?? 0), 0),
      cobertura: conAlcance.length,
    };

    // Evolucion: total de la campana por dia, con la ultima captura de
    // cada entrega hasta ese dia.
    const dias = [...new Set(capturasDeLaVista.map((c) => dia(c.capturadoEn)))].sort();
    const evolucion = dias.map((d) => {
      const hasta = new Map<string, CapturaMetrica>();
      for (const c of capturasDeLaVista) {
        if (dia(c.capturadoEn) > d) continue;
        const previa = hasta.get(c.entregaId);
        if (!previa || c.capturadoEn > previa.capturadoEn) hasta.set(c.entregaId, c);
      }
      const vivas = [...hasta.values()];
      const fila: Record<string, string | number> = { dia: d.slice(5) };
      for (const s of SERIES) {
        fila[s.nombre] = vivas.reduce((suma, c) => suma + (cifraDe(c, s.clave) ?? 0), 0);
      }
      return fila;
    });

    // Reparto por influencer, para ver quien aporta que.
    const porInfluencer = new Map<
      string,
      { nombre: string; vistas: number; interacciones: number; reportadas: number }
    >();
    for (const c of actuales) {
      const fila = porInfluencer.get(c.influencer) ?? {
        nombre: c.influencer,
        vistas: 0,
        interacciones: 0,
        reportadas: 0,
      };
      fila.vistas += c.vistas ?? 0;
      fila.interacciones +=
        (c.meGusta ?? 0) + (c.comentarios ?? 0) + (c.compartidos ?? 0);
      // El asterisco del nombre avisa de que parte de su cifra la dijo él.
      if (c.origen === "REPORTADA") fila.reportadas++;
      porInfluencer.set(c.influencer, fila);
    }

    // Detalle de cada influencer, abierto por plataforma. La misma
    // persona suele entregar en dos redes y sus numeros no son
    // comparables entre si —un Reel y un video de TikTok no se miden
    // igual—, asi que se suman para saber quien aporta mas, pero se
    // muestran separados para saber de donde sale ese aporte.
    //
    // Cada cifra se suma por separado y cada una cuadra con su columna
    // de la tabla: el corazon es la columna «Me gusta», no la suma de
    // todas las interacciones, que con el mismo icono se leia como si
    // fueran me gusta.
    const detalle = new Map<
      string,
      SumaDeCifras & {
        nombre: string;
        plataformas: Map<
          string,
          SumaDeCifras & {
            plataforma: string;
            username: string;
            /**
             * Una fila por publicacion. Es el nivel al que se pregunta
             * "¿cuantos comentarios tuvo ESTA?", y ademas hace cuadrable
             * el total de arriba: sumando esta lista se llega al mismo
             * numero, porque las dos salen de la misma ultima captura de
             * cada entrega.
             */
            piezas: Pieza[];
          }
        >;
      }
    >();
    // Y el total de cada red, sumando a todos los influencers.
    const plataformas = new Map<string, SumaDeCifras & { plataforma: string }>();

    for (const c of actuales) {
      const persona =
        detalle.get(c.influencer) ??
        { ...sumaVacia(), nombre: c.influencer, plataformas: new Map() };
      sumarCifras(persona, c);

      const cuenta =
        persona.plataformas.get(c.plataforma) ??
        { ...sumaVacia(), plataforma: c.plataforma, username: c.username, piezas: [] };
      cuenta.piezas.push(c);
      sumarCifras(cuenta, c);
      persona.plataformas.set(c.plataforma, cuenta);
      detalle.set(c.influencer, persona);

      const red =
        plataformas.get(c.plataforma) ?? { ...sumaVacia(), plataforma: c.plataforma };
      sumarCifras(red, c);
      plataformas.set(c.plataforma, red);
    }

    // Cuantas publicaciones traen cifras que dijo el creador en vez de
    // leerse de la plataforma. Van en el mismo total —son vistas reales—
    // pero se dice cuantas son: sin eso el cliente no puede distinguir un
    // dato verificado de una palabra.
    const reportadas = actuales.filter((c) => c.origen === "REPORTADA").length;

    return {
      totales,
      engagement,
      alcance,
      piezasConAlcance,
      evolucion,
      porInfluencer: [...porInfluencer.values()]
        .map((f) => ({ ...f, nombre: f.reportadas > 0 ? `${f.nombre} *` : f.nombre }))
        .sort((a, b) => b.vistas - a.vistas),
      // De mayor a menor aporte: la pregunta que se hace siempre ante
      // esta seccion es quien rindio mas.
      detalle: [...detalle.values()]
        .map((d) => ({
          ...d,
          plataformas: [...d.plataformas.values()].sort((a, b) => b.vistas - a.vistas),
        }))
        .sort((a, b) => b.vistas - a.vistas),
      plataformas: [...plataformas.values()].sort((a, b) => b.vistas - a.vistas),
      publicaciones: actuales.length,
      reportadas,
      // Cuando se midio por ultima vez. Sale de las capturas y no de
      // las piezas: una cifra escrita a mano no es una medicion.
      capturadoEn: capturasDeLaVista.length
        ? capturasDeLaVista.reduce(
            (m, c) => (c.capturadoEn > m ? c.capturadoEn : m),
            ""
          )
        : null,
    };
  }, [capturas, publicaciones, cifrasLocales, vista]);

  /**
   * El estimado de visualizaciones y lo que se lleva conseguido.
   *
   * El 0,25 es el mismo factor que usa el modelo hipotetico al final de
   * la pestana: se saca de aqui para que las dos barras digan lo mismo
   * y no se puedan desincronizar al tocar una.
   */
  const estimado = (() => {
    if (seguidores <= 0) return null;
    const previsto = seguidores * VISUALIZACIONES_POR_SEGUIDOR;
    const vistas = datos.totales.find((t) => t.clave === "vistas");
    // `disponible` en falso no es un cero medido: es que ninguna de las
    // publicaciones de esta campana da numero de vistas.
    const logrado = vistas?.disponible ? vistas.valor : null;
    return {
      previsto,
      logrado,
      escala: Math.max(previsto, logrado ?? 0, 1),
      veces: logrado === null || previsto <= 0 ? null : logrado / previsto,
    };
  })();

  /**
   * Las cifras que tienen grafica de evolucion: vistas, me gusta y
   * comentarios. Compartidos y reposteos se quedan en sus casillas; el
   * alcance ni siquiera tiene curva, porque no sale de las capturas.
   *
   * Solo las que alguna publicacion da: un boton que abre una linea
   * plana en cero diria "nadie", cuando lo que pasa es que la red no lo
   * publica.
   */
  const seriesDeEvolucion = datos.totales.filter(
    (t) => EN_EVOLUCION.includes(t.clave) && t.disponible
  );
  // Vistas primero; si la campana no tiene, la primera que haya.
  const serieEvolucion =
    seriesDeEvolucion.find((s) => s.clave === claveEvolucion) ??
    seriesDeEvolucion[0];

  const refrescar = async () => {
    setRefrescando(true);
    setError(null);
    try {
      const resultado = await apiPost<ResultadoRefresco>(
        `/api/campaigns/${campaignId}/metricas`,
        {}
      );
      sessionStorage.setItem(
        claveAvisoRefresco(campaignId),
        JSON.stringify({
          consultadas: resultado.consultadas,
          guardadas: resultado.guardadas,
          noLeidas: resultado.noLeidas ?? [],
        })
      );

      // Recarga entera y no `router.refresh()`: todo lo que hay debajo
      // —las tarjetas, el ranking, la curva y la tabla— sale del
      // servidor, y `router.refresh()` no repinta de forma fiable en la
      // compilación de producción. Pulsar Actualizar y no ver cambiar
      // nada es peor que esperar a que recargue.
      window.location.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudieron refrescar");
      setRefrescando(false);
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0">
        <div>
          <CardTitle className="flex items-center gap-2 text-base">
            <TrendingUp className="h-4 w-4" />
            Impacto del contenido
          </CardTitle>
          {/* Cuando se leyeron estas cifras, dicho entero y no en
              abreviado: quien mira un número necesita saber de cuándo
              es antes de decidir nada con él, y hasta ahora eso iba en
              gris claro al lado del título.

              La hora se fija a la zona de la agencia. Sin `timeZone`
              cada lado la escribía en la suya —el contenedor va en UTC
              y el navegador en Bogotá—, así que el servidor mandaba una
              hora, el navegador pintaba otra al hidratar y durante un
              instante se veía la equivocada. */}
          {datos.capturadoEn ? (
            <p className="mt-1 text-xs text-gray-600">
              {datos.publicaciones}{" "}
              {datos.publicaciones === 1 ? "publicación" : "publicaciones"} ·
              última actualización:{" "}
              <span className="font-medium text-gray-700">
                {new Date(datos.capturadoEn).toLocaleString("es-CO", {
                  day: "2-digit",
                  month: "short",
                  year: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                  timeZone: ZONA_AGENCIA,
                })}
              </span>
            </p>
          ) : (
            <p className="mt-1 text-xs text-gray-500">
              Todavía no se han leído cifras de estas publicaciones.
            </p>
          )}
        </div>
        {puedeRefrescar && (
          <Button size="sm" variant="outline" onClick={refrescar} disabled={refrescando}>
            {refrescando ? (
              <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="mr-2 h-3.5 w-3.5" />
            )}
            Actualizar
          </Button>
        )}
      </CardHeader>

      <CardContent className="space-y-6">
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {resultadoRefresco && (
          <AvisoRefresco
            resultado={resultadoRefresco}
            onCerrar={() => setResultadoRefresco(null)}
          />
        )}


        {/* Lo contratado y lo que el creador publico de mas responden a
            preguntas distintas —si la campana cumplio, y cuanto regalo
            el creador— y sumarlos siempre las confunde. El selector solo
            aparece cuando hay algo extra: sin ello, las tres vistas
            dirian lo mismo. */}
        {hayExtra && (
          <div className="inline-flex rounded-lg bg-gray-100 p-[3px] text-xs">
            {VISTAS.map((v) => (
              <button
                key={v.clave}
                type="button"
                onClick={() => setVista(v.clave)}
                className={`rounded-md px-3 py-1 font-medium transition-colors ${
                  vista === v.clave
                    ? "bg-marca text-white"
                    : "text-gray-600 hover:bg-accent/10"
                }`}
                title={v.explica}
              >
                {v.nombre}
              </button>
            ))}
          </div>
        )}

        {datos.publicaciones === 0 ? (
          <div className="py-8 text-center">
            <p className="text-sm text-gray-500">
              {vista === "extra"
                ? "No hay contenido extra registrado."
                : "Todavía no hay métricas de los contenidos entregados."}
            </p>
            <p className="mt-1 text-xs text-gray-400">
              {vista === "extra"
                ? "Es el que el creador publica por su cuenta, fuera del contrato; se marca al registrarlo."
                : "Se actualizan solas a diario durante el primer mes desde que se publica cada contenido."}
            </p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {/* El engagement abre la fila y ocupa dos altos: no es una
                  cifra mas, es la que relaciona a las otras dos —cuanta
                  gente lo vio y cuanta reacciono—, y en blanco se
                  distingue de los totales en bruto.

                  Solo en General. En Campaña o Extra compararia las
                  interacciones de un subconjunto con un alcance que no
                  es el suyo. */}
              {vista === "general" && datos.engagement !== null && (
                <div className="col-span-2 flex flex-col items-center justify-center rounded-2xl border-2 border-marca bg-white p-4 lg:col-span-1 lg:row-span-2">
                  <p className="text-5xl font-light tracking-tight text-marca">
                    {porcentajeLegible(datos.engagement)}
                  </p>
                  <p className="mt-2 text-sm text-marca">Engagement Alcance</p>
                  {datos.piezasConAlcance < datos.publicaciones && (
                    <p className="mt-1 text-[11px] text-gray-400">
                      de {datos.piezasConAlcance} de {datos.publicaciones}{" "}
                      publicaciones
                    </p>
                  )}
                </div>
              )}

              {datos.totales
                .filter((t) => t.disponible)
                .map((t) => (
                  <div key={t.clave} className="rounded-lg bg-marca p-3 text-white">
                    {/* El icono va en blanco y no en el color de su serie:
                        sobre el rosa, el violeta o el verde de las
                        graficas quedarian ilegibles. El color de cada
                        serie sigue estando donde hace falta, que es en
                        las graficas. */}
                    <div className="flex items-center gap-1.5 text-xs text-white/80">
                      <t.icono className="h-3.5 w-3.5" />
                      {t.nombre}
                    </div>
                    <p className="mt-1 text-xl font-semibold">
                      {formatNumber(t.valor)}
                    </p>
                    {t.cobertura < datos.publicaciones && (
                      <p className="text-[11px] text-white/70">
                        de {t.cobertura} de {datos.publicaciones} publicaciones
                      </p>
                    )}
                  </div>
                ))}

              {/* Sin ningun alcance anotado no se pinta: un 0 se leeria
                  como "no llego a nadie", y lo que pasa es que nadie lo
                  ha escrito todavia. */}
              {datos.alcance.cobertura > 0 && (
                <div className="rounded-lg bg-marca p-3 text-white">
                  <div className="flex items-center gap-1.5 text-xs text-white/80">
                    <Users className="h-3.5 w-3.5" />
                    Alcance
                  </div>
                  <p className="mt-1 text-xl font-semibold">
                    {formatNumber(datos.alcance.valor)}
                  </p>
                  {datos.alcance.cobertura < datos.publicaciones && (
                    <p className="text-[11px] text-white/70">
                      de {datos.alcance.cobertura} de {datos.publicaciones}{" "}
                      publicaciones
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* El progreso contra lo estimado.
                De las cuatro cifras del modelo hipotetico esta es la
                que de verdad se mide en todas las redes, asi que vive
                tambien aqui, pegada a los totales que la componen, y no
                solo al final de la pestana.

                Solo en General: el estimado sale de los seguidores
                contratados, que no se reparten entre lo de campana y lo
                extra. */}
            {vista === "general" && estimado !== null && (
              <div className="rounded-lg border border-gray-200 p-4">
                <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
                  <div>
                    <p className="text-sm font-semibold">Previsión</p>
                    <p className="text-xs text-gray-500">
                      Estimado: el 25% de los {formatNumber(seguidores)}{" "}
                      seguidores sumados de los creadores
                    </p>
                  </div>

                  {/* La misma leyenda del modelo hipotetico: son las
                      mismas dos barras y tienen que nombrarse igual. */}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                    <LeyendaDeBarras />
                  </div>

                  <span
                    className={`text-2xl font-bold tabular-nums ${
                      estimado.veces === null
                        ? "text-gray-300"
                        : estimado.veces >= 1
                          ? "text-marca"
                          : "text-gray-400"
                    }`}
                  >
                    {estimado.veces === null
                      ? "—"
                      : `${estimado.veces.toLocaleString("es-CO", {
                          minimumFractionDigits: 1,
                          maximumFractionDigits: 1,
                        })}x`}
                  </span>
                </div>

                <div className="mt-3 space-y-1.5">
                  {/* Lo conseguido arriba y el estimado debajo, como en
                      el modelo hipotetico: lo que se viene a mirar es lo
                      primero que se lee. */}
                  {estimado.logrado === null ? (
                    <div className="flex h-4 items-center text-xs text-gray-400">
                      Todavía no hay visualizaciones medidas
                    </div>
                  ) : (
                    <Barra
                      valor={estimado.logrado}
                      escala={estimado.escala}
                      className="bg-marca"
                    />
                  )}
                  <Barra
                    valor={estimado.previsto}
                    escala={estimado.escala}
                    className="bg-gray-300"
                    tenue
                  />
                </div>
              </div>
            )}

            {datos.reportadas > 0 && (
              <p className="rounded-lg border border-sky-200 bg-sky-50 p-3 text-xs text-sky-900">
                <strong>
                  {datos.reportadas === 1
                    ? "1 publicación"
                    : `${datos.reportadas} publicaciones`}
                </strong>{" "}
                {datos.reportadas === 1 ? "aporta" : "aportan"} cifras anotadas a
                mano, no leídas de la plataforma: historias o directos, cuyas
                vistas solo ve su autor, o publicaciones que Apify no pudo leer.
                Cuentan en los totales, pero no están verificadas.
              </p>
            )}

            {datos.totales.some((t) => !t.disponible) && (
              <p className="text-xs text-gray-400">
                {datos.totales
                  .filter((t) => !t.disponible)
                  .map((t) => t.nombre)
                  .join(" y ")}
                : ninguna de las redes de esta campaña publica ese dato.
              </p>
            )}

            {datos.evolucion.length > 1 && seriesDeEvolucion.length > 0 && (
              <div>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-medium text-gray-700">Evolución</p>
                  {/* Una grafica cada vez: en una sola, las vistas van
                      por millones y aplastaban contra el eje a los me
                      gusta y comentarios, que quedaban como una raya. */}
                  <div
                    role="group"
                    aria-label="Cifra de la evolución"
                    className="inline-flex rounded-lg bg-gray-100 p-[3px] text-xs"
                  >
                    {seriesDeEvolucion.map((s) => (
                      <button
                        key={s.clave}
                        type="button"
                        aria-pressed={serieEvolucion.clave === s.clave}
                        onClick={() => setClaveEvolucion(s.clave)}
                        className={`inline-flex items-center gap-1 rounded-md px-3 py-1 font-medium transition-colors ${
                          serieEvolucion.clave === s.clave
                            ? "bg-marca text-white"
                            : "text-gray-600 hover:bg-accent/10"
                        }`}
                      >
                        <s.icono className="h-3.5 w-3.5" />
                        {s.nombre}
                      </button>
                    ))}
                  </div>
                </div>
                <ResponsiveContainer width="100%" height={240}>
                  <LineChart data={datos.evolucion}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                    <XAxis dataKey="dia" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} tickFormatter={formatCompactNumber} />
                    <Tooltip formatter={(v) => formatNumber(Number(v ?? 0))} />
                    <Line
                      key={serieEvolucion.clave}
                      type="monotone"
                      dataKey={serieEvolucion.nombre}
                      stroke={serieEvolucion.color}
                      strokeWidth={2}
                      dot={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}

            {/* Totales de cada red. Van antes del reparto por persona
                porque responden a otra pregunta: no quien rindio mas,
                sino donde rindio la campana. */}
            {datos.plataformas.length > 0 && (
              <div>
                <p className="mb-2 text-sm font-medium text-gray-700">
                  Total por plataforma
                </p>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {datos.plataformas.map((r) => (
                    <div
                      key={r.plataforma}
                      className="rounded-lg border border-gray-200 p-3"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-medium text-gray-800">
                          {r.plataforma}
                        </span>
                        <span className="text-xs text-gray-500">
                          {r.publicaciones}{" "}
                          {r.publicaciones === 1 ? "publicación" : "publicaciones"}
                        </span>
                      </div>
                      <CifrasDelGrupo
                        suma={r}
                        conAlcance={hayAlcance}
                        className="mt-2 text-sm"
                      />
                      {r.reportadas > 0 && (
                        <p className="mt-1 text-[11px] text-sky-800">
                          {r.reportadas} con cifras reportadas por el creador
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Cada influencer, y de donde sale su aporte. La suma sirve
                para ordenarlos; el desglose, para saber que red le
                funciono, que es lo que decide la proxima campana. */}
            {datos.detalle.length > 0 && (
              <div>
                <p className="mb-2 text-sm font-medium text-gray-700">
                  Resultado por influencer
                </p>
                {mostrarFuente && <LeyendaFuentes />}
                <div className="space-y-2">
                  {datos.detalle.map((persona, i) => (
                    <div
                      key={persona.nombre}
                      className="rounded-lg border border-gray-200 p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="flex items-center gap-2">
                          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-marca text-[11px] font-semibold text-white">
                            {i + 1}
                          </span>
                          <span className="font-medium text-gray-900">
                            {persona.nombre}
                          </span>
                          <span className="text-xs text-gray-500">
                            {persona.publicaciones}{" "}
                            {persona.publicaciones === 1
                              ? "publicación"
                              : "publicaciones"}
                          </span>
                        </span>
                        <CifrasDelGrupo
                          suma={persona}
                          conAlcance={hayAlcance}
                          className="text-sm"
                        />
                      </div>

                      <div className="mt-2 space-y-1 border-t border-dashed border-gray-200 pt-2">
                        {/* El desglose por cuenta se quito: repetia la
                            red y el usuario encima de una tabla que ya
                            trae la red en su propia columna, publicacion
                            a publicacion. Las cifras de cada red siguen
                            en "Total por plataforma", mas arriba. */}

                        {/* Publicacion a publicacion, en tabla.
                            En lista, el enlace quedaba pegado al borde
                            izquierdo y sus cifras al derecho, y relacionar
                            los dos extremos de una fila a otra era el
                            trabajo del que leia. En columnas cada dato
                            cae bajo su titulo y el sombreado alterno
                            mantiene unida la fila. */}
                        {persona.plataformas.flatMap((c) => c.piezas).length > 0 && (
                          <div className="mt-3 overflow-x-auto border-t border-dashed border-gray-200 pt-2">
                            <table className="w-full min-w-[46rem] text-[11px]">
                              <thead>
                                <tr className="text-gray-500">
                                  <th className="px-2 py-1 text-left font-medium">Red</th>
                                  <th className="px-2 py-1 text-left font-medium">Formato</th>
                                  <th className="px-2 py-1 text-left font-medium">Publicación</th>
                                  <th className="px-2 py-1 text-right font-medium">Vistas</th>
                                  <th className="px-2 py-1 text-right font-medium">Coment.</th>
                                  <th className="px-2 py-1 text-right font-medium">Me gusta</th>
                                  <th className="px-2 py-1 text-right font-medium">Compart.</th>
                                  <th className="px-2 py-1 text-right font-medium">Repost.</th>
                                  {hayAlcance && (
                                    <th className="px-2 py-1 text-right font-medium">Alcance</th>
                                  )}
                                  {mostrarFuente && (
                                    <th className="px-2 py-1 text-left font-medium">Actualización</th>
                                  )}
                                  {puedeEditarCifras && <th className="w-8 px-2 py-1" />}
                                </tr>
                              </thead>
                              <tbody>
                                {persona.plataformas.flatMap((cuenta) =>
                                  cuenta.piezas.map((pieza) => (
                                    <tr
                                      key={pieza.entregaId}
                                      className="border-t border-gray-100 text-gray-600 odd:bg-marca/5"
                                    >
                                      <td className="px-2 py-1 whitespace-nowrap text-gray-500">
                                        {cuenta.plataforma}
                                      </td>
                                      <td className="px-2 py-1 whitespace-nowrap">
                                        <span className="rounded bg-gray-100 px-1.5 py-0.5 font-medium text-gray-600">
                                          {pieza.formato ?? cuenta.plataforma}
                                        </span>
                                      </td>
                                      <td className="max-w-[16rem] px-2 py-1">
                                        {pieza.url ? (
                                          <a
                                            href={pieza.url}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="block truncate text-violet-700 hover:underline"
                                          >
                                            {pieza.url.replace(/^https?:\/\/(www\.)?/, "")}
                                          </a>
                                        ) : (
                                          <span className="text-gray-400">sin enlace</span>
                                        )}
                                      </td>
                                      <td className="px-2 py-1 text-right tabular-nums">
                                        {pieza.vistas !== null ? formatNumber(pieza.vistas) : "—"}
                                      </td>
                                      <td className="px-2 py-1 text-right font-medium tabular-nums text-gray-800">
                                        {pieza.comentarios !== null
                                          ? formatNumber(pieza.comentarios)
                                          : "—"}
                                      </td>
                                      <td
                                        className="px-2 py-1 text-right tabular-nums"
                                        title={
                                          pieza.interacciones != null
                                            ? "Interacciones (respuestas y reacciones)"
                                            : "Me gusta"
                                        }
                                      >
                                        {pieza.interacciones != null
                                          ? formatNumber(pieza.interacciones)
                                          : pieza.meGusta !== null
                                            ? formatNumber(pieza.meGusta)
                                            : "—"}
                                      </td>
                                      <CeldaCifra
                                        valor={pieza.compartidos}
                                        aMano={pieza.aMano.compartidos}
                                      />
                                      <CeldaCifra
                                        valor={pieza.reposteos}
                                        aMano={pieza.aMano.reposteos}
                                        noAplica={!pieza.admiteReposteos}
                                        porQue={
                                          pieza.esEfimero
                                            ? "Una historia no se repostea"
                                            : `No se cuentan reposteos en ${pieza.plataforma}`
                                        }
                                      />
                                      {hayAlcance && (
                                        <CeldaAlcance
                                          pieza={pieza}
                                          editable={puedeEditarCifras}
                                          onEditar={() => setEditando(pieza)}
                                        />
                                      )}
                                      {mostrarFuente && (
                                        <td className="px-2 py-1">
                                          <EtiquetaFuente fuente={pieza.fuente} />
                                        </td>
                                      )}
                                      {puedeEditarCifras && (
                                        <td className="px-2 py-1 text-right">
                                          <button
                                            type="button"
                                            onClick={() => setEditando(pieza)}
                                            title={
                                              pieza.esEfimero
                                                ? "Editar vistas e interacciones"
                                                : pieza.admiteReposteos
                                                  ? "Editar vistas, me gusta, comentarios, compartidos, reposteos y alcance"
                                                  : "Editar vistas, me gusta, comentarios, compartidos y alcance"
                                            }
                                            className="rounded p-1 text-gray-400 hover:bg-accent/10 hover:text-gray-700"
                                          >
                                            <Pencil className="h-3 w-3" />
                                          </button>
                                        </td>
                                      )}
                                    </tr>
                                  ))
                                )}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {datos.porInfluencer.length > 0 && (
              <div>
                <p className="mb-2 text-sm font-medium text-gray-700">
                  Aporte por influencer
                  {datos.porInfluencer.some((f) => f.reportadas > 0) && (
                    <span className="ml-2 text-xs font-normal text-gray-500">
                      (* incluye cifras reportadas por el creador)
                    </span>
                  )}
                </p>
                <ResponsiveContainer width="100%" height={Math.max(160, datos.porInfluencer.length * 46)}>
                  <BarChart data={datos.porInfluencer} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                    <XAxis type="number" tick={{ fontSize: 11 }} tickFormatter={formatCompactNumber} />
                    <YAxis
                      type="category"
                      dataKey="nombre"
                      width={140}
                      tick={{ fontSize: 11 }}
                    />
                    <Tooltip formatter={(v) => formatNumber(Number(v ?? 0))} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="vistas" name="Vistas" fill="#7c3aed" radius={[0, 4, 4, 0]} />
                    <Bar
                      dataKey="interacciones"
                      name="Interacciones"
                      fill="#ec4899"
                      radius={[0, 4, 4, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </>
        )}
      </CardContent>

      <ModalCifras
        campaignId={campaignId}
        pieza={editando}
        onCerrar={() => setEditando(null)}
        onGuardado={(entregaId, cifras) =>
          setCifrasLocales((previas) => ({ ...previas, [entregaId]: cifras }))
        }
      />
    </Card>
  );
}

/**
 * Una cifra de la tabla, marcada cuando la escribio una persona.
 *
 * "NA" y la raya dicen cosas distintas: la raya es "no hay dato
 * todavia", NA es "en esta red no se cuenta". Pintar un cero en
 * cualquiera de los dos casos seria afirmar que nadie lo hizo.
 */
function CeldaCifra({
  valor,
  aMano,
  noAplica,
  porQue,
}: {
  valor: number | null;
  aMano: boolean;
  noAplica?: boolean;
  porQue?: string;
}) {
  if (noAplica) {
    return (
      <td className="px-2 py-1 text-right text-gray-300" title={porQue}>
        NA
      </td>
    );
  }
  return (
    <td
      className={`px-2 py-1 text-right tabular-nums ${aMano ? "text-sky-700" : ""}`}
      title={aMano ? "Anotado a mano" : undefined}
    >
      {valor !== null ? formatNumber(valor) : "—"}
    </td>
  );
}

/**
 * La casilla del alcance.
 *
 * Lo reportan Instagram y TikTok —alli se llama "Total espectadores"—,
 * y una historia ni eso: lo que su autor ve ahi
 * es un recuento de vistas, que se anota por otro camino. En el resto de
 * las filas se pinta una raya en vez de una casilla vacia, que invitaria
 * a escribir algo que no existe.
 */
function CeldaAlcance({
  pieza,
  editable,
  onEditar,
}: {
  pieza: Pieza;
  editable: boolean;
  onEditar: () => void;
}) {
  if (!pieza.admiteAlcance || pieza.esEfimero) {
    return (
      <td
        className="px-2 py-1 text-right text-gray-300"
        title={
          pieza.esEfimero
            ? "Una historia no reporta alcance"
            : "Esta red no reporta alcance"
        }
      >
        —
      </td>
    );
  }

  if (pieza.alcance === null && !editable) {
    return <td className="px-2 py-1 text-right text-gray-300">—</td>;
  }

  const contenido =
    pieza.alcance !== null ? (
      <span className="font-medium tabular-nums text-sky-700">
        {formatNumber(pieza.alcance)}
      </span>
    ) : (
      <span className="text-gray-400">Anotar</span>
    );

  return (
    <td className="px-2 py-1 text-right">
      {editable ? (
        <button
          type="button"
          onClick={onEditar}
          className="rounded border border-dashed border-gray-300 px-2 py-0.5 hover:border-gray-400 hover:bg-accent/10"
        >
          {contenido}
        </button>
      ) : (
        contenido
      )}
    </td>
  );
}

/**
 * Anotar lo que ningun scraper lee.
 *
 * Las cifras juntas en un modal y no sueltas en la tabla: se consultan
 * de una vez en el panel del creador, y escribirlas de una vez es una
 * sola visita.
 *
 * En una historia o un directo tambien se anotan las vistas y las
 * interacciones. Ahi no hay nada que medir —su autor es el unico que ve
 * esas cifras— y antes solo se podian escribir al registrar la pieza:
 * si al dia siguiente habia mas vistas, el informe al cliente se
 * quedaba con las primeras.
 *
 * Cada cambio anade una captura en vez de corregir la anterior, que es
 * como funciona todo el historico: una historia se ve durante horas, y
 * el dia uno y el dia tres son dos datos, no una rectificacion. Manda
 * la ultima, que es la que se pinta.
 */
function ModalCifras({
  campaignId,
  pieza,
  onCerrar,
  onGuardado,
}: {
  campaignId: string;
  pieza: Pieza | null;
  onCerrar: () => void;
  onGuardado: (entregaId: string, cifras: CifrasAMano) => void;
}) {
  const [alcance, setAlcance] = useState("");
  const [compartidos, setCompartidos] = useState("");
  const [reposteos, setReposteos] = useState("");
  const [vistas, setVistas] = useState("");
  const [interacciones, setInteracciones] = useState("");
  const [meGusta, setMeGusta] = useState("");
  const [comentarios, setComentarios] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [abiertaPara, setAbiertaPara] = useState<string | null>(null);

  // Al abrir con otra publicacion, las casillas parten de lo que esa
  // publicacion tiene ahora.
  if (pieza && abiertaPara !== pieza.entregaId) {
    setAbiertaPara(pieza.entregaId);
    setAlcance(pieza.alcance !== null ? String(pieza.alcance) : "");
    setCompartidos(pieza.compartidos !== null ? String(pieza.compartidos) : "");
    setReposteos(pieza.reposteos !== null ? String(pieza.reposteos) : "");
    setVistas(pieza.vistas !== null ? String(pieza.vistas) : "");
    setInteracciones(
      pieza.interacciones !== null ? String(pieza.interacciones) : ""
    );
    setMeGusta(pieza.meGusta !== null ? String(pieza.meGusta) : "");
    setComentarios(pieza.comentarios !== null ? String(pieza.comentarios) : "");
    setError(null);
  }

  const admiteAlcance = !!pieza && pieza.admiteAlcance && !pieza.esEfimero;
  const admiteReposteos = !!pieza && pieza.admiteReposteos;
  const nombreDelAlcance = nombreDelAlcanceEn(pieza?.plataforma);
  // Las cifras de la publicacion se anotan siempre: en una historia
  // porque nadie mas que su autor las ve, y en una con enlace porque
  // Apify no siempre consigue leerlas. Lo escrito entra como captura
  // REPORTADA y, si Apify vuelve a leer, su captura es mas nueva y manda.
  // Una historia trae un solo numero de interacciones; una con enlace,
  // me gusta y comentarios por separado.
  const esEfimero = !!pieza && pieza.esEfimero;

  // Vacio significa "sin dato", que es distinto de cero: borrar la
  // casilla retira la cifra en vez de afirmar que nadie lo compartio.
  const aNumero = (texto: string) => {
    const limpio = texto.trim();
    if (limpio === "") return null;
    const n = Number(limpio);
    return Number.isFinite(n) ? Math.round(n) : NaN;
  };

  const guardar = async () => {
    if (!pieza) return;
    const cuerpo = {
      ...(admiteAlcance ? { alcance: aNumero(alcance) } : {}),
      compartidos: aNumero(compartidos),
      ...(admiteReposteos ? { reposteos: aNumero(reposteos) } : {}),
    };

    // Las cifras de la publicacion van por otro camino: no corrigen la
    // captura anterior, anaden una. Vacio aqui no retira la cifra, la
    // deja como estaba: borrarla al anotar solo otra seria perder lo que
    // ya se sabia. Solo viaja lo que cambio y tiene valor.
    const deCaptura: Record<string, { nuevo: number | null; actual: number | null }> =
      esEfimero
        ? {
            vistas: { nuevo: aNumero(vistas), actual: pieza.vistas },
            interacciones: { nuevo: aNumero(interacciones), actual: pieza.interacciones },
          }
        : {
            vistas: { nuevo: aNumero(vistas), actual: pieza.vistas },
            meGusta: { nuevo: aNumero(meGusta), actual: pieza.meGusta },
            comentarios: { nuevo: aNumero(comentarios), actual: pieza.comentarios },
          };
    const cambios = Object.fromEntries(
      Object.entries(deCaptura)
        .filter(([, v]) => v.nuevo !== null && v.nuevo !== v.actual)
        .map(([k, v]) => [k, v.nuevo as number])
    );

    if (
      Object.values(cuerpo).some((v) => Number.isNaN(v)) ||
      Object.values(deCaptura).some((v) => Number.isNaN(v.nuevo))
    ) {
      setError("Escribe números enteros, o deja la casilla vacía.");
      return;
    }

    setGuardando(true);
    setError(null);
    try {
      const guardada = await apiPatch<{
        alcance: number | null;
        compartidosReportados: number | null;
        reposteosReportados: number | null;
      }>(`/api/campaigns/${campaignId}/entregas/${pieza.entregaId}/cifras`, cuerpo);

      let anotadas: Pick<
        CifrasAMano,
        "vistas" | "interacciones" | "meGusta" | "comentarios"
      > = {};
      if (Object.keys(cambios).length > 0) {
        const captura = await registrarCifras(campaignId, pieza.entregaId, cambios);
        // La captura responde con las cifras ya fundidas: las que no se
        // tocaron vienen arrastradas de la anterior.
        anotadas = esEfimero
          ? { vistas: captura.vistas, interacciones: captura.interacciones }
          : {
              vistas: captura.vistas,
              meGusta: captura.meGusta,
              comentarios: captura.comentarios,
            };
      }

      onGuardado(pieza.entregaId, {
        alcance: guardada.alcance,
        compartidosReportados: guardada.compartidosReportados,
        reposteosReportados: guardada.reposteosReportados,
        ...anotadas,
      });
      onCerrar();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudieron guardar las cifras");
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Dialog open={!!pieza} onOpenChange={(abierto) => !abierto && onCerrar()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Target className="h-5 w-5" />
            Cifras de la publicación
          </DialogTitle>
          <DialogDescription>
            {pieza?.formato ?? pieza?.plataforma} de {pieza?.influencer}.{" "}
            {esEfimero
              ? "Son las cifras que solo ve el creador en su panel."
              : "Las casillas traen lo que hay ahora; corrige o completa lo que Apify no pudo leer."}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* En una historia o un directo, estas dos son LAS cifras: no
              hay enlace que medir, solo lo que ve su autor en su panel. */}
          {pieza && (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="vistas">Vistas</Label>
                <Input
                  id="vistas"
                  inputMode="numeric"
                  value={vistas}
                  onChange={(e) => setVistas(e.target.value)}
                  placeholder={
                    esEfimero
                      ? "Las que muestra el panel del creador"
                      : "Las que muestra la publicación"
                  }
                />
              </div>
              {!esEfimero && (
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="me-gusta">Me gusta</Label>
                    <Input
                      id="me-gusta"
                      inputMode="numeric"
                      value={meGusta}
                      onChange={(e) => setMeGusta(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="comentarios">Comentarios</Label>
                    <Input
                      id="comentarios"
                      inputMode="numeric"
                      value={comentarios}
                      onChange={(e) => setComentarios(e.target.value)}
                    />
                  </div>
                </div>
              )}
              {esEfimero && (
              <div className="space-y-1.5">
                <Label htmlFor="interacciones">Interacciones</Label>
                <Input
                  id="interacciones"
                  inputMode="numeric"
                  value={interacciones}
                  onChange={(e) => setInteracciones(e.target.value)}
                  placeholder="Respuestas y reacciones, en un solo número"
                />
                <p className="text-xs text-gray-500">
                  Una historia no se desglosa: su autor ve respuestas y
                  reacciones en una sola cifra.
                </p>
              </div>
              )}
            </>
          )}
          {admiteAlcance && (
            <div className="space-y-1.5">
              <Label htmlFor="alcance">Alcance</Label>
              <Input
                id="alcance"
                inputMode="numeric"
                value={alcance}
                onChange={(e) => setAlcance(e.target.value)}
                placeholder="Cuántas cuentas distintas lo vieron"
              />
              {/* Cada red lo llama de otra manera, y quien copia la
                  cifra la está buscando en el panel del creador: sin
                  esto hay que adivinar qué fila es «alcance». */}
              {nombreDelAlcance && (
                <p className="text-xs text-gray-500">
                  En {pieza?.plataforma} aparece como{" "}
                  <strong>{nombreDelAlcance}</strong>.
                </p>
              )}
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="compartidos">Compartidos</Label>
            <Input
              id="compartidos"
              inputMode="numeric"
              value={compartidos}
              onChange={(e) => setCompartidos(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="reposteos">Reposteos</Label>
            <Input
              id="reposteos"
              inputMode="numeric"
              value={admiteReposteos ? reposteos : "NA"}
              onChange={(e) => setReposteos(e.target.value)}
              disabled={!admiteReposteos}
            />
            {!admiteReposteos && (
              <p className="text-xs text-gray-500">
                {pieza?.esEfimero
                  ? "Una historia no se repostea: lo que se hace con ella es compartirla."
                  : `No se cuentan reposteos en ${pieza?.plataforma}.`}
              </p>
            )}
          </div>
          <p className="text-xs text-gray-500">
            Deja vacíos compartidos o reposteos para retirar su cifra. Lo que
            escribas aquí manda sobre lo que mida el refresco automático.
          </p>
          <p className="text-xs text-gray-500">
            {esEfimero
              ? "Las vistas y las interacciones"
              : "Las vistas, me gusta y comentarios"}{" "}
            se guardan como una medición nueva, marcada como reportada a mano;
            no corrigen la anterior. Manda la última
            {esEfimero ? "" : ", así que si Apify vuelve a leer la publicación, su lectura sustituirá a lo que escribas"}
            . Si dejas una vacía, conserva el valor que ya tenía.
          </p>
          {error && <p className="text-sm text-red-600">{error}</p>}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onCerrar} disabled={guardando}>
            Cancelar
          </Button>
          <Button onClick={guardar} disabled={guardando}>
            {guardando && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Guardar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

interface ResultadoRefresco {
  consultadas: number;
  guardadas: number;
  noLeidas: { entregaId: string; influencer: string; url: string; motivo: string }[];
}

function claveAvisoRefresco(campaignId: string) {
  return `metricas-refresco:${campaignId}`;
}

/**
 * Lo que dejo el ultimo «Actualizar»: cuantas publicaciones se leyeron y,
 * sobre todo, cuales no y por que. Una publicacion que Apify no puede
 * abrir —restringida por edad, privada, borrada— conserva su ultima
 * cifra, y sin este aviso nada distinguia una cifra de hoy de una de
 * hace semanas.
 */
function AvisoRefresco({
  resultado,
  onCerrar,
}: {
  resultado: ResultadoRefresco;
  onCerrar: () => void;
}) {
  const { consultadas, guardadas, noLeidas } = resultado;
  const todas = noLeidas.length === 0;
  return (
    <div
      className={`relative rounded-lg border p-3 pr-9 text-sm ${
        todas
          ? "border-green-200 bg-green-50 text-green-800"
          : "border-amber-200 bg-amber-50 text-amber-900"
      }`}
    >
      <button
        type="button"
        title="Cerrar"
        className="absolute right-2 top-2 opacity-60 hover:opacity-100"
        onClick={onCerrar}
      >
        <X className="h-4 w-4" />
      </button>
      {todas ? (
        <p>
          Se actualizaron{" "}
          {consultadas === 1 ? "la publicación" : `las ${consultadas} publicaciones`}.
        </p>
      ) : (
        <>
          <p className="flex items-center gap-2 font-medium">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            Se actualizaron {guardadas} de {consultadas} publicaciones.{" "}
            {noLeidas.length === 1
              ? "Esta no se pudo leer:"
              : `Estas ${noLeidas.length} no se pudieron leer:`}
          </p>
          <ul className="mt-2 space-y-1">
            {noLeidas.map((n) => (
              <li key={n.entregaId} className="flex flex-wrap gap-x-2">
                <span className="font-medium">{n.influencer}</span>
                <a
                  href={n.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="break-all text-violet-700 hover:underline"
                >
                  {n.url.replace(/^https?:\/\/(www\.)?/, "")}
                </a>
                <span className="text-amber-800">— {n.motivo}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-amber-800">
            Sus cifras siguen siendo las últimas conocidas. Si hace falta
            ponerlas al día, anótalas a mano con el lápiz de su fila.
          </p>
        </>
      )}
    </div>
  );
}

function fechaCorta(iso: string): string {
  return new Date(iso).toLocaleDateString("es-CO", {
    day: "numeric",
    month: "short",
    timeZone: ZONA_AGENCIA,
  });
}

function fechaLarga(iso: string): string {
  return new Date(iso).toLocaleString("es-CO", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: ZONA_AGENCIA,
  });
}

const NOMBRE_CIFRA: Record<string, string> = {
  vistas: "vistas",
  meGusta: "me gusta",
  comentarios: "comentarios",
  compartidos: "compartidos",
  guardados: "guardados",
  reposteos: "reposteos",
  interacciones: "interacciones",
};

/**
 * Que significa cada color de la columna "Actualizacion". Va una sola
 * vez, encima de las tablas, y no en un tooltip: quien la necesita es
 * quien todavia no sabe que el color quiere decir algo.
 */
const FUENTES_EXPLICADAS = [
  {
    nombre: "Apify",
    clase: "bg-green-50 text-green-700",
    significa: "Las cifras las leyó Apify en la fecha indicada.",
  },
  {
    nombre: "A mano",
    clase: "bg-violet-50 text-violet-700",
    significa:
      "Las anotó alguien del equipo. Si después Apify lee menos, se conserva lo anotado hasta que Apify lo supere.",
  },
  {
    nombre: "Sin actualizar",
    clase: "bg-amber-50 text-amber-800",
    significa:
      "Apify no pudo leerla la última vez; debajo va el motivo. Se muestra la última cifra conocida.",
  },
  {
    nombre: "Sin cifras",
    clase: "bg-gray-100 text-gray-500",
    significa: "Nunca se ha leído ni anotado ninguna cifra.",
  },
] as const;

function LeyendaFuentes() {
  return (
    <div className="mb-3 rounded-lg border border-gray-200 bg-gray-50/60 p-3">
      <p className="mb-2 text-xs font-medium text-gray-600">
        Columna «Actualización»: de dónde vienen las cifras de cada publicación
      </p>
      <ul className="grid gap-x-6 gap-y-1.5 text-[11px] text-gray-600 sm:grid-cols-2">
        {FUENTES_EXPLICADAS.map((f) => (
          <li key={f.nombre} className="flex items-start gap-2">
            <span
              className={`mt-px inline-block shrink-0 whitespace-nowrap rounded px-1.5 py-0.5 font-medium ${f.clase}`}
            >
              {f.nombre}
            </span>
            <span>{f.significa}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * De donde salen las cifras de una fila y de cuando son.
 *
 * Antes solo un asterisco junto al influencer decia que alguna cifra
 * suya era anotada, sin decir cual ni de cuando, y una publicacion que
 * Apify ya no podia leer seguia mostrando su ultima cifra como si fuera
 * de hoy.
 */
function EtiquetaFuente({ fuente }: { fuente: FuenteDeCifras }) {
  const base = "inline-block whitespace-nowrap rounded px-1.5 py-0.5 font-medium";
  switch (fuente.tipo) {
    case "APIFY":
      return (
        <span
          className={`${base} bg-green-50 text-green-700`}
          title={`Leída por Apify el ${fechaLarga(fuente.en)}`}
        >
          Apify · {fechaCorta(fuente.en)}
        </span>
      );
    case "MANO": {
      const quien = fuente.por ? ` por ${fuente.por}` : "";
      const menor = fuente.apifyMenor;
      const leido = menor
        ? Object.entries(menor.medidas)
            .map(([clave, v]) => `${formatNumber(v ?? 0)} ${NOMBRE_CIFRA[clave] ?? clave}`)
            .join(", ")
        : "";
      return (
        <span className="inline-flex flex-col items-start gap-0.5">
          <span
            className={`${base} bg-violet-50 text-violet-700`}
            title={
              fuente.en
                ? `Anotada a mano el ${fechaLarga(fuente.en)}${quien}`
                : "Anotada a mano ahora"
            }
          >
            A mano · {fuente.en ? fechaCorta(fuente.en) : "ahora"}
          </span>
          {menor && (
            <span
              className="whitespace-nowrap text-[10px] text-gray-500"
              title={`Apify leyó el ${fechaLarga(menor.en)}: ${leido}. Es menos que lo anotado, así que se conserva lo anotado hasta que Apify lo supere.`}
            >
              Apify leyó menos el {fechaCorta(menor.en)}
            </span>
          )}
        </span>
      );
    }
    case "SIN_ACTUALIZAR":
      return (
        <span className="inline-flex max-w-[14rem] flex-col items-start gap-0.5">
          <span
            className={`${base} bg-amber-50 text-amber-800`}
            title={`Apify no pudo leerla el ${fechaLarga(fuente.fallidaEn)}${
              fuente.motivo ? `: ${fuente.motivo}` : ""
            }. ${
              fuente.ultimaEn
                ? `Se muestra la última cifra conocida, del ${fechaLarga(fuente.ultimaEn)}.`
                : "No hay ninguna cifra anterior."
            }`}
          >
            Sin actualizar · {fechaCorta(fuente.fallidaEn)}
          </span>
          {fuente.motivo && (
            <span className="max-w-full truncate text-[10px] text-amber-700" title={fuente.motivo}>
              {fuente.motivo}
            </span>
          )}
        </span>
      );
    case "SIN_CIFRAS":
      return <span className={`${base} bg-gray-100 text-gray-500`}>Sin cifras</span>;
  }
}
