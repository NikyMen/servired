"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { SVGProps } from "react";
import {
  SearchIcon,
  ClipboardIcon,
  BriefcaseIcon,
  ChatIcon,
  GridIcon,
  MapPinIcon,
} from "@/components/icons";
import { NoLeidosBadge, useNoLeidos } from "@/components/NoLeidos";
import type { Mode } from "@/lib/types";

type Item = {
  href: string;
  label: string;
  icon: (p: SVGProps<SVGSVGElement>) => React.JSX.Element;
  exact?: boolean;
  /** Lleva el globito de mensajes sin leer. */
  noLeidos?: boolean;
};

const clientItems: Item[] = [
  { href: "/", label: "Buscar", icon: SearchIcon, exact: true },
  { href: "/mapa", label: "Mapa", icon: MapPinIcon },
  { href: "/solicitudes", label: "Solicitudes", icon: ClipboardIcon },
  // El maletín es el de empleo: «Propuestas» pasó al menú de la foto de perfil.
  { href: "/mi-cv", label: "Crear mi CV", icon: BriefcaseIcon },
  { href: "/mensajes", label: "Mensajes", icon: ChatIcon, noLeidos: true },
];

const proItems: Item[] = [
  { href: "/pro", label: "Panel", icon: GridIcon, exact: true },
  { href: "/pro/solicitudes", label: "Solicitudes", icon: ClipboardIcon },
  { href: "/pro/mi-cv", label: "Crear mi CV", icon: BriefcaseIcon },
  { href: "/pro/mensajes", label: "Mensajes", icon: ChatIcon, noLeidos: true },
];

/* Tailwind no puede armar la clase en tiempo de ejecución: las columnas van
   escritas enteras o la purga se las lleva. */
const COLUMNAS: Record<number, string> = { 2: "grid-cols-2", 3: "grid-cols-3", 4: "grid-cols-4", 5: "grid-cols-5" };

/** Barra de pestañas inferior, solo móvil. En desktop navega el header. */
export function BottomNav({ mode }: { mode: Mode }) {
  const pathname = usePathname();
  const { total, otroModo } = useNoLeidos();
  // Suma los dos lados; en la bandeja, una franja dice cuáles son del otro.
  const totalAmbos = total + otroModo.total;

  // En el perfil del profesional la reemplaza la barra fija de contratación.
  if (pathname.startsWith("/profesionales/")) return null;

  const items = mode === "pro" ? proItems : clientItems;
  const activeColor = mode === "pro" ? "text-pro" : "text-cliente";

  return (
    <nav
      aria-label="Navegación principal"
      className="glass-bar fixed inset-x-0 bottom-0 z-40 border-t border-white/60 shadow-[0_-14px_36px_-24px_rgb(15_23_42_/_0.6)] md:hidden"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      {/* El cambio de modo ya no vive acá: lo hace el interruptor del header. */}
      <div className={`grid ${COLUMNAS[items.length] ?? "grid-cols-4"}`}>
        {items.map((item) => {
          const active = item.exact
            ? pathname === item.href
            : pathname.startsWith(item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`flex min-h-[58px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                active ? activeColor : "text-slate-500"
              }`}
            >
              {/* La pastilla de vidrio detrás del ícono es lo que marca la
                  pestaña activa; el color solo no alcanza sobre vidrio. */}
              <span
                className={`relative inline-flex items-center justify-center rounded-full px-3.5 py-1 transition-all duration-200 ${
                  active
                    ? "bg-[rgb(var(--accent-rgb)/0.14)] shadow-[inset_0_1px_0_rgb(255_255_255/0.6)]"
                    : ""
                }`}
              >
                <Icon width={22} height={22} strokeWidth={active ? 2.2 : 1.8} />
                {/* Encimado sobre el ícono: la pestaña ya es angosta, un globito
                    al lado empujaría la etiqueta fuera de la columna. */}
                {item.noLeidos && (
                  <NoLeidosBadge n={totalAmbos} className="absolute top-0 right-1.5" />
                )}
              </span>
              {item.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
