"use client";

import Link, { useLinkStatus } from "next/link";
import { Loader2, Megaphone } from "lucide-react";

/**
 * El nombre de la campana en la lista, que abre su ficha.
 *
 * `prefetch={false}` no es opcional: con la precarga activa, el router
 * precargaba la ficha al entrar en pantalla o al pasar el raton, y esa
 * precarga dejaba la navegacion muerta —el clic no llevaba a ninguna
 * parte y en la red solo se veia un 200 que no pintaba nada—. Por eso
 * el enlace vivia antes escondido en un menu de Acciones.
 *
 * Sin precarga, el clic espera al servidor antes de mostrar nada, y la
 * ficha es pesada. El icono pasa a ser un spinner en el mismo instante
 * del clic (useLinkStatus) para que se note que algo esta pasando.
 */
export function EnlaceCampana({ id, nombre }: { id: string; nombre: string }) {
  return (
    <Link
      href={`/campaigns/${id}`}
      prefetch={false}
      className="flex items-center gap-2 text-gray-900 hover:text-blue-700 hover:underline"
    >
      <IconoEstado />
      {nombre}
    </Link>
  );
}

function IconoEstado() {
  // Solo funciona dentro de un <Link>: lee el estado de ese enlace.
  const { pending } = useLinkStatus();
  return pending ? (
    <Loader2
      className="h-4 w-4 shrink-0 animate-spin text-blue-600"
      aria-label="Abriendo campaña"
    />
  ) : (
    <Megaphone className="h-4 w-4 shrink-0 text-gray-400" />
  );
}
