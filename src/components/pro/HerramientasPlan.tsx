"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { MetricasPerfil } from "@/lib/metricas-perfil";

const VIDEO_ACCEPT = "video/mp4,video/webm,video/quicktime";

/**
 * Lo que trae el plan pago, en Mi perfil: tarjeta y QR (Premium), video de
 * presentación y métricas (Premium Plus).
 */
export function HerramientasPlan({ proId, nivel, telefono, videoUrl, metricas }: { proId: string; nivel: number; telefono: string | null; videoUrl: string | null; metricas: MetricasPerfil | null }) {
  return (
    <section id="herramientas-plan" aria-labelledby="herramientas-titulo" className="scroll-mt-24 space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <div>
        <p className="text-xs font-bold tracking-wide text-pro-dark uppercase">Tu plan</p>
        <h2 id="herramientas-titulo" className="mt-1 text-lg font-extrabold text-slate-900">Herramientas de tu plan</h2>
      </div>

      <div className="space-y-2">
        <h3 className="text-sm font-bold text-slate-800">WhatsApp en tu perfil</h3>
        {telefono
          ? <p className="text-sm text-slate-600">Tu perfil muestra el botón de WhatsApp con el {telefono}. Lo cambiás en el teléfono de contacto, más abajo.</p>
          : <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">Cargá tu teléfono de contacto más abajo para que aparezca el botón de WhatsApp en tu perfil.</p>}
      </div>

      <div className="space-y-2">
        <h3 className="text-sm font-bold text-slate-800">Tarjeta digital y QR</h3>
        <p className="text-sm text-slate-600">Compartila por WhatsApp o imprimila: el QR lleva a tu perfil, con tus trabajos y reseñas.</p>
        <div className="flex flex-wrap gap-3">
          <a href={`/tarjeta/${proId}`} className="glass-btn inline-flex min-h-11 items-center px-4 text-sm">Abrir mi tarjeta</a>
          <a href={`/tarjeta/${proId}/qr`} className="glass-btn glass-btn-ghost inline-flex min-h-11 items-center px-4 text-sm">Descargar QR</a>
        </div>
      </div>

      {nivel >= 2 ? (
        <>
          <VideoPresentacion videoUrl={videoUrl} />
          {metricas && <Metricas metricas={metricas} />}
          <p className="text-xs text-slate-500">Tu perfil aparece como «Destacado» y va arriba en las búsquedas de tu rubro y tu zona, rotando con los otros destacados.</p>
        </>
      ) : (
        <p className="rounded-xl bg-pro-soft px-3 py-2 text-sm text-pro-dark">Con Premium Plus sumás perfil destacado, video de presentación y métricas de visitas. <a href="/planes" className="font-semibold underline">Ver planes</a></p>
      )}
    </section>
  );
}

function VideoPresentacion({ videoUrl }: { videoUrl: string | null }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [subiendo, setSubiendo] = useState(false);
  const [error, setError] = useState("");

  async function enviar(method: "POST" | "DELETE", file?: File) {
    setSubiendo(true);
    setError("");
    let body: FormData | undefined;
    if (file) {
      body = new FormData();
      body.append("file", file);
    }
    const res = await fetch("/api/perfil/video", { method, body }).catch(() => null);
    const data = await res?.json().catch(() => null) as { error?: string } | null;
    setSubiendo(false);
    if (input.current) input.current.value = "";
    if (!res?.ok) {
      setError(data?.error ?? "No se pudo subir. Probá de nuevo.");
      return;
    }
    router.refresh();
  }

  return (
    <div className="space-y-2">
      <h3 className="text-sm font-bold text-slate-800">Video de presentación</h3>
      <p className="text-sm text-slate-600">Un video corto contando qué hacés. Hasta 30 MB (MP4, MOV o WEBM): con el celular, menos de un minuto.</p>
      {videoUrl && <video src={videoUrl} controls preload="metadata" playsInline className="max-h-80 w-full rounded-xl bg-black" />}
      <div className="flex flex-wrap gap-3">
        <label className={`glass-btn inline-flex min-h-11 cursor-pointer items-center px-4 text-sm ${subiendo ? "pointer-events-none opacity-60" : ""}`}>
          {subiendo ? "Subiendo…" : videoUrl ? "Cambiar video" : "Subir video"}
          <input ref={input} type="file" accept={VIDEO_ACCEPT} className="sr-only" disabled={subiendo} onChange={(e) => { const f = e.target.files?.[0]; if (f) void enviar("POST", f); }} />
        </label>
        {videoUrl && !subiendo && <button type="button" onClick={() => { if (confirm("¿Sacar el video de tu perfil?")) void enviar("DELETE"); }} className="min-h-11 rounded-xl px-4 text-sm font-semibold text-red-700 hover:bg-red-50">Sacar video</button>}
      </div>
      {error && <p role="alert" className="text-sm font-medium text-red-700">{error}</p>}
    </div>
  );
}

function Metricas({ metricas }: { metricas: MetricasPerfil }) {
  const filas = [
    { label: "Visitas a tu perfil", ...metricas.visitas },
    { label: "Consultas por el chat", ...metricas.consultas },
    { label: "Toques en WhatsApp", ...metricas.whatsapp },
  ];
  return (
    <div className="space-y-2">
      <h3 className="text-sm font-bold text-slate-800">Métricas de los últimos 30 días</h3>
      <div className="grid gap-3 sm:grid-cols-3">
        {filas.map((f) => {
          const dif = f.ahora - f.antes;
          return (
            <div key={f.label} className="rounded-xl bg-slate-50 p-3">
              <p className="text-xs text-slate-500">{f.label}</p>
              <p className="text-2xl font-bold text-slate-900">{f.ahora}</p>
              <p className={`text-xs ${dif > 0 ? "text-emerald-700" : dif < 0 ? "text-red-700" : "text-slate-500"}`}>{dif === 0 ? "Igual que los 30 días anteriores" : `${dif > 0 ? "+" : ""}${dif} contra los 30 días anteriores`}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
