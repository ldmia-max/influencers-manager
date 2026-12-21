"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SaldoApify } from "@/components/layout/saldo-apify";
import type { UserRole } from "@prisma/client";
import { puede, type Recurso, type Rol } from "@/lib/permissions";

interface SidebarProps {
  role: UserRole;
}

/**
 * El menu, con el recurso del que depende cada opcion.
 *
 * Se filtra con la misma tabla que autoriza las rutas, en vez de
 * enumerar roles aqui: un rol nuevo no obliga a tocar el menu, y no
 * puede quedar una opcion visible que al pulsarla responda 403.
 * `null` es para lo que ve cualquiera que haya entrado.
 */
const NAV: { href: string; label: string; icon: string; recurso: Recurso | null }[] = [
  { href: "/dashboard", label: "Dashboard", icon: "home", recurso: null },
  { href: "/profiles", label: "Perfiles", icon: "users", recurso: "perfiles" },
  { href: "/busqueda-ia", label: "Búsqueda IA", icon: "sparkles", recurso: "busquedaIa" },
  { href: "/categories", label: "Categorías", icon: "tag", recurso: "categorias" },
  { href: "/clients", label: "Clientes", icon: "building", recurso: "clientes" },
  { href: "/campaigns", label: "Campañas", icon: "megaphone", recurso: "campanas" },
  { href: "/briefs", label: "Briefs", icon: "file-text", recurso: "briefs" },
  { href: "/ugc", label: "UGC", icon: "video", recurso: "ugc" },
  { href: "/pagos", label: "Pagos", icon: "wallet", recurso: "pagos" },
];

/** Las opciones que ese rol puede abrir. */
export function navDe(rol: Rol) {
  return NAV.filter((n) => n.recurso === null || puede(rol, n.recurso, "leer"));
}

export const adminNavItems = [
  { href: "/admin/users", label: "Usuarios", icon: "user-cog" },
  { href: "/admin/platforms", label: "Plataformas", icon: "share" },
  { href: "/admin/service-types", label: "Formatos", icon: "layers" },
  { href: "/admin/locations", label: "Ubicación", icon: "globe" },
  { href: "/admin/reach-ranges", label: "Alcance", icon: "target" },
  { href: "/admin/auditoria", label: "Auditoría", icon: "shield" },
];

/**
 * Si la ruta actual pertenece a esta opcion del menu.
 *
 * Por segmento completo y no por igualdad: dentro de una campana la
 * ruta es /campaigns/<id>, y con una comparacion exacta el menu se
 * quedaba sin nada marcado justo cuando mas falta hace saber donde
 * esta uno. Es la misma regla que usa RUTAS_PRIVADAS para no confundir
 * /brief con /briefs.
 */
export function esRutaActiva(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(href + "/");
}

const claseOpcion = (activa: boolean) =>
  cn(
    "flex shrink-0 items-center gap-2 whitespace-nowrap rounded-md px-3 py-2 text-sm font-medium transition-colors",
    activa
      ? "bg-marca text-white"
      : "text-gray-600 hover:bg-accent hover:text-accent-foreground"
  );

/**
 * El menu en una franja bajo la cabecera, en lugar de la columna lateral.
 *
 * La columna se comia 16rem de ancho en cada pagina, y las tablas
 * anchas —la de pagos sobre todo— no cabian y obligaban a desplazarse
 * de lado. Si en una pantalla mediana las opciones no caben, se desplaza
 * la franja, no la pagina. En movil sigue el menu de la hamburguesa.
 */
export function MenuSuperior({ role }: SidebarProps) {
  const pathname = usePathname();
  const enAdmin = adminNavItems.some((i) => esRutaActiva(pathname, i.href));

  return (
    <nav className="hidden border-b border-gray-200 bg-white md:block">
      <div className="flex items-center gap-1 overflow-x-auto px-4 py-2 md:px-6">
        {navDe(role).map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className={claseOpcion(esRutaActiva(pathname, item.href))}
          >
            <NavIcon name={item.icon} />
            {item.label}
          </Link>
        ))}

        {role === "ADMIN" && (
          <>
            <span className="mx-2 h-6 w-px shrink-0 bg-gray-200" />
            <DropdownMenu>
              <DropdownMenuTrigger className={claseOpcion(enAdmin)}>
                <NavIcon name="user-cog" />
                Administración
                <ChevronDown className="h-4 w-4" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-52">
                {adminNavItems.map((item) => (
                  <DropdownMenuItem key={item.href} asChild>
                    <Link
                      href={item.href}
                      className={cn(
                        "flex cursor-pointer items-center gap-2",
                        esRutaActiva(pathname, item.href) && "font-semibold text-marca"
                      )}
                    >
                      <NavIcon name={item.icon} />
                      {item.label}
                    </Link>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        )}

        <SaldoApify role={role} className="ml-auto" />
      </div>
    </nav>
  );
}

export function NavIcon({ name }: { name: string }) {
  const icons: Record<string, React.ReactNode> = {
    home: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
      </svg>
    ),
    users: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
      </svg>
    ),
    sparkles: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z" />
      </svg>
    ),
    tag: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />
      </svg>
    ),
    video: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
      </svg>
    ),
    wallet: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 10h18M3 10a2 2 0 012-2h14a2 2 0 012 2m-18 0v8a2 2 0 002 2h14a2 2 0 002-2v-8m-5 4h2" />
      </svg>
    ),
    shield: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
      </svg>
    ),
    "user-cog": (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
      </svg>
    ),
    share: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z" />
      </svg>
    ),
    layers: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
      </svg>
    ),
    building: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
      </svg>
    ),
    megaphone: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5.882V19.24a1.76 1.76 0 01-3.417.592l-2.147-6.15M18 13a3 3 0 100-6M5.436 13.683A4.001 4.001 0 017 6h1.832c4.1 0 7.625-1.234 9.168-3v14c-1.543-1.766-5.067-3-9.168-3H7a3.988 3.988 0 01-1.564-.317z" />
      </svg>
    ),
    "file-text": (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
      </svg>
    ),
    globe: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3.055 11H5a2 2 0 012 2v1a2 2 0 002 2 2 2 0 012 2v2.945M8 3.935V5.5A2.5 2.5 0 0010.5 8h.5a2 2 0 012 2 2 2 0 104 0 2 2 0 012-2h1.064M15 20.488V18a2 2 0 012-2h3.064M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    ),
    target: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <circle cx="12" cy="12" r="10" strokeWidth={2} />
        <circle cx="12" cy="12" r="6" strokeWidth={2} />
        <circle cx="12" cy="12" r="2" strokeWidth={2} />
      </svg>
    ),
  };

  return icons[name] || null;
}
