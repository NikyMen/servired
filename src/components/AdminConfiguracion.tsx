"use client";

import { useActionState } from "react";
import { guardarConfiguracionAction, type ConfiguracionState } from "@/app/admin/actions";
import type { Configuracion } from "@/lib/configuracion";

/**
 * «Configuración» del panel: opciones del sitio que se prenden y se apagan.
 * Por ahora una sola: el video de identidad en el alta de oferente.
 */
export function AdminConfiguracion({ initial, editado }: { initial: Configuracion; editado: string | null }) {
  const [state, formAction, pending] = useActionState<ConfiguracionState, FormData>(guardarConfiguracionAction, undefined);
  const valores = state?.values ?? initial;

  return (
    // key: React 19 resetea el form al volver la acción; remontarlo deja a la vista lo guardado.
    <form key={JSON.stringify(valores)} action={formAction} className="adm-card max-w-2xl space-y-4 p-4">
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-base font-bold text-slate-900">🎥 Video de validación de identidad</h2>
          <p className="text-sm text-slate-600">
            Prendido, quien se registra como oferente graba un video corto mostrando su cara y el DNI y leyendo en voz alta una frase al azar, y lo ves en «Identidades» antes de aprobarlo.
          </p>
          <p className="text-sm text-slate-600">
            Apagado, el alta pide solo la foto de perfil y las dos fotos del DNI: el paso del video no aparece.
          </p>
        </div>
        <span className={`adm-badge shrink-0 ${valores.videoValidacion ? "adm-badge-ok" : "adm-badge-warn"}`}>{valores.videoValidacion ? "Se pide" : "No se pide"}</span>
      </div>
      <label className="flex items-center gap-2 text-sm font-semibold text-slate-700">
        <input type="checkbox" name="videoValidacion" defaultChecked={valores.videoValidacion} className="size-4 accent-indigo-600" />
        Pedir el video de identidad en el alta de oferente
      </label>
      <p className="text-xs text-slate-500">
        Vale para las altas que se manden desde ahora; las que ya están en revisión no cambian. Quien tenga el alta abierta ve el cambio al recargar la página.
        {editado ? ` Último cambio: ${editado}.` : ""}
      </p>
      {state?.ok && <p role="status" className="rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-700">Guardado.</p>}
      <button disabled={pending} className="adm-btn">{pending ? "Guardando…" : "Guardar"}</button>
    </form>
  );
}
