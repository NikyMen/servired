"use client";

import { useId, useState } from "react";
import { CORREOS_DISTINTOS, mismoCorreo } from "@/lib/correo";

/**
 * Segundo casillero del correo en el alta. Si se escribe mal, el código no
 * llega nunca; por eso no deja pegar: copiar el de arriba repetiría el error.
 */
export function CorreoRepetido({ correo, value, onChange, className, labelClassName, name }: { correo: string; value: string; onChange: (valor: string) => void; className: string; labelClassName: string; name?: string }) {
  const id = useId();
  const [salio, setSalio] = useState(false);
  const distinto = value !== "" && !mismoCorreo(correo, value);
  const avisar = salio && distinto;

  return (
    <div className={labelClassName}>
      <label htmlFor={id}>Repetí tu email</label>
      <input
        id={id}
        aria-describedby={`${id}-ayuda`}
        ref={(el) => { el?.setCustomValidity(distinto ? CORREOS_DISTINTOS : ""); }}
        name={name}
        required
        type="email"
        autoComplete="off"
        placeholder="vos@email.com"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onPaste={(e) => e.preventDefault()}
        onDrop={(e) => e.preventDefault()}
        onBlur={() => setSalio(true)}
        aria-invalid={avisar || undefined}
        className={className}
      />
      <span id={`${id}-ayuda`} role={avisar ? "alert" : undefined} className={`block text-xs font-normal ${avisar ? "text-red-700" : "text-slate-500"}`}>
        {avisar ? CORREOS_DISTINTOS : "Escribilo de nuevo, sin copiar y pegar. Ahí te mandamos el código para activar la cuenta."}
      </span>
    </div>
  );
}
