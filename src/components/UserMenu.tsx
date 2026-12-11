"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Avatar } from "@/components/ui";
import { LogOutIcon } from "@/components/icons";
import { logoutAction } from "@/app/(auth)/actions";
import type { SessionUser } from "@/lib/auth";
import type { Mode } from "@/lib/types";

export function UserMenu({ user, mode }: { user: SessionUser | null; mode: Mode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  // Cerrar al hacer clic afuera o con Escape: lo que espera cualquiera de un menú.
  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: PointerEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  if (!user) {
    return (
      <Link href="/entrar" className="glass-btn glass-btn-ghost shrink-0 px-3 py-1.5 text-xs whitespace-nowrap sm:px-3.5 sm:py-2 sm:text-sm">
        Entrar
      </Link>
    );
  }

  const isPro = mode === "pro";

  return (
    <div ref={ref} className="relative shrink-0">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Cuenta de ${user.name}`}
        className="flex items-center gap-2 rounded-full p-0.5 transition-shadow hover:shadow-md"
      >
        <Avatar name={user.name} color={user.avatarColor} src={user.avatarUrl} size={34} />
      </button>

      {open && (
        <div
          role="menu"
          className="animate-fade-in absolute top-full right-0 z-50 mt-2 w-60 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl"
        >
          <div className="flex items-center gap-3 border-b border-slate-100 p-3">
            <Avatar name={user.name} color={user.avatarColor} src={user.avatarUrl} size={40} />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-slate-900">{user.name}</p>
              <p className="truncate text-xs text-slate-500">{user.email}</p>
            </div>
          </div>

          <p className="px-3 pt-2.5 pb-1 text-[11px] font-bold tracking-wide text-slate-400 uppercase">
            {isPro ? "Cuenta profesional" : "Cuenta cliente"}
          </p>

          {/* Todos los renglones con el mismo peso: «Crear solicitud» se distingue
              solo por el color del lado, sin fondo lleno que tape a los demás. */}
          <div className="pb-1">
            <Link
              href="/publicar-solicitud"
              role="menuitem"
              onClick={() => setOpen(false)}
              className={`block px-3 py-2 text-sm font-semibold transition-colors hover:bg-slate-100 ${isPro ? "text-pro-dark" : "text-cliente-dark"}`}
            >
              + Crear solicitud
            </Link>
            <Link
              href={isPro ? "/pro/mi-perfil" : "/mi-perfil"}
              role="menuitem"
              onClick={() => setOpen(false)}
              className="block px-3 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-100"
            >
              Mi perfil
            </Link>
            {!isPro && (
              <Link
                href="/contrataciones"
                role="menuitem"
                onClick={() => setOpen(false)}
                className="block px-3 py-2 text-sm text-slate-600 transition-colors hover:bg-slate-100"
              >
                Propuestas
              </Link>
            )}
            {isPro && user.professionalId && (
              <Link
                href={`/profesionales/${user.professionalId}`}
                role="menuitem"
                onClick={() => setOpen(false)}
                className="block px-3 py-2 text-sm text-slate-600 transition-colors hover:bg-slate-100"
              >
                Ver mi perfil público
              </Link>
            )}
            <Link
              href={isPro ? "/pro/mensajes" : "/mensajes"}
              role="menuitem"
              onClick={() => setOpen(false)}
              className="block px-3 py-2 text-sm text-slate-600 transition-colors hover:bg-slate-100"
            >
              Mensajes
            </Link>
            <Link
              href="/terminos"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="block px-3 py-2 text-sm text-slate-600 transition-colors hover:bg-slate-100"
            >
              Términos y condiciones
            </Link>
          </div>

          {/* Salir es un renglón más: el rojo aparece recién al pasar por encima. */}
          <form action={logoutAction} className="border-t border-slate-100 py-1">
            <button
              type="submit"
              role="menuitem"
              className="flex w-full items-center gap-2 px-3 py-2 text-sm text-slate-500 transition-colors hover:bg-red-50 hover:text-red-600"
            >
              <LogOutIcon width={16} height={16} />
              Cerrar sesión
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
