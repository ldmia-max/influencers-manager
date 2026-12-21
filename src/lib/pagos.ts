/**
 * Impuestos, plazo y estado de un pago a un influencer.
 *
 * Casi nada de esto se guarda: se calcula de los hechos —la base
 * contratada, el tipo de persona, la fecha de la cuenta de cobro y los
 * abonos—. Un importe en columna obliga a que alguien lo mantenga al
 * dia, y en las hojas de calculo eso ya fallo: hay filas con la
 * retencion en blanco no porque no aplique, sino porque se olvido
 * teclearla. Calculado, no se puede olvidar.
 *
 * Modulo PURO: lo usan el servidor y el navegador, asi que no importa
 * Prisma ni nada de Node.
 */

import { diaEnAgencia } from "./fechas-agencia";
import { MESES_DEL_ANO } from "./campaign-utils";

/** Dias de plazo desde la cuenta de cobro. Acordado con contabilidad. */
export const DIAS_DE_PLAZO = 60;

/**
 * Dias de plazo de un pago UGC: la mitad que en campanas.
 *
 * Es un acuerdo distinto con el creador —contenido por encargo que paga
 * la agencia— y por eso un plazo propio y no el de campanas.
 */
export const DIAS_DE_PLAZO_UGC = 30;

/**
 * Cuantos dias antes de vencer se avisa.
 *
 * En la hoja lo pintaban a mano a partir del dia 50 y se les escapaban
 * filas: estaban marcados el 51, 63, 64, 66 y 72, pero no el 65, el 71
 * ni el 73. Calculado, no se escapa ninguno. Se cuenta hacia atras desde
 * el vencimiento y no como "dia 50" para que valga igual con el plazo de
 * 60 de campanas que con el de 30 del UGC.
 */
export const DIAS_DE_AVISO_ANTES = 10;

export type TipoPersona = "NATURAL" | "JURIDICA";

/**
 * Lo que aplica a cada tipo.
 *
 * Los dos porcentajes salen de la BASE y ninguno del otro: el IVA no se
 * calcula sobre base + retencion, ni la retencion sobre la factura con
 * IVA. Van en paralelo, no en cadena.
 *
 * Se escribe aqui porque es el detalle que mas se presta a deriva —son
 * dos cifras que aparecen juntas en la misma fila y parece natural
 * encadenarlas—, y encadenarlas cambia el dinero: en una base de
 * 5.000.000 el IVA pasaria de 950.000 a 1.054.500.
 *
 * Comprobado contra las dos filas juridicas de la hoja: Fly Pasion sas
 * (5.000.000 → IVA 950.000, retencion 550.000, a pagar 5.400.000) y Oh
 * mai kat (10.730.337 → IVA 2.038.764, retencion 1.180.337, a pagar
 * 11.588.764). Las dos cuadran al peso con base × 19% y base × 11%.
 *
 * El reteiva no figura: solo lo practica un gran contribuyente y la
 * agencia no lo es, asi que es cero siempre. La columna se pinta igual,
 * en cero, porque el equipo la tiene en su hoja.
 */
export const TARIFAS: Record<TipoPersona, { iva: number; retencion: number }> = {
  NATURAL: { iva: 0, retencion: 0.1 },
  JURIDICA: { iva: 0.19, retencion: 0.11 },
};

export const ETIQUETA_TIPO_PERSONA: Record<TipoPersona, string> = {
  NATURAL: "Persona natural",
  JURIDICA: "Persona jurídica",
};

export interface Impuestos {
  base: number;
  iva: number;
  valorFactura: number;
  retencion: number;
  /** Siempre cero: la agencia no es gran contribuyente. */
  reteiva: number;
  valorAPagar: number;
}

export function calcularImpuestos(base: number, tipo: TipoPersona): Impuestos {
  const { iva: tarifaIva, retencion: tarifaRetencion } = TARIFAS[tipo];
  // Los dos sobre `base`, nunca uno sobre el resultado del otro.
  const iva = Math.round(base * tarifaIva);
  const retencion = Math.round(base * tarifaRetencion);
  const valorFactura = base + iva;
  return {
    base,
    iva,
    valorFactura,
    retencion,
    reteiva: 0,
    valorAPagar: valorFactura - retencion,
  };
}

/**
 * Lo que costaria con cada tipo, mientras no se sepa cual es.
 *
 * El influencer a veces firma sin saber como factura, y solo al llegar
 * el RUT se confirma. Hasta entonces se ensenian las dos cifras en vez
 * de prometer una: es lo que mercadeo hace hoy calculando IVA y
 * retencion de una vez.
 */
export function hipotesis(base: number): Record<TipoPersona, Impuestos> {
  return {
    NATURAL: calcularImpuestos(base, "NATURAL"),
    JURIDICA: calcularImpuestos(base, "JURIDICA"),
  };
}

/**
 * Lo que hay que reservar de presupuesto cuando no se sabe el tipo.
 *
 * Es `base + IVA`, el peor caso. La retencion no entra: se le descuenta
 * al influencer pero se le paga a la DIAN, asi que no cambia cuanto
 * sale de caja.
 */
export function reservaMaxima(base: number): number {
  return calcularImpuestos(base, "JURIDICA").valorFactura;
}

/**
 * El 10% de utilidad, y sobre que se calcula.
 *
 * NO sale del precio base, sino de la base ya cargada con el IVA y la
 * retefuente: `(base + 19% + 11%) × 10%`. Como los dos porcentajes son
 * fijos —se aplican igual se sepa o no como factura el influencer—, eso
 * equivale siempre a 13 puntos de la base, y es la razon de que el
 * recargo al cliente sea del 43% y no del 40%: 19 + 11 + 13.
 *
 * Es tambien el "13%" que aparecia en el Total de la hoja de mercadeo
 * sin que ninguna columna lo explicara: las dos visibles sumaban 1,30 y
 * el total era 1,43, que es 1,30 × 1,10.
 */
export const PORCENTAJE_UTILIDAD = 0.1;

/**
 * La base sobre la que se calcula la utilidad: el precio ya cargado con
 * los dos impuestos. Con las tarifas de juridica, que son las que
 * componen el recargo pase lo que pase.
 */
export function baseDeUtilidad(base: number): number {
  const { iva, retencion } = TARIFAS.JURIDICA;
  return base * (1 + iva + retencion);
}

/**
 * Lo que la agencia se queda de ese influencer.
 *
 * Del 43% que se le carga al cliente, 13 puntos son utilidad —el 10%
 * sobre base + IVA + retefuente—; los otros 30 cubren esos dos
 * impuestos. Si el influencer factura como natural no cobra IVA, asi
 * que esos 19 puntos tampoco salen y se quedan tambien como utilidad.
 *
 * Mientras no se sabe como factura se devuelven solo los 13 puntos, que
 * es lo prudente: contar con los 19 de alguien que puede resultar
 * juridico seria prometer un margen que quiza no exista.
 */
export function utilidadDe(base: number, tipo: TipoPersona | null): number {
  const utilidad = baseDeUtilidad(base) * PORCENTAJE_UTILIDAD;
  return tipo === "NATURAL" ? utilidad + base * TARIFAS.JURIDICA.iva : utilidad;
}

export type EstadoPago =
  /** Mercadeo todavia no aporto la documentacion. */
  | "PENDIENTE_DOCUMENTOS"
  /** Estan los documentos; contabilidad aun no lo registro. */
  | "DOCUMENTOS_RECIBIDOS"
  /** Registrado en la DIAN: corre el plazo y falta pagarlo. */
  | "REGISTRADO"
  /** Hay abonos pero todavia queda saldo. */
  | "PAGO_PARCIAL"
  /** Saldo en cero: esta campana ya no pide mas dinero por el. */
  | "PAGADO";

export const ETIQUETA_PAGO: Record<EstadoPago, string> = {
  PENDIENTE_DOCUMENTOS: "Faltan documentos",
  DOCUMENTOS_RECIBIDOS: "Documentos recibidos",
  REGISTRADO: "Registrado",
  PAGO_PARCIAL: "Pago parcial",
  PAGADO: "Pagado",
};

export const COLOR_PAGO: Record<EstadoPago, string> = {
  PENDIENTE_DOCUMENTOS: "bg-gray-100 text-gray-700",
  DOCUMENTOS_RECIBIDOS: "bg-amber-100 text-amber-800",
  REGISTRADO: "bg-violet-100 text-violet-800",
  PAGO_PARCIAL: "bg-sky-100 text-sky-800",
  PAGADO: "bg-green-100 text-green-800",
};

export interface DatosDePago {
  cuentaCobroUrl: string | null;
  certificadoUrl: string | null;
  contratoUrl: string | null;
  rutUrl: string | null;
  documento: string | null;
  loPagaElCliente: boolean;
  /** Cuanto falta por pagar. */
  saldo: number;
  /** Cuanto se lleva abonado. */
  abonado: number;
}

/**
 * En que punto esta el pago.
 *
 * El orden importa y va de lo mas avanzado a lo menos: una vez pagado,
 * que falte un adjunto es un problema de archivo, no del pago.
 */
export function estadoDePago(pago: DatosDePago | null): EstadoPago {
  if (!pago) return "PENDIENTE_DOCUMENTOS";
  if (pago.abonado > 0 && pago.saldo <= 0) return "PAGADO";
  if (pago.abonado > 0) return "PAGO_PARCIAL";
  if (pago.documento?.trim()) return "REGISTRADO";

  // Lo que paga el cliente no pasa por la documentacion: la agencia no
  // le pide cuenta de cobro a nadie, solo espera la confirmacion.
  if (pago.loPagaElCliente) return "REGISTRADO";

  // Imprescindibles son cuatro: la cuenta de cobro, el certificado
  // bancario, el contrato y el RUT. La ARL y "otros" son lo que haga
  // falta archivar, pero no frenan nada.
  //
  // El contrato y luego el RUT se sumaron despues, asi que los pagos
  // que lo tenian todo menos ese papel volvieron a "Faltan documentos".
  // Es lo correcto: eran pagos sin ese papel y nadie lo estaba viendo.
  if (documentosObligatoriosCompletos(pago)) {
    return "DOCUMENTOS_RECIBIDOS";
  }
  return "PENDIENTE_DOCUMENTOS";
}

/**
 * Si estan los cuatro papeles sin los que no se paga: cuenta de cobro,
 * certificado bancario, contrato y RUT.
 *
 * El RUT se pide en cada campana aunque el perfil ya lo tenga
 * verificado de una anterior: es lo que decidio la agencia, porque el
 * RUT cambia —responsabilidades, regimen— y contabilidad paga contra el
 * que tiene en la mano para ESE pago.
 *
 * Una sola regla para el estado del pago y para el boton que avisa a
 * contabilidad: si fueran dos, un dia se podria avisar de un pago que la
 * tabla sigue marcando como "Faltan documentos".
 */
export function documentosObligatoriosCompletos(pago: {
  cuentaCobroUrl: string | null;
  certificadoUrl: string | null;
  contratoUrl: string | null;
  rutUrl: string | null;
}): boolean {
  return !!(
    pago.cuentaCobroUrl &&
    pago.certificadoUrl &&
    pago.contratoUrl &&
    pago.rutUrl
  );
}

export interface Plazo {
  /**
   * Dias transcurridos desde la cuenta de cobro.
   *
   * Lo que se pinta son los que faltan (`Vencimiento` resta de los 60);
   * este se queda para el aviso y para ordenar la tabla.
   */
  dias: number;
  /** El dia en que se cumple el plazo, "YYYY-MM-DD". */
  vence: string;
  /** A 10 dias o menos de vencer: hay que pagar pronto. */
  avisar: boolean;
  /** Pasado el plazo. */
  vencido: boolean;
}

/**
 * El plazo de un pago. Null mientras no haya cuenta de cobro: sin ella
 * no hay desde cuando contar.
 *
 * Los dias se cuentan en la zona de la agencia. El contenedor corre en
 * UTC y el equipo trabaja en Colombia; comparar instantes crudos
 * desplaza un dia justo en el borde.
 */
export function plazoDePago(
  fechaCuentaCobro: string | Date | null,
  ahora: Date = new Date(),
  /** 60 en campanas (DIAS_DE_PLAZO), 30 en UGC (DIAS_DE_PLAZO_UGC). */
  diasDePlazo: number = DIAS_DE_PLAZO
): Plazo | null {
  if (!fechaCuentaCobro) return null;

  const desde = new Date(fechaCuentaCobro);
  if (Number.isNaN(desde.getTime())) return null;

  const vencimiento = new Date(desde);
  vencimiento.setDate(vencimiento.getDate() + diasDePlazo);

  const dias = diasEntre(diaEnAgencia(desde), diaEnAgencia(ahora));

  return {
    dias,
    vence: diaEnAgencia(vencimiento),
    avisar: dias >= diasDePlazo - DIAS_DE_AVISO_ANTES,
    vencido: dias > diasDePlazo,
  };
}

/**
 * Dias entre dos fechas ya reducidas a "YYYY-MM-DD".
 *
 * Sobre los dias, no sobre los instantes: asi no quedan horas sueltas
 * que conviertan 24h en 2 dias segun a que hora se mire.
 */
function diasEntre(desde: string, hasta: string): number {
  // Date.UTC cuenta los meses desde 0: pasarle el mes del texto tal cual
  // (11 para noviembre) leia cada fecha como del mes siguiente, y el
  // conteo salia con la duracion de otro mes —del 26 de noviembre al 21
  // de diciembre daba 26 dias en vez de 25—.
  const aUtc = (dia: string) => {
    const [anio, mes, d] = dia.split("-").map(Number);
    return Date.UTC(anio, mes - 1, d);
  };
  return Math.round((aUtc(hasta) - aUtc(desde)) / (24 * 60 * 60 * 1000));
}

/*
 * mesDelPago() vivia aqui y deducia el mes de una fecha. Lo sustituye
 * periodoDeCampana(anio, mes) en campaign-utils: el mes con el que
 * contabilidad agrupa ya no se deduce de ninguna fecha, lo elige
 * mercadeo en la campana.
 */

/** "2026-08" -> "agosto 2026". */
export function mesLegible(mes: string): string {
  const [ano, m] = mes.split("-");
  return `${MESES_DEL_ANO[Number(m) - 1] ?? m} ${ano}`;
}
