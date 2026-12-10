/**
 * Cuentas de las suscripciones sin Prisma ni red, para poder probarlas.
 */

/** Días de changüí después de la fecha de cobro: Mercado Pago reintenta los rechazos. */
export const DIAS_GRACIA = 3;

const DIA = 24 * 60 * 60 * 1000;

/** El mismo día del mes siguiente; si no existe (31 → febrero), el último del mes. */
export function sumarMes(fecha: Date): Date {
  const nueva = new Date(fecha);
  const dia = nueva.getUTCDate();
  nueva.setUTCDate(1);
  nueva.setUTCMonth(nueva.getUTCMonth() + 1);
  const ultimo = new Date(Date.UTC(nueva.getUTCFullYear(), nueva.getUTCMonth() + 1, 0)).getUTCDate();
  nueva.setUTCDate(Math.min(dia, ultimo));
  return nueva;
}

/** Hasta cuándo valen los beneficios después de un cobro aprobado. Nunca acorta lo que ya tenía. */
export function vencimientoTrasCobro(actual: Date | null, cobro: Date): Date {
  const hasta = new Date(sumarMes(cobro).getTime() + DIAS_GRACIA * DIA);
  return actual && actual > hasta ? actual : hasta;
}

/**
 * Recién autorizada en Mercado Pago, antes de que llegue el aviso del primer
 * cobro: unos días de beneficios para no hacerlo esperar. El cobro aprobado
 * los lleva al mes completo; si nunca llega, se vencen solos.
 */
export function vencimientoProvisorio(actual: Date | null, ahora = new Date()): Date {
  const hasta = new Date(ahora.getTime() + DIAS_GRACIA * DIA);
  return actual && actual > hasta ? actual : hasta;
}

export type EstadoSuscripcion = "pendiente" | "activa" | "pausada" | "cancelada";

/** Estado de un preapproval de Mercado Pago en nuestras palabras. */
export function estadoDesdeMercadoPago(status: string | undefined): EstadoSuscripcion {
  switch (status) {
    case "authorized": return "activa";
    case "paused": return "pausada";
    case "cancelled": return "cancelada";
    default: return "pendiente";
  }
}

export function emailValido(email: string) {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}
