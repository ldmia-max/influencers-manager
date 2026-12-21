import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { puede, type Rol } from "@/lib/permissions";
import {
  clientesParaUgc,
  inversionUgcPorCliente,
  listarContratacionesUgc,
  opcionesDeFiltroUgc,
  perfilesContratablesUgc,
} from "@/data-access/ugc";
import { listarPagos } from "@/data-access/pagos";
import { formatNumber } from "@/lib/format";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PestanasUgc, type PestanaUgc } from "@/components/ugc/pestanas-ugc";
import {
  FiltroAnioUgc,
  FiltrosContratacionesUgc,
} from "@/components/ugc/filtros-ugc";
import { ContratarUgc } from "@/components/ugc/contratar-ugc";
import { TarjetaContratacionUgc } from "@/components/ugc/tarjeta-contratacion-ugc";
import { PagosCampana } from "@/components/campaigns/pagos-campana";

const PESTANAS: PestanaUgc[] = ["general", "perfiles", "pagos"];

/**
 * UGC: lo que la agencia invierte en contenido por encargo para cada
 * cliente.
 *
 * No hay margen ni nada que el cliente vea: es gasto de la agencia. Por
 * eso no tiene estado, ni ficha de cliente, ni contenido, impacto,
 * revisiones o informes, que en campanas existen para el cliente.
 *
 * La consulta vive dentro de <Suspense> y detras de connection():
 * `docker build` no tiene base de datos, y con cacheComponents una
 * pagina que consulte Prisma mientras se prerrenderiza rompe el build.
 */
export default function UgcPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  return (
    <div className="grid grid-cols-1 gap-6">
      <Suspense fallback={<p className="text-sm text-gray-500">Cargando UGC…</p>}>
        <Contenido searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Contenido({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await connection();

  const session = await auth();
  const rol = (session?.user.role ?? "USER") as Rol;
  if (!puede(rol, "ugc", "leer")) redirect("/dashboard");

  const params = await searchParams;
  const pestana = PESTANAS.includes(params.pestana as PestanaUgc)
    ? (params.pestana as PestanaUgc)
    : "general";
  const anio = /^\d{4}$/.test(params.anio ?? "") ? Number(params.anio) : null;
  const filtros = {
    clientId: params.cliente || undefined,
    profileId: params.ugc || undefined,
    // Un mes mal formado no filtra: mejor ver todo que una lista vacia.
    mes: /^\d{4}-\d{2}$/.test(params.mes ?? "") ? params.mes : undefined,
  };

  const [inversion, contrataciones, pagos, opciones, perfiles, clientes] =
    await Promise.all([
      inversionUgcPorCliente(anio),
      listarContratacionesUgc(filtros),
      listarPagos({ origen: "UGC", ...filtros }),
      opcionesDeFiltroUgc(),
      puede(rol, "ugc", "crear") ? perfilesContratablesUgc() : [],
      puede(rol, "ugc", "crear") ? clientesParaUgc() : [],
    ]);

  const filtrosContrataciones = (
    <FiltrosContratacionesUgc
      perfiles={opciones.perfiles}
      clientes={opciones.clientes}
      meses={opciones.meses}
      perfilActual={filtros.profileId ?? null}
      clienteActual={filtros.clientId ?? null}
      mesActual={filtros.mes ?? null}
    />
  );

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">UGC</h1>
          <p className="mt-1 text-sm text-gray-500">
            Lo que la agencia invierte en contenido UGC para cada cliente. Sin
            margen: el cliente no lo paga ni lo ve.
          </p>
        </div>
        {puede(rol, "ugc", "crear") && (
          <ContratarUgc
            profiles={perfiles}
            clientes={clientes}
          />
        )}
      </div>

      <PestanasUgc
        inicial={pestana}
        general={
          <div className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <FiltroAnioUgc anios={inversion.anios} actual={anio} />
              <div className="rounded-lg border bg-white px-5 py-3 text-right">
                <p className="text-xs text-gray-500">
                  Gasto total{anio ? ` ${anio}` : ""}
                </p>
                <p className="text-2xl font-bold text-gray-900">
                  ${formatNumber(Math.round(inversion.total))}
                </p>
                <p className="text-[11px] text-gray-400">
                  {inversion.contrataciones} contratación
                  {inversion.contrataciones === 1 ? "" : "es"}
                </p>
              </div>
            </div>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Inversión por cliente</CardTitle>
              </CardHeader>
              <CardContent>
                {inversion.clientes.length === 0 ? (
                  <p className="py-6 text-center text-sm text-gray-500">
                    {anio
                      ? `No hay contrataciones UGC en ${anio}.`
                      : "Todavía no hay contrataciones UGC."}
                  </p>
                ) : (
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-xs text-gray-500">
                        <th className="py-2 font-medium">Cliente</th>
                        <th className="py-2 text-right font-medium">
                          Contrataciones
                        </th>
                        <th className="py-2 text-right font-medium">Invertido</th>
                      </tr>
                    </thead>
                    <tbody>
                      {inversion.clientes.map((c) => (
                        <tr key={c.clienteId} className="border-t">
                          <td className="py-2 text-gray-900">{c.cliente}</td>
                          <td className="py-2 text-right tabular-nums text-gray-600">
                            {c.contrataciones}
                          </td>
                          <td className="py-2 text-right font-medium tabular-nums text-gray-900">
                            ${formatNumber(Math.round(c.total))}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="border-t-2 border-gray-300 font-semibold text-gray-900">
                        <td className="py-2">Total</td>
                        <td className="py-2 text-right tabular-nums">
                          {inversion.contrataciones}
                        </td>
                        <td className="py-2 text-right tabular-nums">
                          ${formatNumber(Math.round(inversion.total))}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                )}
              </CardContent>
            </Card>
          </div>
        }
        perfiles={
          <div className="space-y-4">
            {filtrosContrataciones}
            {contrataciones.length === 0 ? (
              <p className="py-10 text-center text-sm text-gray-500">
                {filtros.clientId || filtros.profileId || filtros.mes
                  ? "No hay contrataciones con esos filtros."
                  : "Todavía no hay contrataciones UGC. Usa «Añadir influencer» para registrar la primera."}
              </p>
            ) : (
              <div className="space-y-2">
                {contrataciones.map((c) => (
                  <TarjetaContratacionUgc
                    key={c.id}
                    c={c}
                    puedeEditar={puede(rol, "ugc", "actualizar")}
                    puedeBorrar={puede(rol, "ugc", "borrar")}
                  />
                ))}
              </div>
            )}
          </div>
        }
        pagos={
          <div className="space-y-4">
            {filtrosContrataciones}
            <PagosCampana
              pagos={pagos}
              puedeEditar={puede(rol, "pagos", "actualizar")}
              modo="ugc"
            />
          </div>
        }
      />
    </>
  );
}
