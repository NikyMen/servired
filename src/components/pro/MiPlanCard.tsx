"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export type MiPlan = {
  /** Plan con beneficios vigentes; null = Gratis. */
  vigente: { planName: string; paidUntil: string; amount: number } | null;
  /** Va a seguir cobrando (activa o pausada). */
  cobrando: { status: string } | null;
  /** Volvió de Mercado Pago y todavía no quedó activa. */
  esperando: boolean;
};

const money = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 });
const fecha = (iso: string) => new Date(iso).toLocaleDateString("es-AR", { day: "numeric", month: "long", year: "numeric" });

/** El plan pago del oferente: cuál tiene, hasta cuándo y el botón para cancelar. */
export function MiPlanCard({ plan }: { plan: MiPlan }) {
  const router = useRouter();
  const [confirmando, setConfirmando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");

  async function cancelar() {
    setEnviando(true);
    setError("");
    const res = await fetch("/api/suscripciones/cancelar", { method: "POST" }).catch(() => null);
    const data = await res?.json().catch(() => null) as { error?: string } | null;
    setEnviando(false);
    if (!res?.ok) {
      setError(data?.error ?? "No se pudo conectar. Probá de nuevo.");
      return;
    }
    setConfirmando(false);
    router.refresh();
  }

  const { vigente, cobrando, esperando } = plan;

  return (
    <section id="mi-plan" aria-labelledby="mi-plan-titulo" className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <p className="text-xs font-bold tracking-wide text-pro-dark uppercase">Mi plan</p>
      <h2 id="mi-plan-titulo" className="mt-1 text-lg font-extrabold text-slate-900">{vigente ? `Plan ${vigente.planName}` : "Plan Gratis"}</h2>

      {esperando && !vigente && (
        <p role="status" className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">Estamos esperando la confirmación de Mercado Pago. Puede tardar unos minutos; recargá la página en un rato.</p>
      )}

      {vigente ? (
        <div className="mt-3 space-y-1 text-sm text-slate-700">
          <p>{money.format(vigente.amount)} por mes.</p>
          {cobrando?.status === "activa" && <p>Se renueva solo todos los meses. Tenés los beneficios al menos hasta el {fecha(vigente.paidUntil)}.</p>}
          {cobrando?.status === "pausada" && <p className="text-amber-800">La suscripción está pausada en Mercado Pago. Tenés los beneficios hasta el {fecha(vigente.paidUntil)}.</p>}
          {!cobrando && <p>Lo cancelaste: no se cobra más. Seguís con los beneficios hasta el {fecha(vigente.paidUntil)} y después pasás a Gratis sin perder nada.</p>}
        </div>
      ) : (
        <p className="mt-3 text-sm text-slate-600">Tenés lo esencial sin pagar nada. Si querés más visibilidad o contacto directo, mirá los planes.</p>
      )}

      <div className="mt-4 flex flex-wrap gap-3">
        <a href="/planes" className="glass-btn glass-btn-ghost inline-flex min-h-11 items-center px-4 text-sm">{vigente ? "Ver los planes" : "Conocer los planes"}</a>
        {cobrando && !confirmando && (
          <button type="button" onClick={() => setConfirmando(true)} className="min-h-11 rounded-xl px-4 text-sm font-semibold text-red-700 hover:bg-red-50">Cancelar suscripción</button>
        )}
      </div>

      {confirmando && (
        <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">
          <p>¿Cancelás el plan? No se te cobra más y conservás los beneficios hasta el {vigente ? fecha(vigente.paidUntil) : "fin del mes pagado"}.</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <button type="button" onClick={cancelar} disabled={enviando} className="min-h-11 rounded-xl bg-red-700 px-4 font-semibold text-white disabled:opacity-60">{enviando ? "Cancelando…" : "Sí, cancelar"}</button>
            <button type="button" onClick={() => setConfirmando(false)} className="min-h-11 rounded-xl px-4 font-semibold">No, seguir</button>
          </div>
        </div>
      )}
      {error && <p role="alert" className="mt-3 text-sm font-medium text-red-700">{error}</p>}
    </section>
  );
}
