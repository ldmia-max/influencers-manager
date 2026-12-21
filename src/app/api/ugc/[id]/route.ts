import { NextResponse } from "next/server";
import { eliminarContratacionUgc } from "@/data-access/ugc";
import { ValidationError, NotFoundError } from "@/data-access/errors";
import { exigirPermiso } from "@/lib/api-guard";
import { auditar, ACCIONES } from "@/lib/audit";

interface RouteParams {
  params: Promise<{ id: string }>;
}

/**
 * DELETE /api/ugc/[id]
 *
 * Borra una contratacion hecha por error. La capa de datos se niega en
 * cuanto su pago tiene algo anotado.
 */
export async function DELETE(req: Request, { params }: RouteParams) {
  try {
    const sesion = await exigirPermiso("ugc", "borrar");
    if (sesion instanceof NextResponse) return sesion;

    const { id } = await params;
    const borrada = await eliminarContratacionUgc(id);

    await auditar({
      action: ACCIONES.ugcEliminado,
      entity: "ContratacionUgc",
      entityId: id,
      actorType: "USER",
      actorId: sesion.userId,
      actorEmail: sesion.email,
      summary: `Eliminó la contratación UGC de ${borrada.perfil} para ${borrada.cliente} ($${borrada.valor.toLocaleString("es-CO")})`,
      metadata: borrada,
      req,
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof NotFoundError) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    if (error instanceof ValidationError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error("Error eliminando la contratación UGC:", error);
    return NextResponse.json(
      { error: "No se pudo eliminar la contratación" },
      { status: 500 }
    );
  }
}
