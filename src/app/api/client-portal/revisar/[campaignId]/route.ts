import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  COOKIE_SESION_CLIENTE,
} from "@/lib/client-session";
import { sesionClienteVigente } from "@/data-access/acceso-directo-cliente";
import {
  COOKIE_APROBACION,
  firmarSesionAprobacion,
  opcionesCookieAprobacion,
  MAX_AGE_SESION_APROBACION,
} from "@/lib/approval-session";
import { tokenDeRevisionParaCliente } from "@/data-access/campaigns";
import { ValidationError, NotFoundError } from "@/data-access/errors";

interface RouteParams {
  params: Promise<{ campaignId: string }>;
}

/**
 * Redirige a una ruta **relativa**, sin componer una URL absoluta.
 *
 * `new URL(ruta, req.url)` parecia lo natural y en produccion mandaba al
 * cliente a `0.0.0.0:3000`: detras del proxy de Dokploy el servidor
 * escucha en la direccion interna, asi que `req.url` lleva esa y no la
 * publica. La redireccion salia con el host del contenedor y el
 * navegador no podia abrirla.
 *
 * Tampoco se arma desde `NEXTAUTH_URL` ni desde `x-forwarded-host`: la
 * primera es una variable mas que puede estar mal puesta, y la segunda
 * la manda quien llama. Una ruta relativa no necesita saber el host —la
 * resuelve el navegador contra la pagina en la que ya esta, que es por
 * definicion la direccion publica correcta—, y por eso no puede
 * equivocarse de dominio ni dejar que se lo dicten.
 */
function redirigirA(ruta: string) {
  return new NextResponse(null, { status: 303, headers: { Location: ruta } });
}

/**
 * GET /api/client-portal/revisar/[campaignId]
 *
 * Lleva a un cliente ya identificado en el portal a la revision de una
 * campana suya, sin pasar por el correo.
 *
 * Esta ruta NO figura en el matcher de src/middleware.ts, igual que
 * /api/client-auth/*: se protege sola leyendo la cookie firmada del
 * portal. El clientId sale de ahi y entra en el where de la consulta,
 * que es lo unico que impide abrir la campana de otro cliente.
 *
 * Deja dos cookies en juego: la del portal, que ya venia, y la de
 * aprobacion, que se firma aqui atada al token recien resuelto. La
 * pagina /approve/[token] exige esa segunda y asi la encuentra puesta,
 * sin pedir el codigo que normalmente llega por correo —ese codigo
 * demuestra que quien abre el enlace es el destinatario, y la sesion
 * del portal ya lo demostro con usuario y contrasena.
 *
 * Es un GET porque es navegacion: el boton "Revisar" es un enlace. Crear
 * el token no lo hace destructivo —se reutiliza el vigente si lo hay, de
 * modo que volver a pulsar continua la misma revision en vez de abrir
 * otra.
 */
export async function GET(_req: Request, { params }: RouteParams) {
  try {
    const { campaignId } = await params;

    const almacen = await cookies();
    const sesion = await sesionClienteVigente(
      almacen.get(COOKIE_SESION_CLIENTE)?.value
    );

    if (!sesion) {
      // Con el destino a cuestas: quien llega desde un enlace de
      // aprobacion agotado viene a ver ESTA campana, y soltarle el
      // listado tras identificarse le obliga a buscarla otra vez.
      const destino = encodeURIComponent(`/api/client-portal/revisar/${campaignId}`);
      return redirigirA(`/client-login?destino=${destino}`);
    }

    // Un enlace de acceso directo consulta, no aprueba: aprobar compromete
    // dinero a nombre de alguien, y ese enlace se abre sin contrasena.
    if (sesion.soloLectura) {
      return redirigirA("/client-dashboard/revisiones?aviso=solo-lectura");
    }

    const token = await tokenDeRevisionParaCliente(
      sesion.clientId,
      campaignId,
      sesion.email,
      sesion.contactId
    );

    const respuesta = redirigirA(`/approve/${token}`);
    respuesta.cookies.set(
      COOKIE_APROBACION,
      await firmarSesionAprobacion({ token, email: sesion.email }),
      opcionesCookieAprobacion(MAX_AGE_SESION_APROBACION)
    );

    return respuesta;
  } catch (error) {
    // Nada que revisar: a la ficha de la campana. Es lo que venia a
    // ver quien llega desde un enlace que otro contacto ya respondio, y
    // esa pagina comprueba por su cuenta que la campana sea suya: si no
    // lo es, no la encuentra.
    if (error instanceof ValidationError) {
      const { campaignId } = await params;
      return redirigirA(`/client-dashboard/${campaignId}`);
    }

    // Campana ajena o inexistente: al listado. Decirle "no existe"
    // frente a "no es tuya" seria confirmarle que existe.
    if (error instanceof NotFoundError) {
      return redirigirA("/client-dashboard/revisiones?aviso=sin-pendientes");
    }
    console.error("Error abriendo la revisión desde el portal:", error);
    return redirigirA("/client-dashboard/revisiones?aviso=error");
  }
}
