import { NextResponse } from "next/server";
import { cambiarFechaContratacionUgc } from "@/data-access/ugc";
import { ValidationError, NotFoundError } from "@/data-access/errors";
import { exigirPermiso } from "@/lib/api-guard";
import { parseBody } from "@/lib/validate-request";
import { fechaContratacionUgcSchema } from "@/lib/schemas/ugc";
import { auditar, ACCIONES } from "@/lib/audit";

interface RouteParams {
  params: Promise<{ id: string }>;
}

/**
 * PATCH /api/ugc/[id]/fecha
 *
 * Corrige la fecha de una contratacion. Auditado: decide en que ano y
 * mes cuenta el gasto, y en que grupo de /pagos aparece.
 */
export async function PATCH(req: Request, { params }: RouteParams) {
  try {
    const sesion = await exigirPermiso("ugc", "actualizar");
    if (sesion instanceof NextResponse) return sesion;

    const { id } = await params;
    const body = await parseBody(req, fechaContratacionUgcSchema);
    if (body instanceof NextResponse) return body;

    const cambio = await cambiarFechaContratacionUgc(id, body.fecha);

    await auditar({
      action: ACCIONES.ugcFechaCambiada,
      entity: "ContratacionUgc",
      entityId: id,
      actorType: "USER",
      actorId: sesion.userId,
      actorEmail: sesion.email,
      summary: `Cambió la fecha de la contratación UGC de ${cambio.perfil} (${cambio.cliente}) del ${cambio.antes} al ${cambio.despues}`,
      metadata: cambio,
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
    console.error("Error cambiando la fecha UGC:", error);
    return NextResponse.json(
      { error: "No se pudo cambiar la fecha" },
      { status: 500 }
    );
  }
}
