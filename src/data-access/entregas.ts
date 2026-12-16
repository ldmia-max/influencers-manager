import { prisma } from "@/lib/prisma";
import { ValidationError, NotFoundError } from "./errors";
import { unidadesEsperadas } from "@/lib/entregas";
import {
  limpiarUrlPublicacion,
  redDeUrl,
  redesAdmitidas,
} from "@/lib/social-handles";
import { redAdmiteAlcance } from "@/lib/campaign-utils";
import type { OrigenRetiro } from "@prisma/client";

/**
 * Entregas de contenido y participacion de los influencers.
 *
 * Los influencers no tienen cuenta en la aplicacion: los links los pega
 * el personal de la agencia, y por eso cada entrega guarda quien la
 * registro en lugar de un autor externo.
 */

/**
 * Comprueba que el link es una URL de una red conocida.
 *
 * No se acepta cualquier texto porque de estos links salen las metricas:
 * uno mal pegado se descubriria semanas despues, al ver que esa entrega
 * es la unica sin datos.
 *
 * Los dominios validos salen de `redDeUrl` y no de una copia local.
 * Habia una, y cuando se dio de alta Facebook desde Administracion esta
 * lista no se entero: la red existia, sus formatos tambien, y pegar un
 * enlace suyo respondia que no era una red reconocida.
 */
function validarUrl(valor: string): string {
  const limpia = valor.trim();
  if (!limpia) throw new ValidationError("El link no puede estar vacío");

  let url: URL;
  try {
    url = new URL(limpia);
  } catch {
    throw new ValidationError(
      "El link no es una URL válida. Debe empezar por https://"
    );
  }

  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new ValidationError("El link debe ser una dirección web (https://)");
  }

  if (!redDeUrl(url.toString())) {
    throw new ValidationError(
      `«${url.hostname}» no es una red reconocida. Se admiten links de ${redesAdmitidas()}.`
    );
  }

  // Que el enlace sea de la red del formato senalado NO se exige aqui.
  //
  // Lo fue durante un tiempo y se quito a proposito: hay casos en los
  // que la pieza vive en una red y conviene anotarla bajo otra, y
  // cerrar la puerta impedia registrar contenido real. El desajuste se
  // avisa al pegar el link, en la propia tabla, para que quien lo hace
  // lo vea y decida.

  // Se guarda el enlace de la publicacion, no el rastro de quien lo
  // copio: al pegar desde Instagram viene con ?utm_source=...&stkn=...,
  // y ese stkn es un token de la sesion de esa persona.
  return limpiarUrlPublicacion(url.toString());
}

/** Lo que necesita la ficha de campana para pintar el bloque de entregas. */
export async function getEntregasDeCampana(campaignId: string) {
  const campana = await prisma.campaign.findUnique({
    where: { id: campaignId },
    select: {
      id: true,
      name: true,
      status: true,
      profiles: {
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          participacion: true,
          origenRetiro: true,
          motivoRetiro: true,
          retiradoEn: true,
          profile: { select: { id: true, name: true } },
          platforms: {
            select: {
              id: true,
              socialAccount: {
                select: {
                  id: true,
                  username: true,
                  platform: { select: { name: true, displayName: true } },
                },
              },
              services: {
                select: {
                  id: true,
                  quantity: true,
                  esCombo: true,
                  comboDescripcion: true,
                  fechaLimite: true,
                  profileService: {
                    select: {
                      serviceType: { select: { displayName: true, esEfimero: true } },
                    },
                  },
                  entregas: {
                    orderBy: { entregadoEn: "asc" },
                    select: {
                      id: true,
                      url: true,
                      entregadoEn: true,
                      publicadoEn: true,
                      notas: true,
                      serviceType: {
                        select: { id: true, displayName: true, esEfimero: true },
                      },
                      registradoPor: { select: { id: true, name: true } },
                      metricas: {
                        orderBy: { capturadoEn: "desc" },
                        take: 1,
                        select: {
                          capturadoEn: true,
                          origen: true,
                          vistas: true,
                          interacciones: true,
                          meGusta: true,
                          comentarios: true,
                          compartidos: true,
                          guardados: true,
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  });

  if (!campana) throw new NotFoundError("Campaña no encontrada");
  return campana;
}

/**
 * Registra una entrega de un formato.
 *
 * Con enlace en los formatos normales, y con solo la fecha de emision en
 * los efimeros —stories y directos—, donde la plataforma no publica
 * ninguna URL permanente. En esos la prueba es la confirmacion de quien
 * la registra, que queda guardada en `registradoPorId`.
 */
/** Lo minimo que hace falta saber de un formato para registrar una pieza. */
interface FormatoResuelto {
  id: string | null;
  displayName: string;
  esEfimero: boolean;
  /**
   * La red de la publicacion.
   *
   * Sale del formato senalado y no de la cuenta contratada: un creador
   * contratado en Instagram puede publicar la pieza en su TikTok, y es
   * esta red la que decide si el enlace vale y como se cuenta despues.
   * Null cuando la entrega no senala formato —las anteriores a que se
   * pidiera— y se cae al contratado.
   */
  red: { name: string; displayName: string } | null;
}

/**
 * Que formato describe una entrega.
 *
 * El formato contratado no siempre lo dice: un combo agrupa varios
 * ("Reel + 3 Stories") por un precio cerrado y no tiene ProfileService
 * detras, asi que antes toda pieza de un combo se trataba como contenido
 * con enlace y la Story no habia manera de registrarla.
 *
 * Cuando se senala un formato, manda: describe lo que se publico de
 * verdad. Si no se senala se cae al contratado, que en un formato simple
 * es exacto —asi siguen valiendo las entregas registradas antes de que
 * existiera este campo y las que entren por API sin indicarlo—.
 *
 * El formato senalado puede ser de cualquier red que el creador tenga,
 * no solo de la contratada: contratado en Instagram, puede publicar la
 * pieza en su TikTok. Lo que no cabe es una red donde no tiene cuenta,
 * porque entonces la publicacion no seria suya. De esa red salen las
 * reglas que vienen despues: si el enlace vale y como se cuenta.
 */
async function resolverFormato(
  serviceTypeId: string | null | undefined,
  servicio: {
    esCombo: boolean;
    profileService: {
      serviceType: { esEfimero: boolean; displayName: string };
    } | null;
    campaignProfilePlatform: {
      campaignProfile: { profileId: string };
      socialAccount: {
        platformId: string;
        platform: { name: string; displayName: string };
      };
    };
  }
): Promise<FormatoResuelto> {
  if (serviceTypeId) {
    const tipo = await prisma.serviceType.findUnique({
      where: { id: serviceTypeId },
      select: {
        id: true,
        displayName: true,
        esEfimero: true,
        platformId: true,
        platform: { select: { name: true, displayName: true } },
      },
    });
    if (!tipo) throw new NotFoundError("Formato no encontrado");

    // De cualquier red que el creador tenga, no solo de la contratada.
    //
    // Un creador contratado en Instagram puede publicar la pieza en su
    // TikTok, y antes no habia donde registrarla: el formato tenia que
    // ser de la cuenta contratada. Lo que no cabe es una red que ese
    // creador no tiene, porque entonces la publicacion no seria suya.
    const cuenta = servicio.campaignProfilePlatform.socialAccount;
    if (tipo.platformId !== cuenta.platformId) {
      const laTiene = await prisma.socialAccount.findFirst({
        where: {
          profileId: servicio.campaignProfilePlatform.campaignProfile.profileId,
          platformId: tipo.platformId,
        },
        select: { id: true },
      });
      if (!laTiene) {
        throw new ValidationError(
          `Este creador no tiene cuenta de ${tipo.platform.displayName}.`
        );
      }
    }

    return {
      id: tipo.id,
      displayName: tipo.displayName,
      esEfimero: tipo.esEfimero,
      red: tipo.platform,
    };
  }

  if (servicio.esCombo) {
    throw new ValidationError(
      "Indica qué formato es esta entrega: un combo agrupa varios y no puede deducirse."
    );
  }

  const contratado = servicio.profileService?.serviceType;
  return {
    // Sin formato senalado, la red es la de la cuenta contratada.
    red: servicio.campaignProfilePlatform.socialAccount.platform,
    id: null,
    displayName: contratado?.displayName ?? "Formato",
    esEfimero: contratado?.esEfimero ?? false,
  };
}

export async function registrarEntrega(datos: {
  campaignServiceId: string;
  /**
   * Que formato es esta pieza. Se pide siempre desde la interfaz, para
   * que registrar contenido sea el mismo gesto en un formato simple y
   * en un combo. Solo es imprescindible en el combo: ahi no hay formato
   * contratado del que deducirlo.
   */
  serviceTypeId?: string | null;
  url?: string | null;
  publicadoEn?: Date | null;
  notas?: string | null;
  /**
   * Vistas que reporta el creador. Solo en formatos efimeros: en los
   * demas las lee Apify, y aceptar un numero a mano abriria la puerta a
   * que conviviera con el medido sin que nadie sepa cual manda.
   */
  vistasReportadas?: number | null;
  /**
   * Interacciones en un solo numero. Igual que las vistas: solo en
   * formatos efimeros, porque en el resto las lee Apify con su desglose.
   */
  interaccionesReportadas?: number | null;
  /** Contenido de mas, fuera de lo contratado. */
  esExtra?: boolean;
  usuarioId: string;
}) {
  const servicio = await prisma.campaignService.findUnique({
    where: { id: datos.campaignServiceId },
    select: {
      id: true,
      esCombo: true,
      profileService: {
        select: { serviceType: { select: { esEfimero: true, displayName: true } } },
      },
      campaignProfilePlatform: {
        select: {
          socialAccount: {
            select: {
              platformId: true,
              platform: { select: { name: true, displayName: true } },
            },
          },
          campaignProfile: {
            select: {
              profileId: true,
              participacion: true,
              status: true,
              campaign: { select: { id: true, status: true } },
            },
          },
        },
      },
    },
  });

  if (!servicio) throw new NotFoundError("Formato no encontrado");

  // Que formato es esta pieza. Manda el senalado sobre el contratado:
  // describe lo que se publico de verdad, y de el salen las reglas
  // —si lleva enlace o fecha, si admite vistas a mano—. Un combo no
  // tiene contratado que consultar, asi que ahi es obligatorio.
  const formato = await resolverFormato(datos.serviceTypeId, servicio);
  const esEfimero = formato.esEfimero;

  let url: string | null = null;
  if (esEfimero) {
    // Aceptar un link aqui seria aceptar uno que caduca en horas, y el
    // cliente encontraria un enlace roto donde deberia haber una prueba.
    if (datos.url?.trim()) {
      throw new ValidationError(
        `«${formato.displayName}» no deja enlace permanente: confirma la emisión con su fecha, sin link.`
      );
    }
    if (!datos.publicadoEn) {
      throw new ValidationError("Indica la fecha en que se emitió");
    }
  } else {
    if (datos.vistasReportadas != null || datos.interaccionesReportadas != null) {
      throw new ValidationError(
        "Las cifras de este formato se leen de la plataforma, no se escriben a mano."
      );
    }
    if (!datos.url?.trim()) {
      throw new ValidationError("Pega el link de la publicación");
    }
    url = validarUrl(datos.url);
  }

  const perfil = servicio.campaignProfilePlatform.campaignProfile;

  // Un retirado no entrega: si se le registran links, o no estaba
  // retirado de verdad o el link es de otro.
  if (perfil.participacion !== "ACTIVO") {
    throw new ValidationError(
      "Este influencer está retirado de la campaña. Reactívalo antes de registrar entregas."
    );
  }

  // Tampoco entrega quien todavia espera el visto bueno: seria contenido
  // de un trabajo que aun no se ha encargado. La ficha ya no lo muestra
  // en Entregas, pero la regla vive aqui para que valga tambien por API.
  if (perfil.status === "PENDING") {
    throw new ValidationError(
      "Este influencer todavía espera aprobación: apruébalo antes de registrar entregas."
    );
  }

  if (perfil.campaign.status === "DRAFT") {
    throw new ValidationError(
      "La campaña todavía es un borrador: actívala antes de registrar entregas."
    );
  }

  // Solo se comprueba el duplicado cuando hay link. En los efimeros cada
  // fila es una emision distinta y repetir fecha es legitimo.
  if (url) {
    const existente = await prisma.campaignEntrega.findUnique({
      where: {
        campaignServiceId_url: { campaignServiceId: datos.campaignServiceId, url },
      },
      select: { id: true },
    });
    if (existente) {
      throw new ValidationError("Ese link ya está registrado en este formato");
    }
  }

  const entrega = await prisma.campaignEntrega.create({
    data: {
      campaignServiceId: datos.campaignServiceId,
      url,
      publicadoEn: datos.publicadoEn ?? null,
      notas: datos.notas?.trim() || null,
      esExtra: datos.esExtra ?? false,
      serviceTypeId: formato.id,
      registradoPorId: datos.usuarioId,
    },
    select: { id: true, url: true, entregadoEn: true },
  });

  if (datos.vistasReportadas != null || datos.interaccionesReportadas != null) {
    await registrarCifrasReportadas(
      entrega.id,
      {
        vistas: datos.vistasReportadas,
        interacciones: datos.interaccionesReportadas,
      },
      datos.usuarioId
    );
  }

  return entrega;
}

/**
 * Anota las vistas que reporto el creador de un contenido efimero.
 *
 * Crea una captura nueva en vez de corregir la anterior, igual que hace
 * el refresco automatico. Una historia se mira durante horas, asi que la
 * cifra del primer dia y la del tercero son datos distintos, no una
 * correccion; guardar las dos permite dibujar la curva y deja claro
 * quien dijo que y cuando.
 */
export async function registrarCifrasReportadas(
  entregaId: string,
  cifras: {
    vistas?: number | null;
    interacciones?: number | null;
    meGusta?: number | null;
    comentarios?: number | null;
  },
  usuarioId: string
) {
  const valida = (valor: number | null | undefined, nombre: string) => {
    if (valor == null) return;
    if (!Number.isFinite(valor) || valor < 0) {
      throw new ValidationError(`${nombre} debe ser un número igual o mayor que cero`);
    }
  };
  valida(cifras.vistas, "Las vistas");
  valida(cifras.interacciones, "Las interacciones");
  valida(cifras.meGusta, "Los me gusta");
  valida(cifras.comentarios, "Los comentarios");

  if (
    cifras.vistas == null &&
    cifras.interacciones == null &&
    cifras.meGusta == null &&
    cifras.comentarios == null
  ) {
    throw new ValidationError("Indica al menos una cifra");
  }

  const entrega = await prisma.campaignEntrega.findUnique({
    where: { id: entregaId },
    select: {
      id: true,
      url: true,
      serviceType: { select: { esEfimero: true } },
      campaignService: {
        select: {
          esCombo: true,
          profileService: {
            select: { serviceType: { select: { esEfimero: true, displayName: true } } },
          },
        },
      },
    },
  });
  if (!entrega) throw new NotFoundError("Entrega no encontrada");

  // El formato senalado al registrarla manda; si no lo hay, el
  // contratado. Un combo sin formato senalado no dice que es, asi que no
  // admite cifras a mano.
  const esEfimero = entrega.serviceType
    ? entrega.serviceType.esEfimero
    : !entrega.campaignService.esCombo &&
      (entrega.campaignService.profileService?.serviceType.esEfimero ?? false);

  // Una historia no se desglosa: su autor ve respuestas y reacciones en
  // un solo numero, asi que pedirle me gusta y comentarios por separado
  // seria pedir algo que nadie tiene delante.
  if (esEfimero && (cifras.meGusta != null || cifras.comentarios != null)) {
    throw new ValidationError(
      "Una historia no desglosa me gusta y comentarios: anota sus interacciones."
    );
  }
  // Y una publicacion con enlace si se desglosa: un total suelto no diria
  // cuantos fueron me gusta y cuantos comentarios.
  if (!esEfimero && cifras.interacciones != null) {
    throw new ValidationError(
      "Esta publicación desglosa sus interacciones: anota me gusta y comentarios."
    );
  }
  // Las publicaciones CON enlace tambien admiten cifras a mano. Las lee
  // Apify, pero cuando Apify no puede leerlas —sin credito, la cuenta
  // privada, un actor caido— la campana se quedaba sin datos y el
  // informe al cliente con ellos. Lo anotado entra como una captura mas,
  // REPORTADA, de modo que se ve que lo dijo una persona; y si Apify
  // vuelve a leerla, su captura es mas reciente y manda.

  // La cifra que NO se anota ahora se arrastra de la ultima captura.
  //
  // Manda la ultima captura de cada entrega, asi que crear una con las
  // vistas vacias porque solo se estaban anotando interacciones borraria
  // de las graficas unas vistas que si se sabian. Una captura describe el
  // estado completo de la publicacion en ese momento, no el ultimo
  // teclazo.
  const ultima = await prisma.campaignEntregaMetrica.findFirst({
    where: { entregaId },
    orderBy: { capturadoEn: "desc" },
    select: {
      vistas: true,
      interacciones: true,
      meGusta: true,
      comentarios: true,
      compartidos: true,
      reposteos: true,
      guardados: true,
    },
  });
  const nueva = (valor: number | null | undefined, anterior: number | null | undefined) =>
    valor != null ? Math.round(valor) : (anterior ?? null);

  return prisma.campaignEntregaMetrica.create({
    data: {
      entregaId,
      vistas: nueva(cifras.vistas, ultima?.vistas),
      interacciones: nueva(cifras.interacciones, ultima?.interacciones),
      meGusta: nueva(cifras.meGusta, ultima?.meGusta),
      comentarios: nueva(cifras.comentarios, ultima?.comentarios),
      // Lo que no se escribe aqui tambien se arrastra: sin esto, anotar
      // las vistas de un TikTok borraria de la grafica los compartidos
      // y reposteos que Apify si habia leido.
      compartidos: ultima?.compartidos ?? null,
      reposteos: ultima?.reposteos ?? null,
      guardados: ultima?.guardados ?? null,
      origen: "REPORTADA",
      reportadaPorId: usuarioId,
    },
    select: {
      id: true,
      vistas: true,
      interacciones: true,
      meGusta: true,
      comentarios: true,
      capturadoEn: true,
    },
  });
}

/** Corrige un link ya registrado. */
export async function actualizarEntrega(
  id: string,
  datos: {
    url?: string;
    publicadoEn?: Date | null;
    notas?: string | null;
    esExtra?: boolean;
    /** Que formato se publico. Manda sobre el contratado. */
    serviceTypeId?: string | null;
    /**
     * A que formato contratado cuenta la entrega.
     *
     * Cambia cuando se corrige la red: el contenido estaba anotado bajo
     * el Reel de Instagram y en realidad era el Video de TikTok. Solo
     * puede moverse dentro del mismo influencer y la misma campana;
     * fuera de ahi seria atribuirle a alguien el trabajo de otro.
     */
    campaignServiceId?: string;
  }
) {
  const SELECCION_SERVICIO = {
    id: true,
    esCombo: true,
    profileService: {
      select: { serviceType: { select: { esEfimero: true, displayName: true } } },
    },
    campaignProfilePlatform: {
      select: {
        campaignProfileId: true,
        campaignProfile: { select: { profileId: true } },
        socialAccount: {
          select: {
            platformId: true,
            platform: { select: { name: true, displayName: true } },
          },
        },
      },
    },
  } as const;

  const entrega = await prisma.campaignEntrega.findUnique({
    where: { id },
    select: {
      id: true,
      campaignServiceId: true,
      serviceType: {
        select: { platform: { select: { name: true, displayName: true } } },
      },
      campaignService: { select: SELECCION_SERVICIO },
    },
  });
  if (!entrega) throw new NotFoundError("Entrega no encontrada");

  // A que formato contratado cuenta despues del cambio.
  let servicio = entrega.campaignService;
  if (datos.campaignServiceId && datos.campaignServiceId !== entrega.campaignServiceId) {
    const destino = await prisma.campaignService.findUnique({
      where: { id: datos.campaignServiceId },
      select: SELECCION_SERVICIO,
    });
    if (!destino) throw new NotFoundError("Formato no encontrado");
    // Mismo influencer en la misma campana: mover el contenido a otro
    // seria atribuirle a alguien el trabajo de otro, y cambiaria lo
    // que cada uno tiene entregado.
    if (
      destino.campaignProfilePlatform.campaignProfileId !==
      entrega.campaignService.campaignProfilePlatform.campaignProfileId
    ) {
      throw new ValidationError(
        "Una entrega solo se puede mover entre los formatos del mismo influencer."
      );
    }
    servicio = destino;
  }

  // Que formato se publico. Se resuelve contra el servicio de destino,
  // que es quien decide de que red tiene que ser.
  const formato =
    datos.serviceTypeId !== undefined
      ? await resolverFormato(datos.serviceTypeId, servicio)
      : null;

  const url =
    datos.url !== undefined && datos.url !== null && datos.url.trim()
      ? validarUrl(datos.url)
      : undefined;

  if (url) {
    const choque = await prisma.campaignEntrega.findUnique({
      where: { campaignServiceId_url: { campaignServiceId: servicio.id, url } },
      select: { id: true },
    });
    if (choque && choque.id !== id) {
      throw new ValidationError("Ese link ya está registrado en este formato");
    }
  }

  return prisma.campaignEntrega.update({
    where: { id },
    data: {
      ...(url !== undefined && { url }),
      ...(datos.publicadoEn !== undefined && { publicadoEn: datos.publicadoEn }),
      ...(datos.notas !== undefined && { notas: datos.notas?.trim() || null }),
      ...(datos.esExtra !== undefined && { esExtra: datos.esExtra }),
      ...(formato && { serviceTypeId: formato.id }),
      ...(servicio.id !== entrega.campaignServiceId && {
        campaignServiceId: servicio.id,
      }),
    },
    select: { id: true, url: true },
  });
}

/**
 * Borra un link. Se lleva por delante su historico de metricas, que sin
 * el link no significa nada.
 */
export async function eliminarEntrega(id: string) {
  const entrega = await prisma.campaignEntrega.findUnique({
    where: { id },
    select: { id: true, url: true },
  });
  if (!entrega) throw new NotFoundError("Entrega no encontrada");

  await prisma.campaignEntrega.delete({ where: { id } });
  return entrega;
}

/**
 * Pone la fecha tope de un formato.
 *
 * Va por formato y no por campana porque los plazos reales no son
 * uniformes: el reel puede vencer el dia del lanzamiento y las stories
 * una semana despues.
 */
export async function fijarFechaLimite(
  campaignServiceId: string,
  fecha: Date | null
) {
  const servicio = await prisma.campaignService.findUnique({
    where: { id: campaignServiceId },
    select: { id: true },
  });
  if (!servicio) throw new NotFoundError("Formato no encontrado");

  return prisma.campaignService.update({
    where: { id: campaignServiceId },
    data: { fechaLimite: fecha },
    select: { id: true, fechaLimite: true },
  });
}

/** Aplica la misma fecha a todos los formatos de una campana. */
export async function fijarFechaLimiteDeCampana(
  campaignId: string,
  fecha: Date | null
) {
  const { count } = await prisma.campaignService.updateMany({
    where: {
      campaignProfilePlatform: { campaignProfile: { campaignId } },
    },
    data: { fechaLimite: fecha },
  });
  return { formatosActualizados: count };
}

/**
 * Retira a un influencer de la campana.
 *
 * No se borra el registro: es historia comercial de lo que se llego a
 * acordar, y ademas sus entregas ya registradas siguen teniendo sentido.
 * Simplemente deja de sumar, liberando presupuesto.
 */
export async function retirarInfluencer(
  campaignProfileId: string,
  datos: { origen: OrigenRetiro; motivo?: string | null }
) {
  const perfil = await prisma.campaignProfile.findUnique({
    where: { id: campaignProfileId },
    select: {
      id: true,
      participacion: true,
      campaign: { select: { id: true, name: true, status: true } },
      profile: { select: { id: true, name: true } },
    },
  });
  if (!perfil) throw new NotFoundError("Influencer no encontrado en la campaña");

  if (perfil.participacion === "RETIRADO") {
    throw new ValidationError("Este influencer ya estaba retirado");
  }

  if (perfil.campaign.status === "COMPLETED" || perfil.campaign.status === "CANCELLED") {
    throw new ValidationError(
      "La campaña ya está cerrada: no se puede cambiar quién participó en ella"
    );
  }

  const actualizado = await prisma.campaignProfile.update({
    where: { id: campaignProfileId },
    data: {
      participacion: "RETIRADO",
      origenRetiro: datos.origen,
      motivoRetiro: datos.motivo?.trim() || null,
      retiradoEn: new Date(),
    },
    select: { id: true, participacion: true, retiradoEn: true },
  });

  return { ...actualizado, campana: perfil.campaign, influencer: perfil.profile };
}

/** Devuelve a un influencer a la campana, por si el retiro fue un error. */
export async function reactivarInfluencer(campaignProfileId: string) {
  const perfil = await prisma.campaignProfile.findUnique({
    where: { id: campaignProfileId },
    select: {
      id: true,
      participacion: true,
      campaign: { select: { id: true, name: true, status: true } },
      profile: { select: { id: true, name: true } },
    },
  });
  if (!perfil) throw new NotFoundError("Influencer no encontrado en la campaña");

  if (perfil.participacion === "ACTIVO") {
    throw new ValidationError("Este influencer ya está activo");
  }

  if (perfil.campaign.status === "COMPLETED" || perfil.campaign.status === "CANCELLED") {
    throw new ValidationError(
      "La campaña ya está cerrada: no se puede cambiar quién participó en ella"
    );
  }

  const actualizado = await prisma.campaignProfile.update({
    where: { id: campaignProfileId },
    data: {
      participacion: "ACTIVO",
      origenRetiro: null,
      motivoRetiro: null,
      retiradoEn: null,
    },
    select: { id: true, participacion: true },
  });

  return { ...actualizado, campana: perfil.campaign, influencer: perfil.profile };
}

/**
 * Que le falta a una campana para poder cerrarse.
 *
 * Devuelve una lista de pendientes por influencer en vez de un booleano:
 * "no se puede completar" sin decir quien falta obliga a buscarlo a mano
 * por toda la ficha.
 *
 * Los retirados no se miran: ya no deben nada.
 */
export async function entregasPendientesDeCampana(campaignId: string): Promise<
  { influencer: string; entregados: number; esperados: number }[]
> {
  const perfiles = await prisma.campaignProfile.findMany({
    // Aprobados y activos. Un PENDING reclamaria formatos que nadie
    // puede entregar —no se le pueden registrar entregas hasta que el
    // cliente lo apruebe—, y la campana no podria cerrarse jamas por
    // culpa de una propuesta que quedo sin contestar.
    where: { campaignId, participacion: "ACTIVO", status: { not: "PENDING" } },
    select: {
      profile: { select: { name: true } },
      platforms: {
        select: {
          services: {
            select: {
              quantity: true,
              esCombo: true,
              // Lo extra no cuenta para cerrar. Es contenido de mas,
              // fuera de lo contratado, y darlo por entregado dejaria
              // cerrar una campana con el trabajo encargado sin hacer:
              // basta con que el creador publique algo por su cuenta en
              // una red donde no se le contrato nada.
              _count: { select: { entregas: { where: { esExtra: false } } } },
            },
          },
        },
      },
    },
  });

  const pendientes: { influencer: string; entregados: number; esperados: number }[] = [];

  for (const perfil of perfiles) {
    let entregados = 0;
    let esperados = 0;
    for (const plataforma of perfil.platforms) {
      for (const servicio of plataforma.services) {
        esperados += unidadesEsperadas(servicio);
        entregados += Math.min(servicio._count.entregas, unidadesEsperadas(servicio));
      }
    }
    if (entregados < esperados) {
      pendientes.push({ influencer: perfil.profile.name, entregados, esperados });
    }
  }

  return pendientes;
}

/**
 * Nivel de cumplimiento historico de un influencer, en todas sus
 * campanas. Alimenta la ficha del perfil y la decision de volver a
 * contratarlo.
 */
export async function formatosHistoricosDeInfluencer(profileId: string) {
  return prisma.campaignService.findMany({
    where: {
      campaignProfilePlatform: {
        campaignProfile: { profileId, participacion: "ACTIVO" },
      },
      fechaLimite: { not: null },
    },
    select: {
      quantity: true,
      esCombo: true,
      fechaLimite: true,
      entregas: { select: { entregadoEn: true } },
    },
  });
}

/**
 * Anota a mano las cifras que ningun scraper puede leer.
 *
 * El alcance solo lo mide Instagram y solo lo ve el autor en su propio
 * panel; los compartidos y los reposteos Instagram no los publica en
 * absoluto. Se escriben sobre la entrega y se corrigen las veces que
 * haga falta, a diferencia de las cifras de una historia, que son
 * capturas: alli cada anotacion es un dato nuevo de una publicacion que
 * sigue viva, y aqui es el mismo dato mejor sabido.
 */
export async function actualizarCifrasDeEntrega(
  entregaId: string,
  cifras: {
    alcance?: number | null;
    compartidos?: number | null;
    reposteos?: number | null;
  }
) {
  const entrega = await prisma.campaignEntrega.findUnique({
    where: { id: entregaId },
    select: {
      id: true,
      serviceType: {
        select: {
          esEfimero: true,
          platform: { select: { name: true, displayName: true } },
        },
      },
      campaignService: {
        select: {
          esCombo: true,
          profileService: { select: { serviceType: { select: { esEfimero: true } } } },
          campaignProfilePlatform: {
            select: {
              socialAccount: { select: { platform: { select: { name: true, displayName: true } } } },
              campaignProfile: {
                select: {
                  campaign: { select: { id: true, name: true, status: true } },
                  profile: { select: { name: true } },
                },
              },
            },
          },
        },
      },
    },
  });
  if (!entrega) throw new NotFoundError("Entrega no encontrada");

  const cpp = entrega.campaignService.campaignProfilePlatform;
  const campana = cpp.campaignProfile.campaign;

  // Una campana cerrada o cancelada es historia comercial: sus cifras
  // son las que se le entregaron al cliente, y cambiarlas despues
  // reescribiria lo que ya se reporto.
  if (campana.status === "COMPLETED" || campana.status === "CANCELLED") {
    throw new ValidationError(
      "La campaña ya está cerrada: sus cifras no se pueden editar."
    );
  }

  // El formato senalado al registrar manda sobre el contratado, igual
  // que en el resto de reglas de entregas.
  const esEfimero = entrega.serviceType
    ? entrega.serviceType.esEfimero
    : !entrega.campaignService.esCombo &&
      (entrega.campaignService.profileService?.serviceType.esEfimero ?? false);

  // La red de la PIEZA, no la de la cuenta contratada: un creador
  // contratado por YouTube puede publicar un Reel en Instagram, y la
  // pantalla ya decide con esa red. Validar aqui con la de la cuenta
  // rechazaba los reposteos de ese Reel diciendo «no aplican en YouTube».
  const red = entrega.serviceType?.platform ?? cpp.socialAccount.platform;
  const esInstagram = red.name.toLowerCase() === "instagram";

  // El alcance ya no es solo de Instagram: TikTok lo da como "Total
  // espectadores". Son dos nombres para lo mismo y los dos solo los ve
  // el autor en su panel, que es justo por lo que esta cifra se teclea.
  const admiteAlcance = redAdmiteAlcance(red.name);

  // Los reposteos solo se anotan en Instagram.
  //
  // Decision de la agencia, no de las redes: TikTok si publica un
  // repostCount y el refresco diario lo sigue guardando, pero en la
  // aplicacion no se muestra ni se cuenta. En YouTube y Kick no existe
  // el concepto. Volver a mostrarlo es cambiar esta constante.
  if (cifras.reposteos != null && !esInstagram) {
    throw new ValidationError(
      `Los reposteos no aplican en ${red.displayName}.`
    );
  }
  // Ni en una historia de Instagram: no se repostea, se comparte.
  if (cifras.reposteos != null && esEfimero) {
    throw new ValidationError(
      "Una historia no se repostea: anota cuántas veces se compartió."
    );
  }

  if (cifras.alcance != null) {
    // Una historia no tiene alcance que anotar: lo que su autor ve es un
    // recuento de vistas, que ya se registra por otro camino.
    if (!admiteAlcance) {
      throw new ValidationError(
        `${red.displayName} no reporta alcance.`
      );
    }
    if (esEfimero) {
      throw new ValidationError(
        "Una historia no reporta alcance: anota sus vistas."
      );
    }
  }

  const datos: {
    alcance?: number | null;
    compartidosReportados?: number | null;
    reposteosReportados?: number | null;
    cifrasAnotadasEn: Date;
  } = { cifrasAnotadasEn: new Date() };
  if ("alcance" in cifras) datos.alcance = cifras.alcance ?? null;
  if ("compartidos" in cifras) datos.compartidosReportados = cifras.compartidos ?? null;
  if ("reposteos" in cifras) datos.reposteosReportados = cifras.reposteos ?? null;

  const actualizada = await prisma.campaignEntrega.update({
    where: { id: entregaId },
    data: datos,
    select: {
      id: true,
      alcance: true,
      compartidosReportados: true,
      reposteosReportados: true,
      cifrasAnotadasEn: true,
    },
  });

  // La auditoria la escribe la ruta, que es quien conoce la sesion.
  return {
    cifras: actualizada,
    campana: { id: campana.id, name: campana.name },
    influencer: cpp.campaignProfile.profile.name,
  };
}

/**
 * Devuelve a la campana a quien el cliente rechazo.
 *
 * Rechazo y retiro son dos ejes distintos —uno dice si el cliente lo
 * aprobo, el otro si sigue contratado— y hasta ahora solo se podia
 * deshacer el segundo. Pero un rechazo se renegocia: el cliente cambia
 * de opinion, o se ajusta el precio y entonces si lo quiere.
 *
 * Vuelve como PENDING, no como APPROVED. APPROVED significa "el cliente
 * dijo que si", y mercadeo no puede decir eso en su nombre: quedaria un
 * importe contratado que el cliente nunca acepto. Pendiente es lo que
 * de verdad pasa —esta propuesto otra vez y falta su respuesta— y se
 * resuelve como cualquier otro pendiente: con un enlace de aprobacion,
 * o aprobandolo la agencia a sabiendas, que eso ya se audita aparte.
 *
 * Se limpia tambien el retiro, porque al pasar a ACTIVE a los
 * rechazados se les retira automaticamente: si no, volveria aprobable
 * pero sin contar en la campana, que es medio volver.
 */
export async function devolverInfluencerRechazado(campaignProfileId: string) {
  const perfil = await prisma.campaignProfile.findUnique({
    where: { id: campaignProfileId },
    select: {
      id: true,
      status: true,
      participacion: true,
      rejectionReason: true,
      campaign: { select: { id: true, name: true, status: true } },
      profile: { select: { id: true, name: true } },
    },
  });
  if (!perfil) throw new NotFoundError("Influencer no encontrado en la campaña");

  if (perfil.status !== "REJECTED") {
    throw new ValidationError("Este influencer no está rechazado");
  }

  if (
    perfil.campaign.status === "COMPLETED" ||
    perfil.campaign.status === "CANCELLED"
  ) {
    throw new ValidationError(
      "La campaña ya está cerrada: no se puede cambiar quién participó en ella"
    );
  }

  const actualizado = await prisma.campaignProfile.update({
    where: { id: campaignProfileId },
    data: {
      status: "PENDING",
      rejectionReason: null,
      reviewedAt: null,
      // Vuelve a estar sin decidir: ni firma del cliente ni de la
      // agencia, o Revisiones nombraria a alguien por una decision que
      // ya no existe.
      revisadoPorId: null,
      decididoPorAgenciaId: null,
      // El rechazo del cliente lo habia retirado al activar la campana.
      participacion: "ACTIVO",
      origenRetiro: null,
      motivoRetiro: null,
      retiradoEn: null,
    },
    select: { id: true, status: true, participacion: true },
  });

  return {
    ...actualizado,
    campana: perfil.campaign,
    influencer: perfil.profile,
    /** Por que lo habia rechazado el cliente. Se pierde al limpiarlo. */
    motivoAnterior: perfil.rejectionReason,
  };
}
