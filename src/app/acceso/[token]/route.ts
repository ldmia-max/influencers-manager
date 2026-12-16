import { NextResponse } from "next/server";
import { connection } from "next/server";
import { abrirEnlaceDeAcceso } from "@/data-access/acceso-directo-cliente";
import {
  COOKIE_SESION_CLIENTE,
  firmarSesionCliente,
  opcionesCookie,
} from "@/lib/client-session";
import { auditar, ACCIONES } from "@/lib/audit";

/**
 * Redireccion RELATIVA, por lo mismo que en /api/client-portal/revisar:
 * detras del proxy de Dokploy `req.url` lleva la direccion interna del
 * contenedor y una absoluta mandaria al navegador a 0.0.0.0:3000.
 */
function redirigirA(ruta: string) {
  return new NextResponse(null, {
    status: 303,
    headers: {
      Location: ruta,
      // El token va en la URL de ESTA peticion: que no se guarde en
      // ninguna cache ni viaje como Referer a la pagina siguiente.
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}

/**
 * GET /acceso/[token]
 *
 * Enlace de acceso directo al portal de clientes: lo abre y ya esta
 * dentro, sin contrasena. Ver src/data-access/acceso-directo-cliente.ts
 * para todo lo que lo acota (caduca, se revoca, solo lectura).
 *
 * Canjea el token por la misma cookie de sesion que da el login y
 * redirige al portal, de modo que lo que se ve despues es exactamente
 * el portal del cliente y el token desaparece de la barra de
 * direcciones. No esta en el matcher del middleware: es publica a
 * proposito, el token es la credencial.
 */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ token: string }> }
) {
  await connection();
  const { token } = await params;

  const abierto = await abrirEnlaceDeAcceso(token);
  if (!abierto) {
    // Sin distinguir caducado, revocado o inventado: desde fuera es lo
    // mismo, y decir cual seria confirmar que el token existio.
    return redirigirA("/acceso/no-valido");
  }

  const { sesion, duracionSegundos } = abierto;
  const respuesta = redirigirA("/client-dashboard");
  respuesta.cookies.set(
    COOKIE_SESION_CLIENTE,
    await firmarSesionCliente(sesion, duracionSegundos),
    opcionesCookie(duracionSegundos)
  );

  await auditar({
    action: ACCIONES.enlaceAccesoUsado,
    entity: "ClientContact",
    entityId: sesion.contactId,
    actorType: "CLIENT",
    actorId: sesion.contactId,
    actorEmail: sesion.email,
    summary: `${sesion.contactName} (${sesion.companyName}) entró al portal con su enlace de acceso directo`,
    metadata: {
      enlaceId: sesion.enlaceId ?? null,
      // Las vistas previas de WhatsApp o del correo tambien abren el
      // enlace: con esto se distinguen de una persona.
      userAgent: req.headers.get("user-agent"),
    },
    req,
  });

  return respuesta;
}
