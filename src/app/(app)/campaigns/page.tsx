import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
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
import { Pagination } from "@/components/ui/pagination";
import { formatNumber, formatCompactNumber, calculateReach } from "@/lib/format";
import {
  CAMPAIGN_STATUS_LABELS,
  CAMPAIGN_STATUS_VARIANTS,
} from "@/lib/campaign-utils";
import { getCachedReachRanges } from "@/lib/cache";
import { CampaignStatus } from "@prisma/client";
import { exigePropiedadParaLeer, type Rol, puede } from "@/lib/permissions";
import { calcularTotalCampana, periodoDeCampana, periodoLegible } from "@/lib/campaign-utils";
import { FiltrosCampanas } from "@/components/campaigns/filtros-campanas";
import { EnlaceCampana } from "@/components/campaigns/enlace-campana";

interface SearchParams {
  search?: string;
  clientId?: string;
  /** Un contacto que figura en la campana, sea o no el principal. */
  contactId?: string;
  status?: string;
  /** Mes de imputacion, "YYYY-MM". */
  periodo?: string;
  page?: string;
  pageSize?: string;
}

export default async function CampaignsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const session = await auth();
  const rol = (session?.user.role ?? "USER") as Rol;
  const params = await searchParams;

  const page = params.page ? parseInt(params.page) : 1;
  const pageSize = params.pageSize ? parseInt(params.pageSize) : 10;
  const skip = (page - 1) * pageSize;
  // El alcance lo decide la tabla de permisos, no el rol.
  const verTodas = !exigePropiedadParaLeer(
    (session?.user.role ?? "USER") as Rol,
    "campanas"
  );

  /**
   * "2026-11" -> { anio: 2026, mes: 11 }.
   *
   * Null cuando no viene o viene mal formado: un parametro invento no
   * debe vaciar la lista, debe no filtrar.
   */
  const periodoFiltrado = (() => {
    const bruto = params.periodo?.match(/^(\d{4})-(\d{2})$/);
    if (!bruto) return null;
    const anio = Number(bruto[1]);
    const mes = Number(bruto[2]);
    if (mes < 1 || mes > 12) return null;
    return { anio, mes };
  })();

  // Un estado que no existe no debe romper la consulta: se ignora.
  const estadoFiltrado = Object.values(CampaignStatus).includes(
    params.status as CampaignStatus
  )
    ? (params.status as CampaignStatus)
    : null;

  const where = {
    AND: [
      verTodas ? {} : { createdById: session?.user.id },
      // Filtro por búsqueda
      params.search
        ? {
            OR: [
              {
                name: { contains: params.search, mode: "insensitive" as const },
              },
              {
                client: {
                  companyName: {
                    contains: params.search,
                    mode: "insensitive" as const,
                  },
                },
              },
            ],
          }
        : {},
      // Filtro por cliente
      params.clientId ? { clientId: params.clientId } : {},
      // Filtro por status
      estadoFiltrado ? { status: estadoFiltrado } : {},
      // Filtro por contacto: cualquiera que figure en la campana, no
      // solo el principal. Quien aprueba sale de CampaignContact, y el
      // principal tiene ahi su propia fila.
      params.contactId
        ? { contacts: { some: { clientContactId: params.contactId } } }
        : {},
      // Filtro por el mes al que se imputa la campana. Es el mes con
      // cuyo presupuesto se paga, no el de las fechas de ejecucion.
      periodoFiltrado
        ? { anio: periodoFiltrado.anio, mes: periodoFiltrado.mes }
        : {},
    ],
  };

  /**
   * El alcance de lo que esta persona puede ver, sin los demas filtros.
   *
   * El desplegable de meses se arma con ESTO y no con `where`: si se
   * armara con los filtros aplicados, elegir noviembre dejaria el
   * desplegable con noviembre como unica opcion y no habria forma de
   * volver a otro mes sin tocar la URL.
   */
  const alcanceVisible = verTodas ? {} : { createdById: session?.user.id };

  const [campaigns, total, reachRanges, periodos, clientesVisibles, contactosVisibles] = await Promise.all([
    prisma.campaign.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: pageSize,
      include: {
        client: {
          select: {
            id: true,
            companyName: true,
          },
        },
        clientContact: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
          },
        },
        profiles: {
          include: {
            platforms: {
              include: {
                socialAccount: {
                  select: { followers: true },
                },
                services: true,
              },
            },
          },
        },
      },
    }),
    prisma.campaign.count({ where }),
    getCachedReachRanges(),
    prisma.campaign.findMany({
      where: alcanceVisible,
      select: { anio: true, mes: true },
      distinct: ["anio", "mes"],
      orderBy: [{ anio: "desc" }, { mes: "desc" }],
    }),
    // Igual que los meses: solo clientes y contactos con alguna campana
    // que esta persona pueda ver, para no ofrecer filtros que siempre
    // devuelven una lista vacia.
    prisma.client.findMany({
      where: { campaigns: { some: alcanceVisible } },
      select: { id: true, companyName: true },
      orderBy: { companyName: "asc" },
    }),
    prisma.clientContact.findMany({
      where: { campanasQueAprueba: { some: { campaign: alcanceVisible } } },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        clientId: true,
        client: { select: { companyName: true } },
      },
      orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
    }),
  ]);

  // Convertir reach ranges a formato esperado
  const reachRangeData = reachRanges.map((r) => ({
    minFollowers: r.minFollowers,
    maxFollowers: r.maxFollowers,
    reachPercentage: Number(r.reachPercentage),
  }));

  // Calcular totales para cada campaña
  const campaignsWithTotals = campaigns.map((campaign) => {
    // El importe lo da calcularTotalCampana, que descuenta a los
    // retirados. Aqui solo queda el alcance.
    const totales = calcularTotalCampana(campaign.profiles, campaign.markupPercentage);
    const totalBase = totales.base;
    let totalReach = 0;
    const accountsProcessed = new Set<string>();

    campaign.profiles.forEach((cp) => {
      // Quien se retiro ya no aporta alcance a la campana.
      if (cp.participacion !== "ACTIVO") return;

      cp.platforms.forEach((cpp) => {
        // Sumar alcance por cuenta (una vez por cuenta)
        if (!accountsProcessed.has(cpp.socialAccountId)) {
          accountsProcessed.add(cpp.socialAccountId);
          const followers = cpp.socialAccount?.followers ?? null;
          const reach = calculateReach(followers, reachRangeData);
          if (reach) totalReach += reach;
        }
      });
    });

    const totalWithMarkup = totales.conMargen;

    return {
      ...campaign,
      totalBase,
      totalWithMarkup,
      totalReach,
      profileCount: campaign.profiles.length,
    };
  });

  const totalPages = Math.ceil(total / pageSize);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900">Campañas</h1>
        {puede(rol, "campanas", "crear") && (
          <Link href="/campaigns/new">
            <Button>Nueva Campaña</Button>
          </Link>
        )}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>
            Lista de Campañas
            {total > 0 && (
              <span className="text-sm font-normal text-gray-500 ml-2">
                ({total} campaña{total !== 1 ? "s" : ""})
              </span>
            )}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Fuera del condicional a proposito: si un filtro deja la
              lista vacia, los desplegables tienen que seguir ahi para
              poder quitarlo. */}
          <FiltrosCampanas
            clientes={clientesVisibles.map((c) => ({
              id: c.id,
              nombre: c.companyName,
            }))}
            contactos={contactosVisibles.map((c) => ({
              id: c.id,
              nombre: `${c.firstName} ${c.lastName}`.trim(),
              clientId: c.clientId,
              empresa: c.client.companyName,
            }))}
            periodos={periodos.map((p) => periodoDeCampana(p.anio, p.mes))}
            // PENDING no se ofrece: ya no se usa y su etiqueta repetiria
            // la de DRAFT.
            estados={Object.values(CampaignStatus)
              .filter((e) => e !== CampaignStatus.PENDING)
              .map((e) => ({
                valor: e,
                etiqueta: CAMPAIGN_STATUS_LABELS[e] ?? e,
              }))}
          />

          {campaignsWithTotals.length === 0 ? (
            <p className="text-gray-500 text-center py-8">
              {params.clientId || params.contactId || periodoFiltrado || estadoFiltrado ? (
                "No hay campañas con esos filtros."
              ) : (
                <>
                  No hay campañas creadas aún.{" "}
                  <Link
                    href="/campaigns/new"
                    className="text-blue-600 hover:underline"
                  >
                    Crea tu primera campaña
                  </Link>
                </>
              )}
            </p>
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Nombre</TableHead>
                    <TableHead>Cliente</TableHead>
                    <TableHead>Contacto</TableHead>
                    <TableHead>Mes</TableHead>
                    <TableHead>Presupuesto</TableHead>
                    <TableHead>Total</TableHead>
                    <TableHead>Alcance</TableHead>
                    <TableHead>Perfiles</TableHead>
                    <TableHead>Estado</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {campaignsWithTotals.map((campaign) => {
                    const budgetNum = Number(campaign.budget);
                    const isOverBudget = campaign.totalWithMarkup > budgetNum;

                    return (
                      <TableRow key={campaign.id}>
                        <TableCell className="font-medium">
                          <EnlaceCampana id={campaign.id} nombre={campaign.name} />
                        </TableCell>
                        <TableCell>{campaign.client.companyName}</TableCell>
                        <TableCell>
                          {campaign.clientContact.firstName}{" "}
                          {campaign.clientContact.lastName}
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          {periodoLegible(campaign.anio, campaign.mes)}
                        </TableCell>
                        <TableCell>
                          ${formatNumber(budgetNum.toString())}
                        </TableCell>
                        <TableCell>
                          <span
                            className={
                              isOverBudget ? "text-red-600 font-medium" : ""
                            }
                          >
                            ${formatNumber(campaign.totalWithMarkup.toFixed(0))}
                          </span>
                        </TableCell>
                        <TableCell>
                          {campaign.totalReach > 0 ? (
                            <span className="text-green-600 font-medium" title={campaign.totalReach.toLocaleString()}>
                              {formatCompactNumber(campaign.totalReach)}
                            </span>
                          ) : (
                            <span className="text-gray-400">—</span>
                          )}
                        </TableCell>
                        <TableCell>
                          <Badge variant="secondary">
                            {campaign.profileCount} perfil
                            {campaign.profileCount !== 1 ? "es" : ""}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              CAMPAIGN_STATUS_VARIANTS[campaign.status] ||
                              "secondary"
                            }
                          >
                            {CAMPAIGN_STATUS_LABELS[campaign.status] ||
                              campaign.status}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>

              {campaignsWithTotals.length > 0 && (
                <Pagination
                  currentPage={page}
                  totalPages={totalPages}
                  pageSize={pageSize}
                  total={total}
                />
              )}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
