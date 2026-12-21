import { prisma } from "@/lib/prisma";
import { ValidationError, NotFoundError } from "./errors";
import { diaEnAgencia } from "@/lib/fechas-agencia";
import { getAllProfilesForEditor } from "./profiles";
import type { CrearContratacionUgcPayload } from "@/lib/schemas/ugc";

/**
 * Contrataciones UGC: contenido que la agencia encarga a un creador
 * para un cliente y paga de su bolsillo.
 *
 * Tres cosas las separan de una campana y explican por que no lo son:
 *
 * - No llevan margen. El cliente no paga este contenido ni sabe lo que
 *   cuesta, asi que el valor es el coste y nada mas.
 * - Nada de esto llega al cliente. Ninguna consulta del portal lee estas
 *   tablas; montarlas como campanas habria obligado a filtrarlas en cada
 *   una de esas consultas, y bastaba con olvidar una.
 * - No hay aprobacion, entregas ni metricas. Se contrata y se paga.
 *
 * El pago vive en PagoInfluencer, igual que el de una campana: mismos
 * documentos obligatorios, mismos abonos, y contabilidad lo paga desde
 * /pagos. La logica de pagos esta en ./pagos.ts.
 */

const SELECCION = {
  id: true,
  contratadoEn: true,
  profile: {
    select: {
      id: true,
      name: true,
      nombreCompleto: true,
      socialAccounts: {
        select: { profilePicUrl: true },
        take: 1,
      },
    },
  },
  client: { select: { id: true, companyName: true } },
  creadoPor: { select: { name: true } },
  servicios: {
    orderBy: { id: "asc" as const },
    select: {
      id: true,
      descripcion: true,
      esCombo: true,
      quantity: true,
      basePrice: true,
      platform: { select: { name: true, displayName: true } },
    },
  },
  pago: {
    select: {
      id: true,
      _count: { select: { abonos: true } },
    },
  },
} as const;

type Fila = Awaited<
  ReturnType<typeof prisma.contratacionUgc.findMany<{ select: typeof SELECCION }>>
>[number];

export interface ServicioUgcVista {
  id: string;
  descripcion: string;
  esCombo: boolean;
  plataforma: string;
  cantidad: number;
  precioUnitario: number;
  subtotal: number;
}

export interface ContratacionUgcVista {
  id: string;
  /** ISO. La pone el servidor al contratar. */
  contratadoEn: string;
  perfilId: string;
  perfil: string;
  nombreCompleto: string | null;
  foto: string | null;
  clienteId: string;
  cliente: string;
  creadoPor: string | null;
  servicios: ServicioUgcVista[];
  /** La suma de los formatos. Sin margen: es lo que invierte la agencia. */
  valor: number;
  /**
   * Ya hay dinero girado. Con un abono, el precio y la contratacion
   * quedan cerrados: cambiarlos dejaria un pago que no cuadra con lo que
   * se contrato.
   */
  conAbonos: boolean;
  /** Mercadeo o contabilidad ya anotaron algo en su pago. */
  conPago: boolean;
}

function subtotalDe(precio: number, cantidad: number) {
  return Math.round(precio * cantidad);
}

/**
 * El valor de una contratacion, sumando sus formatos.
 *
 * Se exporta para que pagos.ts calcule la base con la misma regla: si la
 * carta y la fila de pagos sumaran distinto, contabilidad pagaria una
 * cifra que mercadeo no reconoce.
 */
export function valorDeServiciosUgc(
  servicios: { basePrice: unknown; quantity: number }[]
): number {
  return servicios.reduce(
    (s, sv) => s + subtotalDe(Number(sv.basePrice), sv.quantity),
    0
  );
}

function aVista(c: Fila): ContratacionUgcVista {
  const servicios = c.servicios.map((s) => {
    const precio = Number(s.basePrice);
    return {
      id: s.id,
      descripcion: s.descripcion,
      esCombo: s.esCombo,
      plataforma: s.platform.displayName,
      cantidad: s.quantity,
      precioUnitario: precio,
      subtotal: subtotalDe(precio, s.quantity),
    };
  });
  return {
    id: c.id,
    contratadoEn: c.contratadoEn.toISOString(),
    perfilId: c.profile.id,
    perfil: c.profile.name,
    nombreCompleto: c.profile.nombreCompleto,
    foto: c.profile.socialAccounts[0]?.profilePicUrl ?? null,
    clienteId: c.client.id,
    cliente: c.client.companyName,
    creadoPor: c.creadoPor?.name ?? null,
    servicios,
    valor: servicios.reduce((s, sv) => s + sv.subtotal, 0),
    conAbonos: (c.pago?._count.abonos ?? 0) > 0,
    conPago: Boolean(c.pago),
  };
}

/** "YYYY-MM" de una contratacion, contado en la zona de la agencia. */
export function mesDeContratacion(fecha: Date | string): string {
  return diaEnAgencia(new Date(fecha)).slice(0, 7);
}

/** Las contrataciones, de la mas reciente a la mas antigua. */
export async function listarContratacionesUgc(filtros: {
  clientId?: string;
  profileId?: string;
  /** "YYYY-MM", en la zona de la agencia. */
  mes?: string;
}): Promise<ContratacionUgcVista[]> {
  const filas = await prisma.contratacionUgc.findMany({
    where: {
      ...(filtros.clientId && { clientId: filtros.clientId }),
      ...(filtros.profileId && { profileId: filtros.profileId }),
    },
    select: SELECCION,
    orderBy: [{ contratadoEn: "desc" }, { id: "desc" }],
  });
  // El mes se filtra aqui y no en SQL: se cuenta en Bogota, y una del 1
  // de mes a las 21:00 de la vispera seria del mes anterior en UTC.
  return filas
    .filter((c) => !filtros.mes || mesDeContratacion(c.contratadoEn) === filtros.mes)
    .map(aVista);
}

/** El ano de una contratacion, contado en la zona de la agencia. */
export function anioDeContratacion(fecha: Date | string): number {
  return Number(diaEnAgencia(new Date(fecha)).slice(0, 4));
}

/**
 * Lo invertido en cada cliente, para la pestana General.
 *
 * El ano se cuenta en Bogota y no en UTC: una contratacion del 31 de
 * diciembre a las 20:00 ya es 1 de enero en el servidor, y apareceria en
 * el ano equivocado justo en el cierre.
 */
export async function inversionUgcPorCliente(anio: number | null) {
  const todas = await listarContratacionesUgc({});

  const anios = [...new Set(todas.map((c) => anioDeContratacion(c.contratadoEn)))]
    .sort((a, b) => b - a);

  const delAnio = anio
    ? todas.filter((c) => anioDeContratacion(c.contratadoEn) === anio)
    : todas;

  const porCliente = new Map<
    string,
    { clienteId: string; cliente: string; contrataciones: number; total: number }
  >();
  for (const c of delAnio) {
    const fila = porCliente.get(c.clienteId) ?? {
      clienteId: c.clienteId,
      cliente: c.cliente,
      contrataciones: 0,
      total: 0,
    };
    fila.contrataciones += 1;
    fila.total += c.valor;
    porCliente.set(c.clienteId, fila);
  }

  const clientes = [...porCliente.values()].sort((a, b) => b.total - a.total);
  return {
    anios,
    clientes,
    total: clientes.reduce((s, c) => s + c.total, 0),
    contrataciones: delAnio.length,
  };
}

/**
 * Contrata a un creador UGC para un cliente.
 *
 * Una fila por llamada: el mismo perfil puede contratarse otra vez, para
 * el mismo cliente o para otro, y cada vez es un contrato y un pago
 * distintos.
 *
 * Los precios salen del tarifario, nunca del navegador, y cada formato
 * tiene que ser de una cuenta de ESTE perfil: sin esa comprobacion se
 * podria contratar a uno al precio de otro.
 */
export async function crearContratacionUgc(
  datos: CrearContratacionUgcPayload,
  usuarioId: string
) {
  const [perfil, cliente] = await Promise.all([
    prisma.profile.findUnique({
      where: { id: datos.profileId },
      select: {
        id: true,
        name: true,
        type: true,
        socialAccounts: { select: { id: true, platformId: true } },
      },
    }),
    prisma.client.findUnique({
      where: { id: datos.clientId },
      select: { id: true, companyName: true },
    }),
  ]);
  if (!perfil) throw new NotFoundError("Perfil no encontrado");
  if (!cliente) throw new NotFoundError("Cliente no encontrado");

  // Un INFLUENCER puro no hace contenido por encargo. BOTH si: es el
  // mismo criterio con el que el buscador decide a quien ofrecer.
  if (perfil.type === "INFLUENCER") {
    throw new ValidationError(
      `${perfil.name} está registrado solo como influencer, no como creador UGC.`
    );
  }

  const cuentaPorId = new Map(perfil.socialAccounts.map((c) => [c.id, c]));

  const idsTarifa = datos.platforms.flatMap((pl) =>
    pl.services
      .filter((s) => !s.esCombo)
      .map((s) => {
        if (!s.profileServiceId) {
          throw new ValidationError("Falta el formato de uno de los servicios");
        }
        return s.profileServiceId;
      })
  );
  const tarifas = await prisma.profileService.findMany({
    where: { id: { in: idsTarifa } },
    select: {
      id: true,
      price: true,
      socialAccountId: true,
      serviceType: { select: { id: true, displayName: true } },
    },
  });
  const tarifaPorId = new Map(tarifas.map((t) => [t.id, t]));

  const servicios: {
    platformId: string;
    serviceTypeId: string | null;
    descripcion: string;
    esCombo: boolean;
    quantity: number;
    basePrice: number;
  }[] = [];

  for (const plataforma of datos.platforms) {
    const cuenta = cuentaPorId.get(plataforma.socialAccountId);
    if (!cuenta) {
      throw new ValidationError("Esa cuenta no es de este perfil");
    }
    for (const s of plataforma.services) {
      if (s.esCombo) {
        if (!s.comboPrecio || s.comboPrecio <= 0) {
          throw new ValidationError("El combo necesita un precio mayor que cero");
        }
        servicios.push({
          platformId: cuenta.platformId,
          serviceTypeId: null,
          descripcion: s.comboDescripcion?.trim() || "Combo",
          esCombo: true,
          quantity: 1,
          basePrice: s.comboPrecio,
        });
        continue;
      }
      const tarifa = tarifaPorId.get(s.profileServiceId!);
      if (!tarifa || tarifa.socialAccountId !== cuenta.id) {
        throw new ValidationError("Uno de los formatos no es de esta cuenta");
      }
      servicios.push({
        platformId: cuenta.platformId,
        serviceTypeId: tarifa.serviceType.id,
        descripcion: tarifa.serviceType.displayName,
        esCombo: false,
        quantity: s.quantity,
        basePrice: Number(tarifa.price),
      });
    }
  }

  if (servicios.length === 0) {
    throw new ValidationError("Selecciona al menos un formato");
  }

  const creada = await prisma.contratacionUgc.create({
    data: {
      profileId: perfil.id,
      clientId: cliente.id,
      creadoPorId: usuarioId,
      servicios: { create: servicios },
    },
    select: { id: true },
  });

  return {
    id: creada.id,
    perfil: perfil.name,
    cliente: cliente.companyName,
    valor: valorDeServiciosUgc(servicios),
  };
}

/**
 * Corrige la fecha de una contratacion.
 *
 * La pone el servidor al crearla, pero no siempre es la buena: el
 * contrato se cerro antes de registrarlo, o se esta pasando a la app
 * algo de meses anteriores. La fecha decide el ano en General, el mes en
 * los filtros y el grupo "UGC · mes" en /pagos, asi que se audita.
 *
 * No se admite una fecha futura: una contratacion se registra cuando ya
 * se hizo.
 */
export async function cambiarFechaContratacionUgc(id: string, fecha: Date) {
  const hoy = diaEnAgencia(new Date());
  if (diaEnAgencia(fecha) > hoy) {
    throw new ValidationError("La fecha no puede ser posterior a hoy");
  }

  const c = await prisma.contratacionUgc.findUnique({
    where: { id },
    select: {
      contratadoEn: true,
      profile: { select: { name: true } },
      client: { select: { companyName: true } },
    },
  });
  if (!c) throw new NotFoundError("Contratación no encontrada");

  await prisma.contratacionUgc.update({
    where: { id },
    data: { contratadoEn: fecha },
  });

  return {
    perfil: c.profile.name,
    cliente: c.client.companyName,
    antes: diaEnAgencia(c.contratadoEn),
    despues: diaEnAgencia(fecha),
  };
}

/**
 * Cambia el precio unitario de un formato contratado.
 *
 * Es por donde se "ajusta" el valor despues de contratar: el tarifario
 * da un punto de partida y la negociacion real a veces lo mueve. Se
 * niega en cuanto hay un abono, porque el pago ya se giro por la cifra
 * anterior y cambiarla dejaria un saldo que no existe.
 */
export async function cambiarPrecioServicioUgc(
  contratacionId: string,
  servicioId: string,
  basePrice: number
) {
  if (!Number.isFinite(basePrice) || basePrice <= 0) {
    throw new ValidationError("El precio debe ser mayor que cero");
  }

  const servicio = await prisma.servicioUgc.findFirst({
    // El formato tiene que ser de ESTA contratacion, no basta con el id.
    where: { id: servicioId, contratacionId },
    select: {
      id: true,
      descripcion: true,
      basePrice: true,
      contratacion: {
        select: {
          profile: { select: { name: true } },
          client: { select: { companyName: true } },
          pago: { select: { _count: { select: { abonos: true } } } },
        },
      },
    },
  });
  if (!servicio) throw new NotFoundError("Formato no encontrado");

  if ((servicio.contratacion.pago?._count.abonos ?? 0) > 0) {
    throw new ValidationError(
      "Esta contratación ya tiene un pago registrado: su precio no se puede cambiar."
    );
  }

  await prisma.servicioUgc.update({
    where: { id: servicio.id },
    data: { basePrice },
  });

  return {
    perfil: servicio.contratacion.profile.name,
    cliente: servicio.contratacion.client.companyName,
    formato: servicio.descripcion,
    antes: Number(servicio.basePrice),
    despues: basePrice,
  };
}

/**
 * Borra una contratacion hecha por error.
 *
 * Solo mientras su pago no tenga nada: ni documentos ni registro de
 * contabilidad ni abonos. En cuanto alguien aporto algo, la contratacion
 * es un hecho con papeles detras, y borrarla se llevaria esos papeles
 * por cascada.
 */
export async function eliminarContratacionUgc(id: string) {
  const c = await prisma.contratacionUgc.findUnique({
    where: { id },
    select: {
      id: true,
      profile: { select: { name: true } },
      client: { select: { companyName: true } },
      servicios: { select: { basePrice: true, quantity: true } },
      pago: { select: { id: true } },
    },
  });
  if (!c) throw new NotFoundError("Contratación no encontrada");
  if (c.pago) {
    throw new ValidationError(
      "Esta contratación ya tiene datos de pago (documentos o registro): no se puede eliminar."
    );
  }

  await prisma.contratacionUgc.delete({ where: { id } });

  return {
    perfil: c.profile.name,
    cliente: c.client.companyName,
    valor: valorDeServiciosUgc(c.servicios),
  };
}

/**
 * Los perfiles que se pueden contratar como UGC, en la forma que espera
 * el buscador del asistente de campanas.
 */
export async function perfilesContratablesUgc() {
  const todos = await getAllProfilesForEditor();
  return todos.filter((p) => p.type === "UGC" || p.type === "BOTH");
}

/** Clientes y perfiles con alguna contratacion, para los filtros. */
export async function opcionesDeFiltroUgc() {
  const [clientes, perfiles, fechas] = await Promise.all([
    prisma.client.findMany({
      where: { contratacionesUgc: { some: {} } },
      select: { id: true, companyName: true },
      orderBy: { companyName: "asc" },
    }),
    prisma.profile.findMany({
      where: { contratacionesUgc: { some: {} } },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    prisma.contratacionUgc.findMany({ select: { contratadoEn: true } }),
  ]);
  return {
    clientes: clientes.map((c) => ({ id: c.id, nombre: c.companyName })),
    perfiles: perfiles.map((p) => ({ id: p.id, nombre: p.name })),
    /** Solo meses con contrataciones, del mas reciente al mas antiguo. */
    meses: [...new Set(fechas.map((f) => mesDeContratacion(f.contratadoEn)))]
      .sort()
      .reverse(),
  };
}

/** Todos los clientes, para elegir a quien se le contrata el UGC. */
export async function clientesParaUgc() {
  const clientes = await prisma.client.findMany({
    select: { id: true, companyName: true },
    orderBy: { companyName: "asc" },
  });
  return clientes.map((c) => ({ id: c.id, nombre: c.companyName }));
}
