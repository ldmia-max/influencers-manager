import { useQuery } from "@tanstack/react-query";
import { queryKeys } from "@/lib/query-keys";
import { obtenerSaldoApify } from "@/services/apify";

/**
 * Saldo de Apify para la barra del menu. Se vuelve a pedir cada cinco
 * minutos y al volver a la pestana; el servidor lo tiene en cache unos
 * minutos y lo invalida cuando se anota un consumo.
 */
export function useSaldoApify(habilitado: boolean) {
  return useQuery({
    queryKey: queryKeys.apify.saldo,
    queryFn: obtenerSaldoApify,
    enabled: habilitado,
    refetchInterval: 5 * 60 * 1000,
    staleTime: 60 * 1000,
    retry: false,
  });
}
