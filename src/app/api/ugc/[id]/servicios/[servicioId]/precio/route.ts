import { NextResponse } from "next/server";
import { cambiarPrecioServicioUgc } from "@/data-access/ugc";
import { ValidationError, NotFoundError } from "@/data-access/errors";
import { exigirPermiso } from "@/lib/api-guard";
import { parseBody } from "@/lib/validate-request";
import { precioServicioUgcSchema } from "@/lib/schemas/ugc";
import { auditar, ACCIONES } from "@/lib/audit";

interface RouteParams {
  params: Promise<{ id: string; servicioId: string }>;
}

/**
 * PATCH /api/ugc/[id]/servicios/[servicioId]/precio
 *
 * Ajusta el precio unitario de un formato contratado. Siempre auditado:
 * cambia lo que contabilidad va a pagar.
 */
export async function PATCH(req: Request, { params }: RouteParams) {
  try {
    const sesion = await exigirPermiso("ugc", "actualizar");
    if (sesion instanceof NextResponse) return sesion;

    const { id, servicioId } = await params;
    const body = await parseBody(req, precioServicioUgcSchema);
    if (body instanceof NextResponse) return body;

    const cambio = await cambiarPrecioServicioUgc(id, servicioId, body.basePrice);

    await auditar({
      action: ACCIONES.ugcRepreciado,
      entity: "ContratacionUgc",
      entityId: id,
      actorType: "USER",
      actorId: sesion.userId,
      actorEmail: sesion.email,
      summary: `Cambió el precio de ${cambio.formato} de ${cambio.perfil} (UGC, ${cambio.cliente}) de $${cambio.antes.toLocaleString("es-CO")} a $${cambio.despues.toLocaleString("es-CO")}`,
      metadata: { servicioId, ...cambio },
      req,
    });

    return NextResponse.json(cambio);
  } catch (error) {
    if (error instanceof NotFoundError) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    if (error instanceof ValidationError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error("Error cambiando el precio UGC:", error);
    return NextResponse.json(
      { error: "No se pudo cambiar el precio" },
      { status: 500 }
    );
  }
}
