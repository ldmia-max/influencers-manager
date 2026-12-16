import { NextResponse } from "next/server";
import { exigirPermiso } from "@/lib/api-guard";
import {
  crearEnlaceDeAcceso,
  enlacesDeAccesoDeContacto,
} from "@/data-access/acceso-directo-cliente";
import { ValidationError, NotFoundError } from "@/data-access/errors";
import { parseBody } from "@/lib/validate-request";
import { enlaceAccesoDirectoSchema } from "@/lib/schemas/client";
import { auditar, ACCIONES } from "@/lib/audit";

interface RouteParams {
  params: Promise<{ id: string; contactoId: string }>;
}

function errorDe(error: unknown, contexto: string) {
  if (error instanceof ValidationError) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
  if (error instanceof NotFoundError) {
    return NextResponse.json({ error: error.message }, { status: 404 });
  }
  console.error(contexto, error);
  return NextResponse.json({ error: "Error interno" }, { status: 500 });
}

/**
 * GET /api/clients/[id]/contactos/[contactoId]/acceso-directo
 *
 * Los enlaces de acceso directo de un contacto. Sin el token: solo se
 * guarda su hash, asi que despues de crearlo no hay forma de volver a
 * mostrarlo —si se pierde, se revoca y se emite otro—.
 *
 * Mismo permiso que dar credenciales (`administracion:actualizar`): un
 * enlace de estos ES una credencial, y la mas comoda de usar.
 */
export async function GET(_req: Request, { params }: RouteParams) {
  try {
    const sesion = await exigirPermiso("administracion", "actualizar");
    if (sesion instanceof NextResponse) return sesion;
    const { id, contactoId } = await params;
    return NextResponse.json(await enlacesDeAccesoDeContacto(id, contactoId));
  } catch (error) {
    return errorDe(error, "Error listando enlaces de acceso directo:");
  }
}

/**
 * POST /api/clients/[id]/contactos/[contactoId]/acceso-directo
 *
 * Emite un enlace nuevo. Devuelve la ruta con el token UNA sola vez; la
 * interfaz le antepone su propio origen, que es el dominio publico
 * correcto sin depender de NEXTAUTH_URL.
 */
export async function POST(req: Request, { params }: RouteParams) {
  try {
    const sesion = await exigirPermiso("administracion", "actualizar");
    if (sesion instanceof NextResponse) return sesion;
    const { id, contactoId } = await params;
    const body = await parseBody(req, enlaceAccesoDirectoSchema);
    if (body instanceof NextResponse) return body;

    const creado = await crearEnlaceDeAcceso({
      clientId: id,
      contactoId,
      dias: body.dias,
      verTodas: body.verTodas,
      creadoPorId: sesion.userId,
    });

    await auditar({
      action: ACCIONES.enlaceAccesoCreado,
      entity: "ClientContact",
      entityId: contactoId,
      actorType: "USER",
      actorId: sesion.userId,
      actorEmail: sesion.email,
      summary: `Enlace de acceso directo para ${creado.contacto} (${creado.empresa}), ${body.dias} días, ${body.verTodas ? "todas las campañas de la empresa" : "solo sus campañas"}, solo lectura`,
      metadata: {
        enlaceId: creado.enlace.id,
        dias: body.dias,
        verTodas: body.verTodas,
        expiresAt: creado.enlace.expiresAt.toISOString(),
      },
      req,
    });

    return NextResponse.json(
      {
        ruta: `/acceso/${creado.token}`,
        expiresAt: creado.enlace.expiresAt,
        verTodas: creado.enlace.verTodas,
      },
      { status: 201, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return errorDe(error, "Error creando enlace de acceso directo:");
  }
}
