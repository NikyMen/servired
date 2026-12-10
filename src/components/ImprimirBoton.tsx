"use client";

export function ImprimirBoton({ texto = "Imprimir" }: { texto?: string }) {
  return <button type="button" onClick={() => window.print()} className="glass-btn glass-btn-ghost inline-flex min-h-11 items-center px-4 text-sm">{texto}</button>;
}
