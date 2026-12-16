import { NextResponse } from "next/server";
import { exigirPermiso } from "@/lib/api-guard";
import { revocarEnlaceDeAcceso } from "@/data-access/acceso-directo-cliente";
import { NotFoundError } from "@/data-access/errors";
import { auditar, ACCIONES } from "@/lib/audit";

/**
 * DELETE /api/clients/[id]/contactos/[contactoId]/acceso-directo/[enlaceId]
 *
 * Revoca el enlace. No borra la fila —queda para saber cuando se uso—
 * y echa tambien a quien ya estaba dentro: cada pagina del portal
 * vuelve a comprobar el enlace de la sesion.
 */
export async function DELETE(
  req: Request,
  {
    params,
  }: { params: Promise<{ id: string; contactoId: string; enlaceId: string }> }
) {
  try {
    const sesion = await exigirPermiso("administracion", "actualizar");
    if (sesion instanceof NextResponse) return sesion;
    const { id, contactoId, enlaceId } = await params;

    const r = await revocarEnlaceDeAcceso(id, contactoId, enlaceId);

    await auditar({
      action: ACCIONES.enlaceAccesoRevocado,
      entity: "ClientContact",
      entityId: contactoId,
      actorType: "USER",
      actorId: sesion.userId,
      actorEmail: sesion.email,
      summary: `Revocó el enlace de acceso directo de ${r.contacto} (${r.empresa})`,
      metadata: { enlaceId },
      req,
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof NotFoundError) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    console.error("Error revocando enlace de acceso directo:", error);
    return NextResponse.json({ error: "Error interno" }, { status: 500 });
  }
}
