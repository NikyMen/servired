"use client";

import { useActionState } from "react";
import { crearUsuarioRrhhAction, eliminarUsuarioRrhhAction, type UsuarioRrhhState } from "@/app/admin/actions";

export type UsuarioRrhhFila = { id: string; name: string; email: string; creado: string; ultimoIngreso: string | null };

/**
 * Cuentas de Recursos Humanos, al pie de «Aceptan dependencia». Solo las ve
 * administración. Quien entra con una de estas cuentas ve esta pestaña y
 * descarga los CV, y nada más del panel.
 */
export function AdminRrhh({ usuarios }: { usuarios: UsuarioRrhhFila[] }) {
  const [state, formAction, pending] = useActionState<UsuarioRrhhState, FormData>(crearUsuarioRrhhAction, undefined);
  return (
    <section className="adm-card adm-card-pad space-y-4">
      <div>
        <h2 className="text-base font-bold text-slate-900">Usuarios de RRHH</h2>
        <p className="text-sm text-slate-500">Entran por <strong>/admin/entrar</strong> con su email y contraseña. Solo ven esta lista y descargan los CV: no ven identidades, usuarios, conversaciones ni la configuración.</p>
      </div>

      {usuarios.length > 0 && (
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
          {usuarios.map((u) => (
            <li key={u.id} className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5 text-sm">
              <div className="min-w-0">
                <p className="font-semibold text-slate-900">{u.name}</p>
                <p className="text-xs text-slate-500">{u.email} · creada el {u.creado} · {u.ultimoIngreso ? `último ingreso ${u.ultimoIngreso}` : "todavía no entró"}</p>
              </div>
              <form action={eliminarUsuarioRrhhAction} onSubmit={(e) => { if (!confirm(`¿Eliminar la cuenta de RRHH de ${u.name}? Deja de poder entrar en el acto.`)) e.preventDefault(); }}>
                <input type="hidden" name="id" value={u.id} />
                <button className="adm-btn adm-btn-ghost adm-btn-sm text-red-700">Eliminar</button>
              </form>
            </li>
          ))}
        </ul>
      )}

      <form action={formAction} className="grid gap-3 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end">
        <div>
          <label htmlFor="rrhh-nombre" className="adm-label">Nombre</label>
          <input id="rrhh-nombre" name="name" required maxLength={80} placeholder="Ej: RRHH Grupo Norte" className="adm-field" />
        </div>
        <div>
          <label htmlFor="rrhh-email" className="adm-label">Email</label>
          <input id="rrhh-email" name="email" type="email" required maxLength={120} autoComplete="off" className="adm-field" />
        </div>
        <div>
          <label htmlFor="rrhh-clave" className="adm-label">Contraseña</label>
          <input id="rrhh-clave" name="password" type="text" required minLength={10} autoComplete="new-password" placeholder="Mínimo 10 caracteres" className="adm-field" />
        </div>
        <button disabled={pending} className="adm-btn">{pending ? "Creando…" : "Crear usuario"}</button>
      </form>
      {state?.error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>}
      {state?.ok && <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{state.ok}</p>}
    </section>
  );
}
