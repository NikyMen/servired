"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { registerAction, type AuthState } from "@/app/(auth)/actions";
import { FormError, PasswordField, SubmitButton } from "@/components/auth/fields";
import { CorreoRepetido } from "@/components/auth/CorreoRepetido";
import { LocalidadSelect } from "@/components/LocalidadSelect";
import { MuestrasRegistroField } from "@/components/auth/MuestrasRegistroField";
import { atarMuestrasRegistro } from "@/lib/muestras-registro";

const FIELD = "glass-field px-3.5 py-3 text-sm";

export function RegisterForm({ next, providerType, localities }: { next?: string; providerType?: "profesional" | "oficio"; localities: { id: string; name: string; province: string }[] }) {
  const [state, formAction] = useActionState<AuthState, FormData>(registerAction, undefined);
  const values = state?.values ?? {};
  // Controlados: así sobreviven a un error del servidor y se comparan mientras escribe.
  const [email, setEmail] = useState("");
  const [email2, setEmail2] = useState("");
  // Se registra para ofrecer: por tipo (oficio / profesional) o porque vuelve al panel pro.
  const paraOfrecer = Boolean(providerType || next?.startsWith("/pro"));

  return (
    <div data-modo="cliente" className="animate-page-in">
      <h2 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">Creá tu cuenta</h2>
      <p className="mt-1.5 text-sm text-slate-500">Empezás en Busco. Si querés ofrecer, después completás la verificación.</p>
      {providerType && <p className="mt-4 rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Al verificar tu email continuás el alta como {providerType === "profesional" ? "Profesional" : "Oficio"}.</p>}

      {/* key: al volver con error React 19 ya vació el form; remontarlo repone lo escrito. */}
      <form key={JSON.stringify(state?.values ?? null)} action={formAction} onSubmit={(e) => { if (paraOfrecer) void atarMuestrasRegistro(String(new FormData(e.currentTarget).get("email") ?? "")); }} className="glass glass-solid mt-5 space-y-5 rounded-[1.5rem] p-5 sm:p-6">
        {next && <input type="hidden" name="next" value={next} />}
        <label className="block space-y-1.5 text-sm font-medium text-slate-700">Nombre y apellido<input name="name" required minLength={3} autoComplete="name" placeholder="María González" defaultValue={values.name} className={FIELD} /></label>
        <label className="block space-y-1.5 text-sm font-medium text-slate-700">Email<input name="email" required type="email" autoComplete="email" placeholder="vos@email.com" value={email} onChange={(e) => setEmail(e.target.value)} className={FIELD} /></label>
        <CorreoRepetido name="email2" correo={email} value={email2} onChange={setEmail2} className={FIELD} labelClassName="block space-y-1.5 text-sm font-medium text-slate-700" />
        <PasswordField id="password" label="Contraseña" autoComplete="new-password" tone="cliente" hint="Mínimo 8 caracteres." />
        <div className="space-y-1.5">
          <LocalidadSelect localities={localities} defaultValue={values.localityId} className={FIELD} />
          <span className="block text-xs text-slate-500">La usamos para mostrarte lo que tenés cerca cuando no compartís tu ubicación.</span>
        </div>
        {paraOfrecer && <MuestrasRegistroField />}
        {paraOfrecer && (
          <label className="flex items-start gap-3 text-sm text-slate-700">
            <input type="checkbox" name="ofertasDependencia" defaultChecked={values.ofertasDependencia === "on"} className="mt-0.5 size-5 shrink-0" />
            <span>¿Además de las oportunidades vinculadas a tu oficio, te gustaría recibir ofertas laborales en relación de dependencia?<span className="mt-0.5 block text-xs text-slate-500">Después armás tu CV desde Mi perfil, con «Crear mi CV».</span></span>
          </label>
        )}
        {/* Nunca tildada de antemano; el enlace abre aparte para no perder lo escrito. */}
        <label className="flex items-start gap-3 text-sm text-slate-700">
          <input type="checkbox" name="acceptTerms" required className="mt-0.5 size-5 shrink-0" />
          <span>Leí y acepto los <a href="/terminos" target="_blank" rel="noopener noreferrer" className="font-semibold text-cliente-dark underline">términos y condiciones</a>.</span>
        </label>
        <FormError message={state?.error} />
        <SubmitButton tone="cliente" pendingLabel="Creando tu cuenta…">Crear cuenta</SubmitButton>
        <p className="text-center text-sm text-slate-500">¿Ya tenés cuenta? <Link href={next ? `/entrar?next=${encodeURIComponent(next)}` : "/entrar"} className="font-semibold text-cliente-dark hover:underline">Entrá</Link></p>
      </form>
    </div>
  );
}
