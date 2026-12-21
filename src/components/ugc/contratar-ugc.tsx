"use client";

import { useEffect, useMemo, useState } from "react";
import { Loader2, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CampaignWizardProvider } from "@/contexts/campaign-wizard-context";
import { useCampaignWizardStore } from "@/stores/campaign-wizard-store";
import { periodoDeImputacion } from "@/lib/campaign-utils";
import { useProfileFilters } from "@/hooks/use-profile-filters";
import { useProfileConfigs } from "@/hooks/use-profile-configs";
import { CampaignStepProfiles } from "@/components/campaigns/campaign-step-profiles";
import { formatNumber } from "@/lib/format";
import { apiPost } from "@/services/api";
import type { ProfileWithServices } from "@/models/campaign";

/**
 * "Añadir influencer" de la seccion UGC.
 *
 * Reutiliza el paso de perfiles del editor de campanas —el mismo
 * buscador, la misma configuracion de formatos y combos— igual que el
 * boton de la ficha de campana, para que elegir a un creador funcione
 * igual en toda la aplicacion. Dos diferencias:
 *
 * - Margen cero. El UGC lo paga la agencia y no se le cobra a nadie: los
 *   precios que se ven son el coste.
 * - Hay que decir para que cliente es. Es lo unico que pide este modal
 *   ademas del perfil, y sin el no se guarda.
 *
 * Elegir varios perfiles crea una contratacion por cada uno, cada una
 * con su fila en Pagos.
 */
export function ContratarUgc({
  profiles,
  clientes,
}: {
  /** Solo perfiles UGC o BOTH: el servidor ya los filtro. */
  profiles: ProfileWithServices[];
  clientes: { id: string; nombre: string }[];
}) {
  const [abierto, setAbierto] = useState(false);
  const [clienteId, setClienteId] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filters = useProfileFilters(profiles);
  useProfileConfigs(profiles, filters);

  const profileConfigs = useCampaignWizardStore((s) => s.profileConfigs);
  const selectedProfileIds = useCampaignWizardStore((s) => s.selectedProfileIds);
  const total = useCampaignWizardStore((s) => s.getTotalServicesPrice());
  const reset = useCampaignWizardStore((s) => s.reset);

  // El asistente arranca vacio y sin margen cada vez que se abre: lo que
  // hubiera quedado de una campana no puede colarse en un contrato UGC.
  useEffect(() => {
    if (!abierto) return;
    reset();
    useCampaignWizardStore.setState({
      campaignId: undefined,
      markup: 0,
      selectedProfileIds: [],
      profileConfigs: [],
      formData: {
        name: "",
        description: "",
        clientId: "",
        clientContactId: "",
        clientContactIds: [],
        budget: "0",
        startDate: "",
        endDate: "",
        // CampaignData lo exige; aqui no viaja a ningun sitio.
        mes: String(periodoDeImputacion().mes),
        anio: String(periodoDeImputacion().anio),
      },
      currentStep: 2,
      showFilters: true,
    });
  }, [abierto, reset]);

  /** Lo elegido, en la forma que espera el API. */
  const aEnviar = useMemo(() => {
    return profileConfigs
      .filter((c) => selectedProfileIds.includes(c.profileId))
      .map((c) => ({
        profileId: c.profileId,
        platforms: c.platforms
          .filter((p) => p.selected)
          .map((p) => ({
            socialAccountId: p.socialAccountId,
            services: p.services
              .filter((s) => (s.esCombo ? s.basePrice > 0 : s.quantity > 0))
              .map((s) =>
                s.esCombo
                  ? {
                      quantity: 1,
                      esCombo: true,
                      comboPrecio: s.basePrice,
                      comboDescripcion: s.comboDescripcion,
                    }
                  : {
                      profileServiceId: s.profileServiceId ?? undefined,
                      quantity: s.quantity,
                    }
              ),
          }))
          .filter((p) => p.services.length > 0),
      }))
      .filter((c) => c.platforms.length > 0);
  }, [profileConfigs, selectedProfileIds]);

  const contratar = async () => {
    if (!clienteId) {
      setError("Elige el cliente para el que se contrata");
      return;
    }
    if (aEnviar.length === 0) {
      setError("Selecciona al menos un perfil con sus formatos");
      return;
    }
    setGuardando(true);
    setError(null);
    try {
      // Uno por uno: si el segundo falla, el primero ya quedo guardado y
      // el mensaje dice cual fue.
      for (const perfil of aEnviar) {
        await apiPost("/api/ugc", { ...perfil, clientId: clienteId });
      }
      setAbierto(false);
      reset();
      // Recarga de verdad: `router.refresh()` no repinta en produccion, y
      // la contratacion nueva cambia la General, las cartas y Pagos.
      window.location.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo contratar");
    } finally {
      setGuardando(false);
    }
  };

  return (
    <>
      <Button
        onClick={() => {
          setError(null);
          setClienteId("");
          setAbierto(true);
        }}
      >
        <UserPlus className="mr-2 h-4 w-4" />
        Añadir influencer
      </Button>

      <Dialog open={abierto} onOpenChange={setAbierto}>
        <DialogContent className="flex h-[92vh] max-w-[95vw] flex-col gap-0 p-0 xl:max-w-[1400px]">
          <DialogHeader className="border-b px-6 py-4">
            <DialogTitle>Contratar creador UGC</DialogTitle>
            <DialogDescription>
              Elige el cliente y los formatos. Los precios son el coste, sin
              margen: el UGC lo paga la agencia y el cliente no lo ve.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-wrap items-center gap-3 border-b bg-gray-50 px-6 py-3">
            <span className="text-sm font-medium text-gray-700">Cliente</span>
            <Select value={clienteId} onValueChange={setClienteId}>
              <SelectTrigger className="h-9 w-72 bg-white">
                <SelectValue placeholder="¿Para qué cliente es?" />
              </SelectTrigger>
              <SelectContent>
                {clientes.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.nombre}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {error && (
            <div className="mx-6 mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              {error}
            </div>
          )}

          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
            <CampaignWizardProvider
              value={{
                profiles,
                filters,
                // El resto del contexto no aplica: aqui no hay pasos ni
                // guardado de asistente.
                clients: [],
                currentStatus: "ACTIVE",
                onSave: () => {},
                onActivateDirectly: () => {},
                onPrevious: () => {},
                onNext: () => {},
                onCancel: () => setAbierto(false),
              }}
            >
              <CampaignStepProfiles />
            </CampaignWizardProvider>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t px-6 py-4">
            <span className="text-sm">
              <span className="text-xs text-gray-500">Valor seleccionado</span>
              <span className="ml-2 font-semibold text-gray-900">
                ${formatNumber(Math.round(total))}
              </span>
              {aEnviar.length > 1 && (
                <span className="ml-2 text-xs text-gray-500">
                  ({aEnviar.length} contrataciones)
                </span>
              )}
            </span>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setAbierto(false)}>
                Cancelar
              </Button>
              <Button
                onClick={contratar}
                disabled={guardando || aEnviar.length === 0 || !clienteId}
              >
                {guardando && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {aEnviar.length > 1
                  ? `Contratar ${aEnviar.length} perfiles`
                  : "Contratar"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
