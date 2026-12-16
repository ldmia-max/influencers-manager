import { Link2Off } from "lucide-react";

/**
 * A donde va un enlace de acceso directo que ya no vale: caducado,
 * revocado, de un contacto desactivado o mal copiado. No dice cual —
 * ver la ruta /acceso/[token]— ni manda al login: quien recibe uno de
 * estos enlaces normalmente no tiene contrasena, y un formulario que no
 * puede rellenar solo le confundiria.
 */
export default function EnlaceNoValidoPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-gray-50 p-6">
      <div className="w-full max-w-md rounded-xl border border-gray-200 bg-white p-8 text-center shadow-sm">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-gray-100">
          <Link2Off className="h-6 w-6 text-gray-500" />
        </div>
        <h1 className="text-lg font-semibold text-gray-900">
          Este enlace ya no es válido
        </h1>
        <p className="mt-2 text-sm text-gray-600">
          Puede haber caducado o haber sido retirado. Pide uno nuevo a tu
          contacto en la agencia.
        </p>
      </div>
    </main>
  );
}
