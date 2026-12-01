"use client";

import { useState } from "react";
import { Check, Copy, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/**
 * El enlace publico del formulario de brief, listo para copiar.
 *
 * Se arma con el origen del navegador y no con una variable de entorno:
 * es el mismo dominio desde el que se esta usando la app, asi que en
 * produccion sale el de produccion y en local el de local, sin
 * configurar nada.
 */
export function CompartirBrief() {
  const [enlace, setEnlace] = useState("");
  const [copiado, setCopiado] = useState(false);
  const [error, setError] = useState(false);

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(enlace);
      setError(false);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      // Sin permiso de portapapeles (http, navegador antiguo): el campo
      // queda seleccionado para copiarlo a mano.
      setError(true);
    }
  };

  return (
    <Popover
      onOpenChange={(abierto) => {
        if (abierto) setEnlace(`${window.location.origin}/brief`);
        setCopiado(false);
        setError(false);
      }}
    >
      <PopoverTrigger asChild>
        <Button variant="outline">
          <Share2 className="mr-2 h-4 w-4" />
          Compartir brief
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(26rem,calc(100vw-2rem))] space-y-2">
        <p className="text-sm font-medium text-gray-900">Enlace del formulario</p>
        <p className="text-xs text-gray-500">
          Envíalo al cliente: lo abre sin cuenta y lo que envíe aparece en esta lista.
        </p>
        <div className="flex items-center gap-2">
          <Input
            readOnly
            value={enlace}
            onFocus={(e) => e.target.select()}
            className="text-sm"
            aria-label="Enlace del formulario de brief"
          />
          <Button
            size="icon"
            variant="outline"
            className="shrink-0"
            onClick={copiar}
            title={copiado ? "Copiado" : "Copiar enlace"}
            aria-label="Copiar enlace"
          >
            {copiado ? (
              <Check className="h-4 w-4 text-green-600" />
            ) : (
              <Copy className="h-4 w-4" />
            )}
          </Button>
        </div>
        {copiado && <p className="text-xs text-green-700">Enlace copiado.</p>}
        {error && (
          <p className="text-xs text-amber-700">
            No se pudo copiar automáticamente: selecciona el enlace y cópialo.
          </p>
        )}
      </PopoverContent>
    </Popover>
  );
}
