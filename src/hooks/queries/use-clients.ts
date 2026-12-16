import { useQuery } from "@tanstack/react-query";
import { queryKeys } from "@/lib/query-keys";
import { apiGet } from "@/services/api";
import type { ClientDetail } from "@/models/client";
import { listarEnlacesDeAccesoDirecto } from "@/services/client";

export type { ClientDetail };

// =============================================================================
// Client Detail (client-side)
// =============================================================================

export function useClient(clientId: string | null) {
  return useQuery<ClientDetail>({
    queryKey: queryKeys.clients.detail(clientId!),
    queryFn: () => apiGet<ClientDetail>(`/api/clients/${clientId}`),
    enabled: !!clientId,
  });
}

/** Enlaces de acceso directo de un contacto. Solo se piden con el dialogo abierto. */
export function useEnlacesDeAccesoDirecto(
  clientId: string,
  contactoId: string,
  habilitado: boolean
) {
  return useQuery({
    queryKey: queryKeys.clients.enlacesDirectos(clientId, contactoId),
    queryFn: () => listarEnlacesDeAccesoDirecto(clientId, contactoId),
    enabled: habilitado,
  });
}
