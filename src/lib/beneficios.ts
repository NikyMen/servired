/**
 * Qué habilita cada plan pago. Sin Prisma: lo usan la búsqueda (que también
 * corre en el navegador), las páginas y las rutas.
 *
 * Los textos de /planes se editan desde el admin; lo que de verdad se activa
 * sale de acá, según el nivel del plan (0 Gratis, 1 Premium, 2 Premium Plus).
 */

export type Beneficio = "whatsapp" | "tarjeta" | "destacado" | "video" | "metricas";

const NIVEL_MINIMO: Record<Beneficio, number> = {
  whatsapp: 1, // número y botón de WhatsApp en el perfil
  tarjeta: 1, // QR y tarjeta digital
  destacado: 2, // arriba en búsquedas y en «Destacados» de la portada
  video: 2, // video de presentación
  metricas: 2, // visitas y contactos del perfil
};

export type ConPlan = { nivelPlan?: number | null; planHasta?: Date | string | null };

/** Nivel que vale hoy: si se venció la fecha pagada, Gratis. */
export function nivelActivo(pro: ConPlan, ahora = new Date()): number {
  if (!pro.nivelPlan || !pro.planHasta) return 0;
  return new Date(pro.planHasta) > ahora ? pro.nivelPlan : 0;
}

export function tieneBeneficio(pro: ConPlan, beneficio: Beneficio, ahora = new Date()) {
  return nivelActivo(pro, ahora) >= NIVEL_MINIMO[beneficio];
}
