/**
 * Tabla central de permisos.
 *
 * Antes cada ruta decidia por su cuenta con un `if (role !== "ADMIN")`
 * escrito a mano, y eso produjo incoherencias reales: un Usuario podia
 * borrar campanas pero no categorias, y editar un perfil no comprobaba
 * absolutamente nada. Cuarenta comprobaciones dispersas no se pueden
 * revisar de un vistazo; una tabla si.
 *
 * Este archivo es PURO: no importa Prisma, ni auth, ni next/server, para
 * que pueda usarse tambien en el navegador y ocultar lo que el usuario
 * no puede hacer. Quien aplica la tabla en las rutas es
 * src/lib/api-guard.ts.
 *
 * El portal de clientes NO se rige por esta tabla: ClientUser es otro
 * sistema de sesion (ver src/lib/client-session.ts) con una superficie
 * propia y mucho mas pequena.
 */

/**
 * ADMIN        manda.
 * USER         mercadeo: contrata, arma campanas y registra entregas.
 * CONTABILIDAD paga: necesita ver de quien y de que campana es cada
 *              importe, y no toca nada de lo que arma mercadeo.
 */
export type Rol = "ADMIN" | "USER" | "CONTABILIDAD";

export type Recurso =
  | "perfiles"
  /**
   * La busqueda de prospectos con IA.
   *
   * Recurso propio y no "perfiles": cada busqueda gasta credito de
   * Apify y dos llamadas a Anthropic, asi que no es leer perfiles, es
   * gastar dinero. Mientras solo hubo ADMIN y USER daba igual —los dos
   * la tenian—; con un rol mas, colgarla de "perfiles" se la habria
   * concedido a contabilidad sin que nadie lo decidiera.
   */
  | "busquedaIa"
  | "categorias"
  | "clientes"
  | "campanas"
  | "briefs"
  /**
   * Los pagos a influencers.
   *
   * Contabilidad manda aqui; mercadeo solo aporta la documentacion, y
   * esa distincion no cabe en esta tabla —es por campo, no por
   * accion—, asi que la hace la capa de datos con dos funciones
   * distintas. La tabla decide quien entra; ellas, que puede tocar.
   */
  | "pagos"
  | "informes"
  | "aprobacion"
  | "administracion"
  /**
   * Lo que se gasta en Apify: el saldo del plan en la barra del menu y
   * el gasto de cada campana en actualizaciones. Solo administracion y
   * mercadeo, que son quienes lanzan las lecturas y presupuestan su
   * coste; contabilidad no lo necesita para pagar a nadie.
   */
  | "consumoApify"
  /**
   * Las contrataciones UGC: contenido que la agencia encarga a un creador
   * para un cliente y paga de su bolsillo.
   *
   * Contabilidad no entra: sus pagos le llegan por /pagos junto a los de
   * campanas, que es donde paga todo lo demas. Lo que ve aqui —cuanto
   * invierte la agencia en cada cliente— es una decision de mercadeo.
   */
  | "ugc";

export type Accion = "crear" | "leer" | "actualizar" | "borrar";

const TODAS: Accion[] = ["crear", "leer", "actualizar", "borrar"];

/**
 * Que puede hacer cada rol con cada recurso.
 *
 * ADMIN: acceso total.
 * USER:  CRUD perfiles, CRUD categorias, CRU clientes, CRU campanas,
 *        CR informes, U aprobacion. Sin acceso a administracion.
 *
 * "administracion" cubre /admin: usuarios, plataformas, tipos de
 * servicio, ubicaciones y rangos de alcance.
 */
const MATRIZ: Record<Rol, Record<Recurso, Accion[]>> = {
  ADMIN: {
    perfiles: TODAS,
    busquedaIa: TODAS,
    categorias: TODAS,
    clientes: TODAS,
    campanas: TODAS,
    briefs: TODAS,
    pagos: TODAS,
    informes: TODAS,
    aprobacion: TODAS,
    administracion: TODAS,
    consumoApify: TODAS,
    ugc: TODAS,
  },
  USER: {
    perfiles: TODAS,
    busquedaIa: ["leer"],
    categorias: TODAS,
    clientes: ["crear", "leer", "actualizar"],
    campanas: ["crear", "leer", "actualizar"],
    // Convertir un brief en campana es, en la practica, crear una
    // campana; se concede lo mismo que en campanas menos el borrado.
    briefs: ["crear", "leer", "actualizar"],
    // Mercadeo entra a los pagos para aportar la cuenta de cobro y el
    // certificado; lo que registra contabilidad no lo toca.
    pagos: ["leer", "actualizar"],
    informes: ["crear", "leer"],
    aprobacion: ["actualizar"],
    administracion: [],
    consumoApify: ["leer"],
    // Mercadeo contrata, y borra solo lo que creo por error: la capa de
    // datos se niega mientras el pago tenga algo anotado.
    ugc: TODAS,
  },
  /**
   * Contabilidad solo lee, y solo lo que hace falta para pagar: de que
   * campana es el importe, de que cliente y a que influencer.
   *
   * Sin busqueda con IA —gasta credito—, sin categorias ni briefs, que
   * son del trabajo de mercadeo, y sin aprobacion, que es la decision
   * del cliente. Cuando exista el modulo de pagos, ahi tendra todo y
   * mercadeo solo la parte documental.
   */
  CONTABILIDAD: {
    perfiles: ["leer"],
    busquedaIa: [],
    categorias: [],
    clientes: ["leer"],
    campanas: ["leer"],
    briefs: [],
    pagos: TODAS,
    informes: ["leer"],
    aprobacion: [],
    administracion: [],
    consumoApify: [],
    ugc: [],
  },
};

/**
 * Recursos en los que un USER solo puede ESCRIBIR sobre lo que creo el.
 *
 * Hoy ninguno: el equipo trabaja sobre un fondo comun y cualquiera
 * puede continuar el trabajo de otro. Que esten todos en "false" no los
 * deja indefensos, porque QUE acciones existen lo fija la MATRIZ de
 * arriba: un USER no borra clientes ni campanas por mucho que no haya
 * restriccion de propiedad.
 *
 * La tabla se conserva, en vez de eliminar el concepto, porque volver a
 * restringir cualquier recurso es cambiar aqui un false por un true y
 * ninguna ruta se entera.
 */
const PROPIEDAD_PARA_ESCRIBIR: Record<Recurso, boolean> = {
  perfiles: false,
  busquedaIa: false,
  categorias: false,
  clientes: false,
  campanas: false,
  briefs: false,
  pagos: false,
  informes: false,
  aprobacion: false,
  administracion: false,
  consumoApify: false,
  ugc: false,
};

/** Recursos cuyo LISTADO se limita a lo propio cuando el rol no es ADMIN. */
const PROPIEDAD_PARA_LEER: Record<Recurso, boolean> = {
  perfiles: false,
  busquedaIa: false,
  categorias: false,
  clientes: false,
  campanas: false,
  briefs: false,
  pagos: false,
  informes: false,
  aprobacion: false,
  administracion: false,
  consumoApify: false,
  ugc: false,
};

export function puede(rol: Rol, recurso: Recurso, accion: Accion): boolean {
  return MATRIZ[rol][recurso].includes(accion);
}

/** true si hay que comprobar que el registro le pertenece antes de escribir. */
export function exigePropiedadParaEscribir(rol: Rol, recurso: Recurso): boolean {
  return rol !== "ADMIN" && PROPIEDAD_PARA_ESCRIBIR[recurso];
}

/** true si el listado debe filtrarse por creador. */
export function exigePropiedadParaLeer(rol: Rol, recurso: Recurso): boolean {
  return rol !== "ADMIN" && PROPIEDAD_PARA_LEER[recurso];
}

/** Acciones permitidas, util para ocultar botones en la interfaz. */
export function accionesDe(rol: Rol, recurso: Recurso): Accion[] {
  return MATRIZ[rol][recurso];
}
