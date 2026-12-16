import { randomBytes, createHash } from "crypto";
import { prisma } from "@/lib/prisma";
import {
  verificarSesionCliente,
  type SesionCliente,
} from "@/lib/client-session";
import { NotFoundError, ValidationError } from "./errors";

/**
 * Enlaces de acceso directo al portal de clientes: entrar sin contrasena.
 *
 * Es una excepcion pensada para muy pocos casos —un gerente que solo
 * quiere abrir y mirar—, y todo lo que hay aqui existe para que esa
 * comodidad no se convierta en una puerta abierta:
 *
 * - El token son 32 bytes aleatorios (256 bits): no se adivina.
 * - Se guarda solo su SHA-256. Quien lea la tabla no puede entrar.
 * - Caduca, y se puede revocar en cualquier momento.
 * - La sesion que abre lleva el id del enlace y CADA pagina del portal
 *   lo vuelve a comprobar (`sesionClienteVigente`). Sin eso, revocar el
 *   enlace solo frenaria a quien entrara despues; la cookie de quien ya
 *   estaba dentro seguiria valiendo hasta caducar.
 * - Es de solo lectura: no aprueba. Un enlace sin contrasena puede
 *   acabar reenviado, y aprobar es comprometer dinero a nombre de
 *   alguien que quiza no lo abrio.
 * - Al abrirlo, la ruta canjea el token por la cookie y redirige: el
 *   token no se queda en la barra de direcciones ni viaja como Referer.
 */

const DIAS_PERMITIDOS = [7, 30, 90] as const;
export type DiasDeEnlace = (typeof DIAS_PERMITIDOS)[number];

/** La sesion no dura mas de esto aunque el enlace dure mas: se vuelve a abrir el enlace. */
const SESION_MAXIMA_SEGUNDOS = 60 * 60 * 24 * 7;

function hashear(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Contacto de esa empresa, o NotFoundError. Nunca un contacto de otra. */
async function contactoDeLaEmpresa(clientId: string, contactoId: string) {
  const contacto = await prisma.clientContact.findFirst({
    where: { id: contactoId, clientId },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      isActive: true,
      client: { select: { companyName: true } },
    },
  });
  if (!contacto) throw new NotFoundError("Contacto no encontrado");
  return contacto;
}

export async function crearEnlaceDeAcceso(params: {
  clientId: string;
  contactoId: string;
  dias: number;
  verTodas: boolean;
  creadoPorId: string;
}) {
  if (!DIAS_PERMITIDOS.includes(params.dias as DiasDeEnlace)) {
    throw new ValidationError("Duración no válida");
  }
  const contacto = await contactoDeLaEmpresa(params.clientId, params.contactoId);
  if (!contacto.isActive) {
    throw new ValidationError(
      "Este contacto está desactivado: actívalo antes de darle un enlace."
    );
  }
  if (!contacto.email) {
    throw new ValidationError("Este contacto no tiene correo.");
  }

  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + params.dias * 24 * 60 * 60 * 1000);

  const enlace = await prisma.enlaceAccesoCliente.create({
    data: {
      tokenHash: hashear(token),
      expiresAt,
      verTodas: params.verTodas,
      clientContactId: contacto.id,
      creadoPorId: params.creadoPorId,
    },
    select: { id: true, expiresAt: true, verTodas: true },
  });

  return {
    token,
    enlace,
    contacto: `${contacto.firstName} ${contacto.lastName}`.trim(),
    empresa: contacto.client.companyName,
  };
}

/** Los enlaces de un contacto, vigentes primero. Nunca devuelve el token: no se guarda. */
export async function enlacesDeAccesoDeContacto(clientId: string, contactoId: string) {
  await contactoDeLaEmpresa(clientId, contactoId);
  const enlaces = await prisma.enlaceAccesoCliente.findMany({
    where: { clientContactId: contactoId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      createdAt: true,
      expiresAt: true,
      revocadoEn: true,
      verTodas: true,
      usos: true,
      ultimoUsoEn: true,
      creadoPor: { select: { name: true, email: true } },
    },
  });
  const ahora = Date.now();
  return enlaces.map((e) => ({
    ...e,
    vigente: !e.revocadoEn && e.expiresAt.getTime() > ahora,
  }));
}

export async function revocarEnlaceDeAcceso(
  clientId: string,
  contactoId: string,
  enlaceId: string
) {
  const contacto = await contactoDeLaEmpresa(clientId, contactoId);
  const enlace = await prisma.enlaceAccesoCliente.findFirst({
    where: { id: enlaceId, clientContactId: contacto.id },
    select: { id: true, revocadoEn: true },
  });
  if (!enlace) throw new NotFoundError("Enlace no encontrado");
  if (!enlace.revocadoEn) {
    await prisma.enlaceAccesoCliente.update({
      where: { id: enlace.id },
      data: { revocadoEn: new Date() },
    });
  }
  return {
    contacto: `${contacto.firstName} ${contacto.lastName}`.trim(),
    empresa: contacto.client.companyName,
  };
}

/**
 * Lo que tiene que cumplirse, al abrir y en cada pagina, para que el
 * enlace siga valiendo. Un solo sitio para las dos cosas: si divergieran,
 * un enlace revocado seguiria abriendo o una sesion valida echaria a su
 * dueno.
 */
const CONDICIONES_VIGENTE = (ahora: Date) => ({
  revocadoEn: null,
  expiresAt: { gt: ahora },
  // Desactivar al contacto en la ficha del cliente es decir que ya no
  // trabaja alli: su enlace muere con el, igual que su contrasena.
  clientContact: {
    isActive: true,
    // Y si tiene cuenta con contrasena desactivada, la agencia le cerro
    // el portal: el enlace no puede ser la puerta de atras.
    OR: [{ acceso: { is: null } }, { acceso: { is: { isActive: true } } }],
  },
});

/**
 * Canjea el token por una sesion del portal. Devuelve null si no vale,
 * sin decir por que: quien tiene un enlace caducado y quien prueba
 * tokens al azar reciben lo mismo.
 */
export async function abrirEnlaceDeAcceso(token: string) {
  if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) return null;
  const ahora = new Date();
  const enlace = await prisma.enlaceAccesoCliente.findFirst({
    where: { tokenHash: hashear(token), ...CONDICIONES_VIGENTE(ahora) },
    select: {
      id: true,
      expiresAt: true,
      verTodas: true,
      clientContact: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          acceso: { select: { email: true } },
          client: { select: { id: true, companyName: true } },
        },
      },
    },
  });
  if (!enlace) return null;

  await prisma.enlaceAccesoCliente.update({
    where: { id: enlace.id },
    data: { usos: { increment: 1 }, ultimoUsoEn: ahora },
  });

  const c = enlace.clientContact;
  const sesion: SesionCliente = {
    clientId: c.client.id,
    companyName: c.client.companyName,
    // El de su cuenta si la tiene, que es con el que firmaria; si no,
    // el de la ficha.
    email: c.acceso?.email ?? c.email,
    contactId: c.id,
    contactName: `${c.firstName} ${c.lastName}`.trim(),
    enlaceId: enlace.id,
    verTodas: enlace.verTodas,
    soloLectura: true,
  };

  const restante = Math.floor((enlace.expiresAt.getTime() - ahora.getTime()) / 1000);
  return {
    sesion,
    duracionSegundos: Math.min(restante, SESION_MAXIMA_SEGUNDOS),
  };
}

/**
 * La sesion del portal, comprobada contra la base cuando vino de un
 * enlace. Es lo que deben usar las paginas y rutas del portal en lugar
 * de `verificarSesionCliente` a secas: esa solo mira la firma, y el
 * middleware —que corre en Edge, sin Prisma— no puede hacer mas.
 */
export async function sesionClienteVigente(
  cookie: string | undefined
): Promise<SesionCliente | null> {
  const sesion = await verificarSesionCliente(cookie);
  if (!sesion?.enlaceId) return sesion;

  const vigente = await prisma.enlaceAccesoCliente.findFirst({
    where: {
      id: sesion.enlaceId,
      clientContactId: sesion.contactId,
      ...CONDICIONES_VIGENTE(new Date()),
    },
    select: { id: true },
  });
  return vigente ? sesion : null;
}
