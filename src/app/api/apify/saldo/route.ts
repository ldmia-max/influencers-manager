import { NextResponse } from "next/server";
import { saldoApify } from "@/data-access/consumo-apify";
import { exigirPermiso } from "@/lib/api-guard";

/**
 * GET /api/apify/saldo
 *
 * Lo gastado y el tope del plan de Apify en el ciclo actual, para la
 * barra del menu. Solo administracion y mercadeo (`consumoApify:leer`).
 * El token de Apify no sale del servidor: el navegador pregunta aqui.
 */
export async function GET() {
  const sesion = await exigirPermiso("consumoApify", "leer");
  if (sesion instanceof NextResponse) return sesion;

  const saldo = await saldoApify();
  if (!saldo) {
    return NextResponse.json(
      { error: "No se pudo leer el saldo de Apify" },
      { status: 503 }
    );
  }
  return NextResponse.json(saldo);
}
