import { NextResponse } from "next/server";
import { crearContratacionUgc } from "@/data-access/ugc";
import { ValidationError, NotFoundError } from "@/data-access/errors";
import { exigirPermiso } from "@/lib/api-guard";
import { parseBody } from "@/lib/validate-request";
import { crearContratacionUgcSchema } from "@/lib/schemas/ugc";
import { auditar, ACCIONES } from "@/lib/audit";

/**
 * POST /api/ugc
 *
 * Contrata a un creador UGC para un cliente. Una llamada, una
 * contratacion y un pago: si se eligen varios perfiles, el navegador
 * llama una vez por cada uno.
 */
export async function POST(req: Request) {
  try {
    const sesion = await exigirPermiso("ugc", "crear");
    if (sesion instanceof NextResponse) return sesion;

    const body = await parseBody(req, crearContratacionUgcSchema);
    if (body instanceof NextResponse) return body;

    const creada = await crearContratacionUgc(body, sesion.userId);

    await auditar({
      action: ACCIONES.ugcContratado,
      entity: "ContratacionUgc",
      entityId: creada.id,
      actorType: "USER",
      actorId: sesion.userId,
      actorEmail: sesion.email,
      summary: `Contrató a ${creada.perfil} como UGC para ${creada.cliente} por $${creada.valor.toLocaleString("es-CO")}`,
      metadata: { clienteId: body.clientId, perfilId: body.profileId, valor: creada.valor },
      req,
    });

    return NextResponse.json(creada, { status: 201 });
  } catch (error) {
    if (error instanceof NotFoundError) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    if (error instanceof ValidationError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error("Error creando la contratación UGC:", error);
    return NextResponse.json(
      { error: "No se pudo crear la contratación" },
      { status: 500 }
    );
  }
}
