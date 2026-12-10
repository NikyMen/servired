"use client";

import Link from "next/link";
import { useActionState } from "react";
import { guardarOfertasDependenciaAction, type OfertasDependenciaState } from "@/app/pro/mi-perfil/actions";

export type EstadoMiCv = { estado: "sin" | "borrador" | "completo"; actualizado: string | null; ofertas: boolean };

/**
 * «Crear mi CV» en Mi perfil. Reemplaza a la casilla de «ofertas en relación
 * de dependencia»: armar el CV es lo que anota a la persona en la lista de
 * administración, y desde acá se puede salir de esa lista sin borrar el CV.
 */
export function MiCvCard({ estado, actualizado, ofertas, esPro }: EstadoMiCv & { /** Mi perfil de Ofrezco: el CV se abre del lado verde. */ esPro: boolean }) {
  const [state, formAction, pending] = useActionState<OfertasDependenciaState, FormData>(guardarOfertasDependenciaAction, undefined);
  const recibe = state?.value ?? ofertas;
  return (
    <section className="glass glass-solid space-y-3 rounded-2xl p-4">
      <div>
        <h2 className="font-bold text-slate-900">Mi CV · ofertas de empleo</h2>
        <p className="text-sm text-slate-500">
          {esPro ? "¿Además de las oportunidades vinculadas a tu oficio, te gustaría recibir ofertas laborales en relación de dependencia?" : "¿Te gustaría recibir ofertas laborales en relación de dependencia?"}{" "}
          Armá tu CV: administración lo ve y te acerca por privado las ofertas que te sirvan.
        </p>
      </div>

      {estado === "completo" ? (
        <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">✅ Tu CV está listo{actualizado ? ` · actualizado el ${actualizado}` : ""}. {recibe ? "Estás en la lista de ofertas." : "Por ahora no estás recibiendo ofertas."}</p>
      ) : estado === "borrador" ? (
        <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">Tenés un CV a medio armar. Terminalo para entrar en la lista de ofertas.</p>
      ) : recibe ? (
        <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">Nos dijiste que querés recibir ofertas: te falta armar el CV.</p>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <Link href={esPro ? "/pro/mi-cv" : "/mi-cv"} className="glass-btn px-4 py-2 text-sm">{estado === "sin" ? "Crear mi CV" : estado === "borrador" ? "Seguir armando mi CV" : "Editar mi CV"}</Link>
        {estado === "completo" && <a href="/api/cv/pdf" className="glass-btn glass-btn-ghost px-4 py-2 text-sm">Descargar PDF</a>}
      </div>

      {(estado === "completo" || recibe) && (
        <form key={String(recibe)} action={formAction} className="flex flex-wrap items-center gap-3 border-t border-white/60 pt-3">
          <input type="hidden" name="ofertasDependencia" value={recibe ? "" : "on"} />
          <button disabled={pending} className="text-sm font-semibold text-slate-600 underline-offset-2 hover:underline disabled:opacity-60">
            {pending ? "Guardando…" : recibe ? "Ya no quiero recibir ofertas" : "Quiero volver a recibir ofertas"}
          </button>
          {state?.error && <span role="alert" className="text-sm text-red-600">{state.error}</span>}
        </form>
      )}
    </section>
  );
}
