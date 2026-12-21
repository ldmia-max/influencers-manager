import { auth } from "@/lib/auth";
import { getCampaignDetail } from "@/data-access/campaigns";
import { IdentidadInfluencer } from "@/components/campaigns/identidad-influencer";
import {
  DecidirInfluencer,
  DecidirFormato,
} from "@/components/campaigns/decidir-por-el-cliente";
import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Pencil,
  Building2,
  User,
  Calendar,
  DollarSign,
  Eye,
  Instagram,
} from "lucide-react";
import { formatNumber, formatCompactNumber, calculateReach, getReachPercentage } from "@/lib/format";
import { getCachedReachRanges } from "@/lib/cache";
import { getCachedServiceTypes } from "@/data-access/service-types";
import {
  CAMPAIGN_STATUS_LABELS,
  CAMPAIGN_STATUS_COLORS,
  PROFILE_STATUS_LABELS,
  PROFILE_STATUS_COLORS,
  calculateMarkupPrice,
  calcularTotalCampana,
  VISUALIZACIONES_POR_SEGUIDOR,
  redAdmiteAlcance,
  periodoLegible,
} from "@/lib/campaign-utils";
import { CampaignStatusActions } from "@/components/campaigns/campaign-status-actions";
import { ApprovalTokensCard } from "@/components/campaigns/approval-tokens-card";
import {
  exigePropiedadParaEscribir,
  puede,
  type Rol,
} from "@/lib/permissions";
import { EditarMargen } from "@/components/campaigns/editar-margen";
import { EditarPrecioFormato } from "@/components/campaigns/editar-precio-formato";
import {
  PrevisionCampana,
  type FilaPrevision,
} from "@/components/campaigns/prevision-campana";
import {
  BarraPresupuesto,
  colorDeTexto,
  porcentajeUsado,
} from "@/components/campaigns/barra-presupuesto";
import { EntregasCampana } from "@/components/campaigns/entregas-campana";
import { ReemplazarInfluencer } from "@/components/campaigns/reemplazar-influencer";
import { RetirarInfluencer } from "@/components/campaigns/retirar-influencer";
import { ORIGEN_LEGIBLE } from "@/lib/entregas";
import {
  MetricasCampana,
  type Publicacion,
} from "@/components/campaigns/metricas-campana";
import {
  CampaignTabs,
  type PestanaCampana,
} from "@/components/campaigns/campaign-tabs";
import { historicoDeCampana } from "@/data-access/metricas";
import { listarPagos } from "@/data-access/pagos";
import { PagosCampana } from "@/components/campaigns/pagos-campana";
import { InformeCampana } from "@/components/campaigns/informe-campana";
import { analisisGuardado, datosDelInforme } from "@/data-access/informes";
import { analisisPropuesto } from "@/lib/informe/calculos";
import { rellenarCapturas } from "@/lib/impacto";
import { gastoApifyDeCampana } from "@/data-access/consumo-apify";
import { GastoApifyCampana } from "@/components/campaigns/gasto-apify-campana";
import { getAllProfilesForEditor } from "@/data-access/profiles";

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function CampaignDetailPage({ params }: PageProps) {
  const session = await auth();
  const { id } = await params;

  if (!session?.user) {
    redirect("/login");
  }

  let campaign;
  try {
    campaign = await getCampaignDetail(id);
  } catch {
    notFound();
  }

  // El alcance lo decide la tabla de permisos, no el rol: hoy las
  // campanas son de todo el equipo, pero si manana se restringen basta
  // con cambiar la tabla y esta comprobacion sigue valiendo.
  const rol = session.user.role as Rol;
  const esAdmin = rol === "ADMIN";

  if (
    exigePropiedadParaEscribir(session.user.role as Rol, "campanas") &&
    campaign.createdById !== session.user.id
  ) {
    redirect("/campaigns");
  }

  const reachRanges = await getCachedReachRanges();

  // El importe lo calcula calcularTotalCampana, que es la unica que sabe
  // que los retirados no suman. Este bucle solo reune alcance, formatos y
  // demografia.
  const totales = calcularTotalCampana(campaign.profiles, campaign.markupPercentage);
  const totalCampaign = totales.conMargen;
  let totalReach = 0;
  let totalSeguidores = 0;
  const accountsProcessed = new Set<string>();
  const formatCounts = new Map<string, number>();
  const genderCounts = new Map<string, number>();
  const departmentCounts = new Map<string, number>();

  campaign.profiles.forEach((cp) => {
    // Un retirado ya no aporta alcance ni cuenta en la demografia: sigue
    // listado mas abajo, pero fuera de las cifras de la campana.
    if (cp.participacion !== "ACTIVO") return;

    // Contar géneros y departamentos
    if (cp.profile.gender) {
      const g = cp.profile.gender.displayName;
      genderCounts.set(g, (genderCounts.get(g) || 0) + 1);
    }
    if (cp.profile.department) {
      const d = cp.profile.department.name;
      departmentCounts.set(d, (departmentCounts.get(d) || 0) + 1);
    }

    cp.platforms.forEach((cpp) => {
      cpp.services.forEach((cs) => {
        // Contar formatos
        const fname = cs.esCombo
          ? "Combo"
          : cs.profileService!.serviceType.displayName;
        formatCounts.set(fname, (formatCounts.get(fname) || 0) + cs.quantity);
      });

      // Sumar alcance por cuenta (una vez por cuenta)
      if (!accountsProcessed.has(cpp.socialAccountId)) {
        accountsProcessed.add(cpp.socialAccountId);
        const followers = cpp.socialAccount.followers || 0;
        totalSeguidores += followers;
        const reach = calculateReach(followers, reachRanges);
        if (reach) totalReach += reach;
      }
    });
  });
  const budget = Number(campaign.budget);
  const isOverBudget = totalCampaign > budget;
  const porcentajeDelPresupuesto = porcentajeUsado(totalCampaign, budget);

  // Contar estados de perfiles
  // Historico de metricas para las graficas. Se aplana aqui: el
  // componente solo necesita saber de que influencer y plataforma es
  // cada captura, no toda la cadena de relaciones.
  // Lo gastado en Apify por la campana: solo administracion y mercadeo.
  const gastoApify = puede(rol, "consumoApify", "leer")
    ? await gastoApifyDeCampana(id)
    : null;

  const capturas = (await historicoDeCampana(id)).map((m) => {
    const cpp = m.entrega.campaignService.campaignProfilePlatform;
    return {
      capturadoEn: m.capturadoEn.toISOString(),
      origen: m.origen,
      reportadaPor: m.reportadaPor?.name ?? null,
      vistas: m.vistas,
      interacciones: m.interacciones,
      meGusta: m.meGusta,
      comentarios: m.comentarios,
      compartidos: m.compartidos,
      guardados: m.guardados,
      reposteos: m.reposteos,
      entregaId: m.entrega.id,
      url: m.entrega.url,
      formato: m.entrega.serviceType?.displayName ?? null,
      influencer: cpp.campaignProfile.profile.name,
      plataforma: cpp.socialAccount.platform.displayName,
      username: cpp.socialAccount.username,
    };
  });

  // Una entrada por entrega registrada, con las cifras que se escriben
  // a mano. Van aparte de las capturas porque una entrega de hoy aun no
  // tiene medicion y aun asi tiene que poder anotarse.
  const publicaciones: Publicacion[] = campaign.profiles.flatMap((cp) =>
    cp.platforms.flatMap((cpp) =>
      cpp.services.flatMap((cs) =>
        cs.entregas.map((e) => ({
          entregaId: e.id,
          influencer: cp.profile.name,
          plataforma:
            e.serviceType?.platform.displayName ??
            cpp.socialAccount.platform.displayName,
          username: cpp.socialAccount.username,
          url: e.url,
          // El formato senalado manda sobre el contratado, como en el
          // resto de reglas de entregas.
          formato:
            e.serviceType?.displayName ??
            (cs.esCombo
              ? "Combo"
              : (cs.profileService?.serviceType.displayName ?? null)),
          // Instagram y TikTok. La red de la pieza manda sobre la de la
          // cuenta contratada: lo publicado puede no estar en la red por
          // la que se contrató.
          admiteAlcance: redAdmiteAlcance(
            e.serviceType?.platform.name ?? cpp.socialAccount.platform.name
          ),
          // Los reposteos sí siguen siendo solo de Instagram. Ver el
          // comentario de actualizarCifrasDeEntrega.
          admiteReposteos:
            (
              e.serviceType?.platform.name ?? cpp.socialAccount.platform.name
            ).toLowerCase() === "instagram",
          esEfimero: e.serviceType
            ? e.serviceType.esEfimero
            : !cs.esCombo &&
              (cs.profileService?.serviceType.esEfimero ?? false),
          alcance: e.alcance,
          compartidosReportados: e.compartidosReportados,
          reposteosReportados: e.reposteosReportados,
          lecturaFallidaEn: e.lecturaFallidaEn?.toISOString() ?? null,
          motivoLecturaFallida: e.motivoLecturaFallida,
          esExtra: e.esExtra,
        }))
      )
    )
  );

  // El alcance conseguido: solo lo reportan Instagram y TikTok, y solo
  // lo que haya
  // anotado alguien. Null mientras no haya ni una cifra, para que la
  // barra diga "sin dato" en vez de un cero que se leeria como "no
  // llego a nadie".
  const conAlcance = publicaciones.filter((pub) => pub.alcance !== null);
  const alcanceMedido = conAlcance.length
    ? conAlcance.reduce((suma, pub) => suma + (pub.alcance ?? 0), 0)
    : null;

  // Lo conseguido hasta ahora, de la ultima captura de cada entrega --
  // la misma base de la que vive Impacto del contenido, para que las
  // dos secciones no puedan dar cifras distintas de lo mismo. Sumar
  // todas las capturas contaria varias veces la misma publicacion:
  // las metricas son acumuladas, no incrementos.
  // Con los huecos rellenos, como Impacto: una lectura vacia no borra
  // lo ya conseguido.
  const ultimaPorEntrega = new Map<string, (typeof capturas)[number]>();
  for (const c of rellenarCapturas(capturas)) {
    const previa = ultimaPorEntrega.get(c.entregaId);
    if (!previa || c.capturadoEn > previa.capturadoEn) {
      ultimaPorEntrega.set(c.entregaId, c);
    }
  }
  const medidas = [...ultimaPorEntrega.values()];
  // Null, no cero, cuando ninguna publicacion da la cifra: un cero
  // afirmaria que nadie la vio, que es otra cosa.
  const sumaMedida = (clave: "vistas" | "meGusta" | "comentarios") => {
    const conDato = medidas.filter((c) => c[clave] !== null);
    if (conDato.length === 0) return null;
    return conDato.reduce((suma, c) => suma + (c[clave] ?? 0), 0);
  };

  // La prevision: una cadena de factores fijos sobre los seguidores
  // contratados. El alcance solo lo reporta Instagram, pero el factor
  // se aplica sobre el total de visualizaciones, no sobre su parte.
  const previsionVisualizaciones =
    totalSeguidores * VISUALIZACIONES_POR_SEGUIDOR;
  const previsionAlcance = previsionVisualizaciones * 0.4;
  const previsionLikes = previsionAlcance * 0.03;
  const previsionComentarios = previsionLikes * 0.1;

  const filasPrevision: FilaPrevision[] = [
    {
      etiqueta: "Visualizaciones",
      prevision: previsionVisualizaciones,
      resultado: sumaMedida("vistas"),
    },
    {
      // Ningun scraper lo alcanza: solo lo ve el autor en su panel, asi
      // que llega a mano desde Impacto del contenido.
      etiqueta: "Alcance",
      prevision: previsionAlcance,
      resultado: alcanceMedido,
      nota: "Anótalo en Impacto del contenido: ninguna red lo publica",
    },
    {
      etiqueta: "Likes",
      prevision: previsionLikes,
      resultado: sumaMedida("meGusta"),
    },
    {
      etiqueta: "Comentarios",
      prevision: previsionComentarios,
      resultado: sumaMedida("comentarios"),
    },
  ];

  // Formatos que se pueden señalar al registrar una entrega, agrupados
  // por plataforma. Salen del catálogo, no del tarifario del influencer:
  // un combo se negocia fuera de él y puede incluir algo que ese creador
  // no vende suelto. Al venir de aquí, un formato nuevo creado en
  // Administración › Formatos aparece sin tocar código.
  const formatosPorPlataforma: Record<
    string,
    { id: string; displayName: string; esEfimero: boolean }[]
  > = {};
  for (const tipo of await getCachedServiceTypes()) {
    if (!tipo.isActive) continue;
    (formatosPorPlataforma[tipo.platformId] ??= []).push({
      id: tipo.id,
      displayName: tipo.displayName,
      esEfimero: tipo.esEfimero,
    });
  }

  // Datos del bloque de entregas. Se aplana aqui, en el servidor, para
  // que el componente cliente reciba justo lo que pinta y las fechas
  // viajen ya como texto.
  const perfilesEntregas = campaign.profiles
    // Quien espera aprobación todavía no tiene trabajo que entregar: se
    // añadió como propuesta y el cliente no la ha visto. Aparece en
    // Sustituciones, que es donde se resuelve, no aquí pidiendo enlaces
    // de un contenido que nadie ha encargado aún.
    .filter((cp) => cp.status !== "PENDING")
    .map((cp) => ({
    id: cp.id,
    nombre: cp.profile.name,
    participacion: cp.participacion,
    origenRetiro: cp.origenRetiro,
    motivoRetiro: cp.motivoRetiro,
    retiradoEn: cp.retiradoEn?.toISOString() ?? null,
    // Todas las redes del creador, no solo las contratadas aqui: puede
    // publicar una pieza en una cuenta suya que esta campana no compro,
    // y hasta ahora no habia donde registrarla.
    redesDelPerfil: cp.profile.socialAccounts.map((a) => ({
      platformId: a.platform.id,
      nombre: a.platform.displayName,
      formatos: formatosPorPlataforma[a.platform.id] ?? [],
    })),
    plataformas: cp.platforms.map((cpp) => ({
      id: cpp.id,
      platformId: cpp.socialAccount.platform.id,
      plataforma: cpp.socialAccount.platform.displayName,
      username: cpp.socialAccount.username,
      formatosDisponibles:
        formatosPorPlataforma[cpp.socialAccount.platform.id] ?? [],
      formatos: cpp.services.map((cs) => ({
        id: cs.id,
        quantity: cs.quantity,
        esCombo: cs.esCombo,
        comboDescripcion: cs.comboDescripcion,
        fechaLimite: cs.fechaLimite?.toISOString() ?? null,
        // Un combo agrupa formatos con enlace, asi que nunca es efimero.
        esEfimero: cs.esCombo
          ? false
          : cs.profileService?.serviceType.esEfimero ?? false,
        nombre: cs.esCombo
          ? "Combo"
          : cs.profileService?.serviceType.displayName ?? "Formato",
        // Con qué formato viene preseleccionado el selector. Un combo no
        // tiene ninguno: hay que señalarlo pieza a pieza.
        formatoContratadoId: cs.esCombo
          ? null
          : cs.profileService?.serviceType.id ?? null,
        entregas: cs.entregas.map((e) => ({
          id: e.id,
          url: e.url,
          // Lo que se publicó de verdad. En un combo es lo único que lo
          // dice; en un formato simple confirma lo contratado.
          formato: e.serviceType
            ? { nombre: e.serviceType.displayName, esEfimero: e.serviceType.esEfimero }
            : null,
          // La red de la publicación sale del formato señalado, no de la
          // cuenta contratada: son distintas cuando el creador publicó
          // la pieza en otra red suya.
          red:
            e.serviceType?.platform.displayName ??
            cpp.socialAccount.platform.displayName,
          platformId:
            e.serviceType?.platform.id ?? cpp.socialAccount.platform.id,
          esExtra: e.esExtra,
          entregadoEn: e.entregadoEn.toISOString(),
          publicadoEn: e.publicadoEn?.toISOString() ?? null,
          notas: e.notas,
          registradoPor: e.registradoPor,
          metricas: e.metricas.map((m) => ({
            ...m,
            capturadoEn: m.capturadoEn.toISOString(),
          })),
        })),
      })),
    })),
  }));

  // Influencers anadidos a la campana en marcha que esperan decision.
  const pendientesDeAprobacion = campaign.profiles
    .filter((cp) => cp.participacion === "ACTIVO" && cp.status === "PENDING")
    .map((cp) => ({ campaignProfileId: cp.id, nombre: cp.profile.name }));

  const idsEnCampana = new Set(campaign.profiles.map((cp) => cp.profile.id));

  // El catalogo para sustituir. Solo se carga con la campana en marcha:
  // en el resto de estados el bloque no se pinta y seria traer para nada
  // todos los perfiles con sus cuentas y tarifas.
  // Se puede anadir mientras la campana no haya salido hacia el cliente
  // o este ya en marcha. En Revision no: el cliente esta mirando
  // justamente esa lista. En Cerrada o Cancelada tampoco, que son
  // terminales.
  // Repreciar un formato: mientras la campana no haya terminado y el
  // creador siga contratado. Lo comprueba ademas el servidor; aqui solo
  // se decide si se pinta el lapiz.
  const puedeRepreciar =
    puede(rol, "campanas", "actualizar") &&
    campaign.status !== "COMPLETED" &&
    campaign.status !== "CANCELLED";

  // Decidir por el cliente: mientras la campana espera una respuesta
  // —Revision, o En proceso con un reemplazo pendiente—. Contabilidad
  // solo lee campanas, asi que no le salen los botones. El servidor lo
  // vuelve a comprobar todo.
  const puedeDecidirPorCliente =
    puede(rol, "campanas", "actualizar") &&
    (campaign.status === "REVIEW" || campaign.status === "ACTIVE");
  const pendientesPorDecidir = campaign.profiles.filter(
    (cp) => cp.status === "PENDING" && cp.participacion === "ACTIVO"
  ).length;

  const puedeAnadirInfluencers =
    campaign.status === "ACTIVE" ||
    campaign.status === "DRAFT" ||
    campaign.status === "PENDING";

  const catalogoParaSustituir = puedeAnadirInfluencers
    ? (await getAllProfilesForEditor()).filter((p) => !idsEnCampana.has(p.id))
    : [];

  // Las pestanas de entregas e impacto se ven siempre, pero registrar
  // contenido sigue siendo cosa de una campana en marcha: antes de
  // arrancar no hay trabajo encargado del que pegar un enlace.
  const enMarcha = campaign.status === "ACTIVE";

  // A quien hay que pagar en esta campana. Solo con la campana en
  // marcha: antes no hay trabajo encargado que pagar.
  // listarPagos ya filtra por ESTADOS_PAGABLES, asi que en una campana
  // que no ha arrancado devuelve vacio sin que haya que preguntarlo
  // aqui. La pestana se pinta igual y lo dice.
  const pagos = await listarPagos({ campaignId: id });

  const activos = campaign.profiles.filter((p) => p.participacion === "ACTIVO");
  const profileCounts = {
    total: activos.length,
    approved: activos.filter((p) => p.status === "APPROVED").length,
    rejected: activos.filter((p) => p.status === "REJECTED").length,
    pending: activos.filter((p) => p.status === "PENDING").length,
  };

  const getPlatformIcon = (platformName: string) => {
    switch (platformName.toLowerCase()) {
      case "instagram":
        return <Instagram className="h-4 w-4" />;
      case "tiktok":
        return (
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor">
            <path d="M19.59 6.69a4.83 4.83 0 01-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 01-5.2 1.74 2.89 2.89 0 012.31-4.64 2.93 2.93 0 01.88.13V9.4a6.84 6.84 0 00-1-.05A6.33 6.33 0 005 20.1a6.34 6.34 0 0010.86-4.43v-7a8.16 8.16 0 004.77 1.52v-3.4a4.85 4.85 0 01-1-.1z" />
          </svg>
        );
      default:
        return null;
    }
  };


  /* Las secciones de la ficha, repartidas en pestanas. Se arman aqui,
     en el servidor, de modo que cambiar de pestana no vuelve a consultar
     la base de datos: los paneles viajan ya renderizados.

     Las que no aplican no se anaden. Una campana que todavia no arranco
     no tiene nada que entregar ni que medir, y una pestana vacia invita
     a pulsarla para no encontrar nada. */
  const pestanas: PestanaCampana[] = [
    {
      valor: "general",
      etiqueta: "General",
      contenido: (
        <>
          {/* Contacto y fechas, cada uno en su tarjeta y lado a lado.
              El titulo arriba y los datos debajo, en una fila: son
              datos cortos que no merecen una linea cada uno, pero
              tampoco mezclarse con los de al lado. */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card>
              <CardContent className="space-y-3 py-4">
                <span className="flex items-center gap-2 font-semibold">
                  <User className="h-5 w-5" />
                  Contacto
                </span>
                <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
                  <span className="font-medium">
                    {campaign.clientContact.firstName}{" "}
                    {campaign.clientContact.lastName}
                  </span>
                  {campaign.clientContact.position && (
                    <span className="text-sm text-gray-500">
                      {campaign.clientContact.position}
                    </span>
                  )}
                  <span className="text-sm text-gray-500">
                    {campaign.clientContact.email}
                  </span>
                  {campaign.clientContact.phone && (
                    <span className="text-sm text-gray-500">
                      {campaign.clientContact.phone}
                    </span>
                  )}
                </div>
                {/* Los demas que tambien aprueban. Solo si hay mas de
                    uno: repetir al principal en una segunda linea no
                    aporta nada. */}
                {campaign.contacts.length > 1 && (
                  <div className="border-t pt-2">
                    <p className="text-xs text-gray-500">
                      También aprueban:{" "}
                      {campaign.contacts
                        .map((c) => c.clientContact)
                        .filter((c) => c.id !== campaign.clientContactId)
                        .map((c) => `${c.firstName} ${c.lastName}`)
                        .join(", ")}
                    </p>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardContent className="space-y-3 py-4">
                <span className="flex items-center gap-2 font-semibold">
                  <Calendar className="h-5 w-5" />
                  Fechas
                </span>
                <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
                  {/* El periodo va primero: es con lo que contabilidad
                      agrupa y paga, y no se deduce de las otras dos. */}
                  <span className="text-sm">
                    <span className="text-gray-500">Periodo: </span>
                    <span className="font-medium">
                      {periodoLegible(campaign.anio, campaign.mes)}
                    </span>
                  </span>
                  <span className="text-sm">
                    <span className="text-gray-500">Inicio: </span>
                    {campaign.startDate
                      ? new Date(campaign.startDate).toLocaleDateString("es-CO")
                      : "-"}
                  </span>
                  <span className="text-sm">
                    <span className="text-gray-500">Fin: </span>
                    {campaign.endDate
                      ? new Date(campaign.endDate).toLocaleDateString("es-CO")
                      : "-"}
                  </span>
                  <span className="text-sm">
                    <span className="text-gray-500">Creado: </span>
                    {new Date(campaign.createdAt).toLocaleDateString("es-CO")}
                  </span>
                  <span className="text-sm">
                    <span className="text-gray-500">Por: </span>
                    {campaign.createdBy.name}
                  </span>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Resumen economico: el titulo arriba y las cifras en una
              fila debajo, como contacto y fechas. */}
          <Card className={isOverBudget ? "border-red-300" : ""}>
            <CardContent className="space-y-3 py-4">
              <span className="flex items-center gap-2 font-semibold">
                <DollarSign className="h-5 w-5" />
                Resumen
              </span>

              <div className="flex flex-wrap items-center gap-x-8 gap-y-2">
                <div className="flex items-center gap-2">
                  <span className="text-sm text-gray-500">Presupuesto:</span>
                  <span className="font-bold">
                    ${formatNumber(budget.toString())}
                  </span>
                </div>

                {/* El lapiz va detras del porcentaje, no entre la
                    etiqueta y su valor: quien mira busca el margen, y
                    solo despues decide si lo cambia. */}
                <div className="flex items-center gap-2">
                  <span className="text-sm text-gray-500">Margen:</span>
                  <span className="font-medium">
                    {Math.round(campaign.markupPercentage * 1000) / 10}%
                  </span>
                  {esAdmin && (
                    <EditarMargen
                      campaignId={campaign.id}
                      markupActual={campaign.markupPercentage}
                      yaEnviadaAlCliente={campaign.status !== "DRAFT"}
                    />
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-sm text-gray-500">Total:</span>
                  <span
                    className={`font-bold ${
                      isOverBudget ? "text-red-600" : "text-green-600"
                    }`}
                  >
                    ${formatNumber(totalCampaign.toFixed(0))}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-sm text-gray-500">
                    {isOverBudget ? "Excedente:" : "Disponible:"}
                  </span>
                  <span
                    className={`font-bold ${
                      isOverBudget ? "text-red-600" : "text-blue-600"
                    }`}
                  >
                    ${formatNumber(Math.abs(budget - totalCampaign).toFixed(0))}
                  </span>
                </div>
              </div>

              {/* Cuanto del presupuesto se lleva gastado, la misma barra
                  que el asistente muestra mientras se arma la campana.
                  Las cifras dicen cuanto queda; la barra dice si eso es
                  mucho o poco sin tener que dividir de cabeza. */}
              {budget > 0 && (
                <div className="space-y-1 pt-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-gray-500">Uso del presupuesto</span>
                    <span
                      className={`font-medium ${colorDeTexto(porcentajeDelPresupuesto)}`}
                    >
                      {porcentajeDelPresupuesto.toFixed(0)}% usado
                    </span>
                  </div>
                  <BarraPresupuesto porcentaje={porcentajeDelPresupuesto} />
                </div>
              )}
            </CardContent>
          </Card>

          {/* Composicion de la campana, a lo ancho.
              Estos desgloses vivian dentro de Resumen, en una columna
              estrecha donde cada formato y cada departamento caia en su
              propia linea y la tarjeta crecia sin fin. En una franja
              horizontal se leen de un vistazo y Resumen se queda con lo que
              de verdad es: las cifras de dinero. */}
          <Card>
            <CardContent className="flex flex-wrap items-center gap-x-10 gap-y-3 py-4">
              {totalReach > 0 && (
                <div className="flex items-center gap-2">
                  <Eye className="h-4 w-4 text-green-600" />
                  <span className="text-sm text-gray-500">Alcance Estimado:</span>
                  <span className="font-bold text-green-600">
                    {formatCompactNumber(totalReach)}{" "}
                    <span className="text-sm font-normal text-gray-500">
                      ({totalReach.toLocaleString()})
                    </span>
                  </span>
                </div>
              )}

              <div className="flex items-center gap-2">
                <span className="text-sm text-gray-500">Perfiles:</span>
                <span className="font-medium">{profileCounts.total}</span>
              </div>

              {formatCounts.size > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm text-gray-500">Formatos:</span>
                  {[...formatCounts.entries()].map(([name, count]) => (
                    <Badge key={name} variant="secondary" className="text-xs">
                      {name} ({count})
                    </Badge>
                  ))}
                </div>
              )}

              {genderCounts.size > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm text-gray-500">Géneros:</span>
                  {[...genderCounts.entries()].map(([name, count]) => (
                    <Badge key={name} variant="outline" className="text-xs">
                      {name} ({count})
                    </Badge>
                  ))}
                </div>
              )}

              {departmentCounts.size > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm text-gray-500">Departamentos:</span>
                  {[...departmentCounts.entries()].map(([name, count]) => (
                    <Badge key={name} variant="outline" className="text-xs">
                      {name} ({count})
                    </Badge>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>


          {/* Descripción */}
          {campaign.description && (
            <Card>
              <CardHeader>
                <CardTitle>Descripción</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-gray-600">{campaign.description}</p>
              </CardContent>
            </Card>
          )}
        </>
      ),
    },
    {
      valor: "perfiles",
      etiqueta: "Perfiles y formatos",
      contenido: (
        <>
          {/* Perfiles y Formatos */}
          <Card>
            <CardHeader>
              <CardTitle>
                Perfiles y Formatos
                <span className="text-sm font-normal text-gray-500 ml-2">
                  ({campaign.profiles.length} perfil
                  {campaign.profiles.length !== 1 ? "es" : ""})
                </span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              {campaign.profiles.length === 0 ? (
                <p className="text-gray-500 text-center py-4">
                  No hay perfiles asignados a esta campaña.
                </p>
              ) : (
                <div className="space-y-6">
                  {campaign.profiles.map((cp) => {
                    const retirado = cp.participacion === "RETIRADO";
                    const decidible =
                      puedeDecidirPorCliente &&
                      !retirado &&
                      cp.status === "PENDING";

                    // Lo que cuesta este creador entero: todos sus formatos
                    // de todas sus redes, al precio que ve el cliente. Con el
                    // margen ya dentro y sin desglosarlo: para el cliente ese
                    // numero es el precio, no una base mas un porcentaje.
                    const totalPerfil = cp.platforms.reduce(
                      (suma, cpp) =>
                        suma +
                        cpp.services.reduce(
                          (t, cs) =>
                            t +
                            calculateMarkupPrice(
                              Number(cs.basePrice),
                              campaign.markupPercentage
                            ) *
                              cs.quantity,
                          0
                        ),
                      0
                    );

                    return (
                    <div
                      key={cp.id}
                      className={`border rounded-lg p-4 ${
                        // Quien ya no esta contratado se ve apagado, aunque
                        // en su dia lo aprobaran: el verde dice "cuenta en
                        // esta campana", y un retirado ya no cuenta.
                        retirado
                          ? "border-gray-300 bg-gray-100 opacity-75"
                          : cp.status === "REJECTED"
                            ? "border-red-300 bg-red-50"
                            : cp.status === "APPROVED"
                              ? "border-green-300 bg-green-50"
                              : ""
                      }`}
                    >
                      <div className="flex items-center justify-between mb-4">
                        {/* Todas sus redes, no solo las contratadas:
                            el enlace es para conocer al creador. */}
                        <IdentidadInfluencer
                          nombre={cp.profile.name}
                          cuentas={cp.profile.socialAccounts}
                        >
                          {cp.profile.city && (
                            <p className="text-xs text-gray-500">
                              {cp.profile.city.name}
                            </p>
                          )}
                          <Badge variant="secondary" className="mt-1">
                            {cp.profile.type === "INFLUENCER"
                              ? "Influencer"
                              : cp.profile.type === "UGC"
                              ? "UGC"
                              : "Ambos"}
                          </Badge>
                        </IdentidadInfluencer>
                        <div className="flex flex-col items-end gap-2">
                          <div className="text-right">
                            <p className="text-xs text-gray-500">
                              Total del influencer
                            </p>
                            <p className="text-base font-semibold text-gray-900 tabular-nums">
                              ${formatNumber(totalPerfil.toFixed(0))}
                            </p>
                          </div>
                          {/* Estado del perfil en la campaña.
                              Retirado manda sobre aprobado: son dos ejes
                              distintos —si el cliente lo aprobo y si sigue
                              contratado— pero en la insignia solo cabe uno,
                              y el que importa al mirar la ficha es si sigue
                              dentro. Por eso se pinta siempre que lo este,
                              y no solo en las etapas donde hay revision. */}
                          {retirado ? (
                            <Badge className="bg-gray-200 text-gray-700">
                              Retirado
                            </Badge>
                          ) : (
                            (campaign.status === "REVIEW" ||
                              campaign.status === "PENDING" ||
                              campaign.status === "ACTIVE") && (
                              <Badge className={PROFILE_STATUS_COLORS[cp.status]}>
                                {PROFILE_STATUS_LABELS[cp.status]}
                              </Badge>
                            )
                          )}
                          {decidible && (
                            <DecidirInfluencer
                              campaignId={id}
                              perfilId={cp.id}
                              nombre={cp.profile.name}
                              esElUltimo={pendientesPorDecidir === 1}
                              enRevision={campaign.status === "REVIEW"}
                            />
                          )}
                          {/* Retirar solo con la campaña en marcha: antes
                              de activarla los cambios se hacen en el
                              editor, que permite mucho más.

                              Deshacer un rechazo, en cambio, también
                              antes: el cliente puede rechazar a alguien
                              en Revisión, y si luego cambia de opinión
                              —o se renegocia el precio— hay que poder
                              devolverlo sin rehacer la campaña. */}
                          {(campaign.status === "ACTIVE" ||
                            cp.status === "REJECTED") &&
                            campaign.status !== "COMPLETED" &&
                            campaign.status !== "CANCELLED" && (
                              <RetirarInfluencer
                                campaignId={id}
                                perfilId={cp.id}
                                nombre={cp.profile.name}
                                retirado={cp.participacion === "RETIRADO"}
                                rechazado={cp.status === "REJECTED"}
                              />
                            )}
                        </div>
                      </div>

                      {/* Quien ya no sigue contratado, y por qué. */}
                      {retirado && (
                        <div className="mb-4 rounded-lg bg-gray-100 p-3 text-sm text-gray-600">
                          Retirado
                          {cp.retiradoEn &&
                            ` el ${new Date(cp.retiradoEn).toLocaleDateString("es-CO")}`}
                          {cp.origenRetiro && ` · ${ORIGEN_LEGIBLE[cp.origenRetiro]}`}
                          {cp.motivoRetiro && ` · ${cp.motivoRetiro}`}
                          <p className="mt-1 text-xs text-gray-500">
                            Sus importes ya no cuentan en el total de la campaña.
                          </p>
                        </div>
                      )}

                      {/* Motivo de rechazo */}
                      {cp.status === "REJECTED" && cp.rejectionReason && (
                        <div className="mb-4 p-3 bg-red-100 rounded-lg">
                          <p className="text-sm text-red-800">
                            <strong>Motivo de rechazo:</strong> {cp.rejectionReason}
                          </p>
                        </div>
                      )}

                      {cp.platforms.map((cpp) => {
                        const followers = cpp.socialAccount.followers || 0;
                        const reach = calculateReach(followers, reachRanges);
                        const reachPercent = getReachPercentage(followers, reachRanges);

                        return (
                          <div key={cpp.id} className="mb-4">
                            <div className="flex items-center justify-between mb-2">
                              <div className="flex items-center gap-2">
                                {getPlatformIcon(cpp.socialAccount.platform.name)}
                                <span className="font-medium">
                                  {cpp.socialAccount.platform.displayName}
                                </span>
                                <Badge variant="outline">
                                  @{cpp.socialAccount.username}
                                </Badge>
                              </div>
                              {followers > 0 && (
                                <div className="text-xs text-muted-foreground">
                                  <span>{followers.toLocaleString()} seguidores</span>
                                  <span className="mx-2">|</span>
                                  <span className="text-green-600">
                                    {reach?.toLocaleString()} alcance ({reachPercent}%)
                                  </span>
                                </div>
                              )}
                            </div>

                            <Table>
                              <TableHeader>
                                <TableRow>
                                  <TableHead>Formato</TableHead>
                                  <TableHead className="text-center">
                                    Cantidad
                                  </TableHead>
                                  <TableHead className="text-right">
                                    Precio
                                  </TableHead>
                                  <TableHead className="text-right">
                                    Subtotal
                                  </TableHead>
                                  {decidible && (
                                    <TableHead className="text-center">
                                      Decisión del cliente
                                    </TableHead>
                                  )}
                                </TableRow>
                              </TableHeader>
                              <TableBody>
                                {cpp.services.map((cs) => {
                                  const basePrice = Number(cs.basePrice);
                                  const price = calculateMarkupPrice(
                                    basePrice,
                                    campaign.markupPercentage
                                  );
                                  const subtotal = price * cs.quantity;

                                  return (
                                    <TableRow key={cs.id}>
                                      <TableCell>
                                        {cs.esCombo ? (
                                          <>
                                            Combo
                                            {cs.comboDescripcion && (
                                              <span className="ml-1 text-xs text-gray-500">
                                                ({cs.comboDescripcion})
                                              </span>
                                            )}
                                          </>
                                        ) : (
                                          cs.profileService!.serviceType.displayName
                                        )}
                                        {cs.clientNotes && (
                                          <p className="text-xs text-muted-foreground mt-1 italic">
                                            Tema: &ldquo;{cs.clientNotes}&rdquo;
                                          </p>
                                        )}
                                      </TableCell>
                                      <TableCell className="text-center">
                                        {cs.quantity}
                                      </TableCell>
                                      <TableCell className="text-right">
                                        <span className="inline-flex items-center justify-end gap-1">
                                          ${formatNumber(price.toFixed(0))}
                                          {/* Repreciar aqui y no en el
                                              editor: el editor esta
                                              cerrado con la campana en
                                              marcha, y es justo entonces
                                              cuando se renegocia un
                                              importe. */}
                                          {puedeRepreciar && (
                                            <EditarPrecioFormato
                                              campaignId={id}
                                              servicioId={cs.id}
                                              nombre={
                                                cs.esCombo
                                                  ? "el combo"
                                                  : (cs.profileService
                                                      ?.serviceType
                                                      .displayName ?? "el formato")
                                              }
                                              basePriceActual={basePrice}
                                              cantidad={cs.quantity}
                                              markup={campaign.markupPercentage}
                                              yaAprobado={
                                                cp.status === "APPROVED" &&
                                                cs.isApproved
                                              }
                                            />
                                          )}
                                        </span>
                                      </TableCell>
                                      <TableCell className="text-right font-medium">
                                        ${formatNumber(subtotal.toFixed(0))}
                                      </TableCell>
                                      {decidible && (
                                        <TableCell className="text-center">
                                          <DecidirFormato
                                            campaignId={id}
                                            servicioId={cs.id}
                                            aprobadoInicial={cs.isApproved}
                                          />
                                        </TableCell>
                                      )}
                                    </TableRow>
                                  );
                                })}
                              </TableBody>
                            </Table>
                          </div>
                        );
                      })}
                    </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Anadir un influencer sin pasar por el editor.
              Tambien con la campana Abierta: una campana recien convertida
              desde un brief llega vacia, y obligar a entrar en "Editar"
              para poner al primer creador era un rodeo. El editor sigue
              siendo la herramienta completa —precios, quitar gente—; esto
              solo anade. */}
          {puedeAnadirInfluencers && (
            <ReemplazarInfluencer
              campaignId={id}
              profiles={catalogoParaSustituir}
              presupuestoLiberado={totales.liberado}
              totalActual={totalCampaign}
              presupuesto={budget}
              pendientes={pendientesDeAprobacion}
              markup={campaign.markupPercentage}
            />
          )}
        </>
      ),
    },
  ];

  // Las pestanas se muestran siempre, tengan datos o no. Antes
  // aparecian solo con la campana en marcha y una campana recien creada
  // ensenaba dos: quien la abria no podia saber que mas iba a haber
  // alli. Cada una dice por si misma que esta vacia y por que.
  {
    pestanas.push({
      valor: "entregas",
      etiqueta: "Contenido",
      contenido: (
        <EntregasCampana
          campaignId={id}
          perfiles={perfilesEntregas}
          puedeEditar={enMarcha}
        />
      ),
    });

    if (puede(rol, "pagos", "leer")) {
      pestanas.push({
        valor: "pagos",
        etiqueta: "Pagos",
        contenido: (
          <PagosCampana
            pagos={pagos}
            puedeEditar={
              campaign.status === "ACTIVE" && puede(rol, "pagos", "actualizar")
            }
            puedeAvisar={puede(rol, "pagos", "actualizar")}
          />
        ),
      });
    }

    pestanas.push({
      valor: "impacto",
      etiqueta: "Impacto del contenido",
      contenido: (
        <>
          <MetricasCampana
            campaignId={id}
            capturas={capturas}
            publicaciones={publicaciones}
            puedeRefrescar={
              campaign.status === "ACTIVE" || campaign.status === "COMPLETED"
            }
            // Tambien con la campana cerrada: las cifras de una
            // historia siguen subiendo despues de darla por entregada, y
            // el informe al cliente suele escribirse justo entonces. Es
            // la misma regla que ya tiene el refresco automatico.
            puedeEditarCifras={
              campaign.status === "ACTIVE" || campaign.status === "COMPLETED"
            }
            seguidores={totalSeguidores}
            mostrarFuente
          />

          {gastoApify && <GastoApifyCampana gasto={gastoApify} />}

          {/* La prevision cierra la pestana, debajo del aporte por
              influencer. Es una estimacion hecha con los seguidores
              contratados, no una medicion, asi que se lee despues de lo
              que de verdad paso y no antes. Sin seguidores la cadena
              entera sale en cero y no diria nada. */}
          {totalSeguidores > 0 && (
            <PrevisionCampana
              seguidores={totalSeguidores}
              filas={filasPrevision}
            />
          )}
        </>
      ),
    });
  }

  // El enlace tambien se pinta siempre. La tarjeta explica por si sola
  // que todavia no hay ninguno y cuando se podra generar.
  {
    pestanas.push({
      valor: "aprobacion",
      etiqueta: "Revisiones",
      contenido: (
        <ApprovalTokensCard
          campaignId={id}
          tokens={campaign.approvalTokens}
          campaignStatus={campaign.status}
          contactos={campaign.contacts.map((c) => ({
            id: c.clientContact.id,
            nombre: `${c.clientContact.firstName} ${c.clientContact.lastName}`,
            isActive: c.clientContact.isActive,
          }))}
          decisiones={campaign.profiles.map((cp) => ({
            influencer: cp.profile.name,
            status: cp.status,
            reviewedAt: cp.reviewedAt,
            quien: cp.revisadoPor
              ? `${cp.revisadoPor.firstName} ${cp.revisadoPor.lastName}`
              : null,
            quienEmail: cp.revisadoPor?.email ?? null,
            agencia: cp.decididoPorAgencia
              ? (cp.decididoPorAgencia.name ?? cp.decididoPorAgencia.email)
              : null,
            motivo: cp.rejectionReason,
          }))}
        />
      ),
    });
  }

  // El informe de resultados va de ultimo: se prepara cuando lo demas
  // ya paso. La ficha es de la agencia —el portal del cliente es otra
  // sesion y otra pagina—, asi que el cliente no llega a verla.
  const datosInforme = await datosDelInforme(id);
  const piezasDelInforme = datosInforme.influencers.flatMap((i) => i.piezas);
  const conEnlace = piezasDelInforme.filter((pz) => pz.url).length;
  const conPortada = piezasDelInforme.filter((pz) => pz.miniatura).length;
  const hayInfluencers = datosInforme.influencers.length > 0;
  pestanas.push({
    valor: "informes",
    etiqueta: "Informes",
    contenido: (
      <InformeCampana
        campaignId={id}
        propuesta={analisisPropuesto(datosInforme)}
        guardado={await analisisGuardado(id)}
        puedeEditar={puede(rol, "campanas", "actualizar")}
        apartados={[
          {
            titulo: "Portada",
            detalle: `${datosInforme.campana.nombre} · ${datosInforme.campana.periodo} · ${datosInforme.campana.cliente}`,
            incluido: true,
          },
          {
            titulo: "Objetivos de campaña",
            detalle:
              datosInforme.objetivos.length > 0
                ? `Del brief del cliente: ${datosInforme.objetivos.map((o) => o.titulo.toLowerCase()).join(", ")}.`
                : "La campaña no viene de un brief: no hay objetivos que poner y la diapositiva no sale.",
            incluido: datosInforme.objetivos.length > 0,
          },
          {
            titulo: "Resultados de la campaña",
            detalle: datosInforme.fechaDeCorte
              ? `Las cifras de Impacto del contenido (vista General), con corte al ${datosInforme.fechaDeCorte}.`
              : "Todavía no hay mediciones: las cifras saldrán con raya.",
            incluido: true,
          },
          {
            titulo: "Resultados individuales",
            detalle: hayInfluencers
              ? `Una diapositiva por influencer (${datosInforme.influencers.length}). ${conPortada} de ${conEnlace} publicaciones con enlace tienen portada guardada; salen las de más visualizaciones. Instagram y TikTok la guardan al medirse con Apify —el refresco diario o «Actualizar métricas» en Impacto del contenido—; a YouTube se le busca al descargar. En lugar de los comentarios destacados —la app no los guarda— va el detalle por publicación.`
              : "No hay influencers aprobados ni publicaciones.",
            incluido: hayInfluencers,
          },
          {
            titulo: "Comparativo de influencers",
            detalle: "Visualizaciones, alcance, likes, comentarios y valor de cada uno, con el mejor resultado resaltado.",
            incluido: hayInfluencers,
          },
          {
            titulo: "Análisis de inversión",
            detalle: "Inversión total, costo por visualización y por interacción de cada influencer.",
            incluido: hayInfluencers,
          },
          {
            titulo: "Análisis general",
            detalle: "Los cinco párrafos de abajo.",
            incluido: true,
          },
          { titulo: "Cierre", detalle: "Muchas gracias.", incluido: true },
        ]}
      />
    ),
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{campaign.name}</h1>
          <p className="text-gray-500 mt-1">{campaign.client.companyName}</p>
        </div>
        <div className="flex items-center gap-2">
          <Badge className={CAMPAIGN_STATUS_COLORS[campaign.status]}>
            {CAMPAIGN_STATUS_LABELS[campaign.status] || campaign.status}
          </Badge>
          {/* Se edita hasta que la campana termina, y solo lo ve quien
              puede: administracion y mercadeo. Cerrada y Cancelada no,
              que su coste ya es historia. */}
          {campaign.status !== "COMPLETED" &&
            campaign.status !== "CANCELLED" &&
            puede(rol, "campanas", "actualizar") && (
            <Link href={`/campaigns/${id}/edit`}>
              <Button variant="outline">
                <Pencil className="h-4 w-4 mr-2" />
                Editar
              </Button>
            </Link>
          )}
        </div>
      </div>

      {/* Cliente y acciones quedan fuera de las pestanas: de quien es la
          campana y que se puede hacer con ella se consultan desde
          cualquier pestana, y esconderlas en una obligaria a volver a
          General para cada cosa. */}
      {/* Sin items-start: las dos tarjetas se estiran a la misma
          altura. Con cada una a su aire quedaban desparejas y la
          fila se leia como dos bloques sin relacion. */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* Cliente */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Building2 className="h-5 w-5" />
                Cliente
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              <p className="font-medium">{campaign.client.companyName}</p>
              <p className="text-sm text-gray-500">{campaign.client.email}</p>
            </CardContent>
          </Card>

        {/* Acciones de estado */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Acciones</CardTitle>
          </CardHeader>
          <CardContent>
            <CampaignStatusActions
              campaignId={id}
              currentStatus={campaign.status}
              profilesCount={profileCounts.total}
              approvedCount={profileCounts.approved}
              rejectedCount={profileCounts.rejected}
              pendingCount={profileCounts.pending}
            />
          </CardContent>
        </Card>
      </div>

      {campaign.status === "CANCELLED" && campaign.motivoCancelacion && (
        <Card className="border-red-200 bg-red-50">
          <CardContent className="py-4">
            <p className="text-sm font-medium text-red-900">
              Campaña cancelada
              {campaign.canceladaEn &&
                ` el ${new Date(campaign.canceladaEn).toLocaleDateString("es-CO")}`}
            </p>
            <p className="mt-1 text-sm text-red-800">
              {campaign.motivoCancelacion}
            </p>
          </CardContent>
        </Card>
      )}

      <CampaignTabs pestanas={pestanas} />
    </div>
  );
}
