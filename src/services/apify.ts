import { apiGet } from "./api";

export interface SaldoApify {
  gastadoUsd: number;
  limiteUsd: number;
  cicloInicio: string;
  cicloFin: string;
}

export function obtenerSaldoApify(): Promise<SaldoApify> {
  return apiGet<SaldoApify>("/api/apify/saldo");
}
