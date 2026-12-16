"use client";

import { useState } from "react";
import { Check, Copy, Link2, Loader2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useEnlacesDeAccesoDirecto } from "@/hooks/queries/use-clients";
import {
  useCrearEnlaceDeAccesoDirecto,
  useRevocarEnlaceDeAccesoDirecto,
} from "@/hooks/mutations/use-client-mutations";

const fecha = (iso: string) =>
  new Date(iso).toLocaleString("es-CO", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

/**
 * Enlace de acceso directo al portal: el contacto lo abre y entra, sin
 * contrasena. Para casos excepcionales —un gerente que solo consulta—.
 *
 * El enlace completo se muestra UNA vez, al generarlo: solo se guarda su
 * hash, asi que no hay forma de recuperarlo. Si se pierde, se revoca y
 * se genera otro. La lista de abajo sirve para ver si se esta usando y
 * para retirarlo.
 */
export function EnlaceAccesoDirectoDialog({
  clientId,
  contactoId,
  contactoNombre,
}: {
  clientId: string;
  contactoId: string;
  contactoNombre: string;
}) {
  const [abierto, setAbierto] = useState(false);
  const [dias, setDias] = useState<7 | 30 | 90>(30);
  const [verTodas, setVerTodas] = useState(true);
  const [generado, setGenerado] = useState<{ url: string; expiresAt: string } | null>(
    null
  );
  const [copiado, setCopiado] = useState(false);

  const enlaces = useEnlacesDeAccesoDirecto(clientId, contactoId, abierto);
  const crear = useCrearEnlaceDeAccesoDirecto(clientId, contactoId);
  const revocar = useRevocarEnlaceDeAccesoDirecto(clientId, contactoId);

  const generar = () => {
    setCopiado(false);
    crear.mutate(
      { dias, verTodas },
      {
        onSuccess: (r) =>
          setGenerado({
            // El origen de la propia pagina: es el dominio publico con
            // el que se esta trabajando, sin depender de NEXTAUTH_URL.
            url: `${window.location.origin}${r.ruta}`,
            expiresAt: r.expiresAt,
          }),
      }
    );
  };

  const copiar = async () => {
    if (!generado) return;
    await navigator.clipboard.writeText(generado.url);
    setCopiado(true);
  };

  const quitar = (id: string) => {
    if (
      !window.confirm(
        "¿Revocar este enlace? Quien lo tenga dejará de poder entrar, también si ya está dentro."
      )
    ) {
      return;
    }
    revocar.mutate(id);
  };

  const error = crear.error?.message || revocar.error?.message;

  return (
    <Dialog
      open={abierto}
      onOpenChange={(v) => {
        setAbierto(v);
        // Al cerrar, el enlace en claro desaparece de la pantalla: no
        // debe quedarse a la vista en un dialogo que se reabre.
        if (!v) {
          setGenerado(null);
          setCopiado(false);
        }
      }}
    >
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm">
          <Link2 className="mr-2 h-4 w-4" />
          Acceso directo
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Enlace de acceso directo</DialogTitle>
          <DialogDescription>
            {contactoNombre} entra al portal con solo abrir el enlace, sin
            contraseña. Es de <strong>solo consulta</strong>: con él no se
            puede aprobar ni rechazar.
          </DialogDescription>
        </DialogHeader>

        {generado ? (
          <div className="space-y-3 rounded-lg border border-green-200 bg-green-50 p-3">
            <p className="text-sm font-medium text-green-900">
              Enlace generado. Cópialo ahora: por seguridad no se vuelve a
              mostrar.
            </p>
            <div className="flex gap-2">
              <Input
                readOnly
                value={generado.url}
                onFocus={(e) => e.currentTarget.select()}
                className="bg-white font-mono text-xs"
              />
              <Button type="button" size="sm" onClick={copiar}>
                {copiado ? (
                  <Check className="h-4 w-4" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
              </Button>
            </div>
            <p className="text-xs text-green-800">
              Caduca el {fecha(generado.expiresAt)}. Compártelo solo con{" "}
              {contactoNombre}: quien lo tenga entra a su nombre.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="dias-enlace">Duración</Label>
              <select
                id="dias-enlace"
                value={dias}
                onChange={(e) => setDias(Number(e.target.value) as 7 | 30 | 90)}
                className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs"
              >
                <option value={7}>7 días</option>
                <option value={30}>30 días</option>
                <option value={90}>90 días</option>
              </select>
            </div>
            <div className="flex items-start justify-between gap-4 rounded-lg bg-gray-50 p-3">
              <div>
                <Label htmlFor="ver-todas">Ver todas las campañas de la empresa</Label>
                <p className="text-xs text-gray-500">
                  Apagado, solo ve las campañas en las que figura como
                  contacto, igual que con su contraseña.
                </p>
              </div>
              <Switch id="ver-todas" checked={verTodas} onCheckedChange={setVerTodas} />
            </div>
            <Button
              type="button"
              className="w-full"
              onClick={generar}
              disabled={crear.isPending}
            >
              {crear.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Generar enlace
            </Button>
          </div>
        )}

        {error && <p className="text-sm text-red-600">{error}</p>}

        <div className="space-y-2 border-t pt-3">
          <p className="text-sm font-medium text-gray-700">Enlaces emitidos</p>
          {enlaces.isLoading ? (
            <p className="text-xs text-gray-500">Cargando…</p>
          ) : !enlaces.data?.length ? (
            <p className="text-xs text-gray-500">Ninguno todavía.</p>
          ) : (
            <ul className="max-h-56 space-y-2 overflow-y-auto">
              {enlaces.data.map((e) => (
                <li
                  key={e.id}
                  className="flex items-start justify-between gap-3 rounded-md border px-3 py-2 text-xs"
                >
                  <div className="min-w-0 space-y-0.5 text-gray-600">
                    <p>
                      <span
                        className={
                          e.vigente ? "font-medium text-green-700" : "text-gray-400"
                        }
                      >
                        {e.vigente
                          ? "Vigente"
                          : e.revocadoEn
                            ? "Revocado"
                            : "Caducado"}
                      </span>
                      {" · "}
                      {e.verTodas ? "todas las campañas" : "solo sus campañas"}
                    </p>
                    <p>
                      Creado el {fecha(e.createdAt)}
                      {e.creadoPor ? ` por ${e.creadoPor.name ?? e.creadoPor.email}` : ""}
                    </p>
                    <p>
                      {e.revocadoEn
                        ? `Revocado el ${fecha(e.revocadoEn)}`
                        : `Caduca el ${fecha(e.expiresAt)}`}
                    </p>
                    <p>
                      {e.usos === 0
                        ? "Sin usar"
                        : `Abierto ${e.usos} ${e.usos === 1 ? "vez" : "veces"}, la última el ${fecha(e.ultimoUsoEn!)}`}
                    </p>
                  </div>
                  {e.vigente && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="shrink-0 text-red-600 hover:text-red-700"
                      onClick={() => quitar(e.id)}
                      disabled={revocar.isPending}
                    >
                      Revocar
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
