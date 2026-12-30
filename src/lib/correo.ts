/** Compara los dos correos del alta sin mirar mayúsculas ni espacios de más. */
export function mismoCorreo(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

export const CORREOS_DISTINTOS = "Los dos correos no coinciden. Revisalos: ahí te llega el código.";
